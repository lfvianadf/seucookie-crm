alter table public.insumos add column arquivado boolean not null default false;

create table public.insumo_ajustes (
  id uuid primary key default gen_random_uuid(),
  insumo_id uuid not null references public.insumos,
  quantidade_anterior numeric not null,
  quantidade_fisica numeric not null check (quantidade_fisica >= 0),
  motivo text not null check (length(btrim(motivo)) between 1 and 500),
  data timestamptz not null default now()
);
create index insumo_ajustes_historico on public.insumo_ajustes(insumo_id, data desc);
alter table public.insumo_ajustes enable row level security;
revoke all on public.insumo_ajustes from public, anon, authenticated;
grant select on public.insumo_ajustes to authenticated;
create policy leitura_crm on public.insumo_ajustes for select to authenticated using (true);

-- Só o saldo encontrado a mais ganha um lote, vinculado à contagem que o originou.
alter table public.insumo_lotes add column ajuste_id uuid unique references public.insumo_ajustes;

create function public.ajustar_inventario_insumo(
  p_insumo_id uuid, p_quantidade_fisica numeric, p_motivo text, p_saldo_exibido numeric
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_insumo insumos%rowtype;
  v_anterior numeric;
  v_delta numeric;
  v_lote record;
  v_retirar numeric;
  v_preco numeric;
  v_ajuste uuid;
begin
  if auth.uid() is null and session_user <> 'postgres' then raise exception 'Autenticação necessária.'; end if;
  select * into strict v_insumo from insumos where id = p_insumo_id for update;
  if v_insumo.arquivado then raise exception 'Insumo arquivado.'; end if;
  if p_quantidade_fisica is null or not (p_quantidade_fisica between 0 and 999999999.999)
     or p_quantidade_fisica <> round(p_quantidade_fisica, case when v_insumo.unidade_base = 'un' then 0 else 3 end)
  then raise exception 'Quantidade física inválida para a unidade do insumo.'; end if;
  if p_motivo is null or length(btrim(p_motivo)) not between 1 and 500 then raise exception 'Informe o motivo do ajuste.'; end if;

  perform id from insumo_lotes where insumo_id = p_insumo_id order by data, created_at, id for update;
  select coalesce(sum(quantidade_restante), 0) into v_anterior from insumo_lotes where insumo_id = p_insumo_id;
  if v_insumo.estoque_atual is distinct from p_saldo_exibido then
    raise exception 'O estoque mudou. Atualize a página e confira a contagem.';
  end if;
  insert into insumo_ajustes(insumo_id, quantidade_anterior, quantidade_fisica, motivo)
    values (p_insumo_id, v_anterior, p_quantidade_fisica, btrim(p_motivo)) returning id into v_ajuste;
  v_delta := p_quantidade_fisica - v_anterior;
  if v_delta > 0 then
    select coalesce(
      sum(quantidade_restante * preco_unitario) / nullif(v_anterior, 0),
      (select preco_unitario from insumo_lotes where insumo_id = p_insumo_id and ajuste_id is null
        order by data desc, created_at desc, id desc limit 1), 0)
      into v_preco from insumo_lotes where insumo_id = p_insumo_id;
    insert into insumo_lotes(insumo_id, quantidade, quantidade_restante, preco_unitario, ajuste_id)
      values (p_insumo_id, v_delta, v_delta, v_preco, v_ajuste);
  elsif v_delta < 0 then
    for v_lote in select id, quantidade_restante from insumo_lotes
      where insumo_id = p_insumo_id and quantidade_restante > 0 order by data, created_at, id loop
      v_retirar := least(-v_delta, v_lote.quantidade_restante);
      update insumo_lotes set quantidade_restante = quantidade_restante - v_retirar where id = v_lote.id;
      v_delta := v_delta + v_retirar;
      exit when v_delta = 0;
    end loop;
  end if;
  perform sincronizar_insumo_por_lotes(p_insumo_id);
end $$;
revoke all on function public.ajustar_inventario_insumo(uuid,numeric,text,numeric) from public, anon;
grant execute on function public.ajustar_inventario_insumo(uuid,numeric,text,numeric) to authenticated;

-- A correção/exclusão de compras também é acessível pelo MCP.
create function public.proteger_lote_inventario() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.ajuste_id is not null then raise exception 'Corrija este saldo por ajuste de inventário.'; end if;
  if tg_op = 'DELETE' then
    if old.quantidade_restante <> old.quantidade then raise exception 'Lote com baixa registrada.'; end if;
    return old;
  end if;
  return new;
end $$;
create trigger proteger_lote_inventario before delete or update of quantidade, preco_unitario, data, ajuste_id
  on public.insumo_lotes for each row execute function public.proteger_lote_inventario();
revoke all on function public.proteger_lote_inventario() from public, anon, authenticated;

create or replace function public.ajustar_consumo_embalagem(p_pedido uuid, p_insumo uuid, p_delta numeric)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_nome text;
  v_linha record;
  v_qtd numeric;
  v_restante numeric := abs(p_delta);
begin
  if p_delta > 0 then
    select nome into v_nome from insumos where id = p_insumo
      and not arquivado and categoria = 'embalagens' and unidade_base = 'un' for update;
    if not found then raise exception 'Escolha uma embalagem ativa cadastrada por unidade.'; end if;
    for v_linha in select * from insumo_lotes where insumo_id = p_insumo and quantidade_restante > 0
      order by data, created_at, id for update loop
      v_qtd := least(v_linha.quantidade_restante, v_restante);
      update insumo_lotes set quantidade_restante = quantidade_restante - v_qtd where id = v_linha.id;
      insert into pedido_embalagens(pedido_id, insumo_id, lote_id, nome, quantidade, preco_unitario)
        values(p_pedido, p_insumo, v_linha.id, v_nome, v_qtd, v_linha.preco_unitario);
      v_restante := v_restante - v_qtd;
      exit when v_restante = 0;
    end loop;
    if v_restante > 0 then raise exception 'Estoque insuficiente de %.', v_nome; end if;
  else
    perform 1 from insumos where id = p_insumo for update;
    for v_linha in select * from pedido_embalagens where pedido_id = p_pedido and insumo_id = p_insumo
      order by id desc loop
      v_qtd := least(v_linha.quantidade, v_restante);
      update insumo_lotes set quantidade_restante = quantidade_restante + v_qtd where id = v_linha.lote_id;
      if v_qtd = v_linha.quantidade then
        delete from pedido_embalagens where id = v_linha.id;
      else
        update pedido_embalagens set quantidade = quantidade - v_qtd where id = v_linha.id;
      end if;
      v_restante := v_restante - v_qtd;
      exit when v_restante = 0;
    end loop;
  end if;
  perform sincronizar_insumo_por_lotes(p_insumo);
end $$;
