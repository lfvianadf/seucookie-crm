-- Uma linha por retirada de lote. Quantidade e preço preservam o custo da saída.
create table public.pedido_embalagens (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos on delete cascade,
  insumo_id uuid not null references public.insumos,
  lote_id uuid not null references public.insumo_lotes,
  nome text not null,
  quantidade numeric not null check (quantidade > 0),
  preco_unitario numeric not null check (preco_unitario >= 0)
);
create index pedido_embalagens_pedido_idx on public.pedido_embalagens(pedido_id, insumo_id);
create index pedido_embalagens_lote_idx on public.pedido_embalagens(lote_id);

-- Guarda o custo de receita usado pelo Financeiro antes da troca de ficha técnica.
-- A migração só escreve na nova tabela, sem mexer em pedidos, receitas ou saldos.
create table public.pedido_custos_receita (
  pedido_id uuid not null references public.pedidos on delete cascade,
  produto_id uuid not null,
  custo_unitario numeric not null,
  primary key (pedido_id, produto_id)
);
alter table public.pedido_custos_receita enable row level security;
alter table public.pedido_embalagens enable row level security;
revoke all on public.pedido_custos_receita, public.pedido_embalagens from public, anon, authenticated;
grant select on public.pedido_custos_receita, public.pedido_embalagens to authenticated;
create policy leitura_crm on public.pedido_custos_receita for select to authenticated using (true);
create policy leitura_crm on public.pedido_embalagens for select to authenticated using (true);

create function public.custo_receita_produto_crm(p_produto uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(ri.quantidade * i.custo_medio_por_unidade /
    case when i.unidade_base = 'un' then 1 else 1000 end / nullif(r.rendimento_cookies, 0)), 0)
  from produtos p join receitas r on r.id = p.receita_id
  join receita_insumos ri on ri.receita_id = r.id join insumos i on i.id = ri.insumo_id
  where p.id = p_produto;
$$;
revoke all on function public.custo_receita_produto_crm(uuid) from public, anon, authenticated;

create function public.congelar_custo_item_pedido() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into pedido_custos_receita values
    (new.pedido_id, new.produto_id, custo_receita_produto_crm(new.produto_id))
    on conflict do nothing;
  return new;
end $$;
revoke all on function public.congelar_custo_item_pedido() from public, anon, authenticated;
create trigger congelar_custo_item after insert on public.pedido_itens
  for each row execute function public.congelar_custo_item_pedido();

with custos as materialized (select id, public.custo_receita_produto_crm(id) as valor from public.produtos),
itens as (
  select pedido_id, produto_id from public.pedido_itens
  union
  select a.pedido_id, i.produto_id from public.encomenda_acertos a
  join public.encomenda_acerto_itens i on i.acerto_id = a.id
)
insert into public.pedido_custos_receita
select i.pedido_id, i.produto_id, c.valor from itens i join custos c on c.id = i.produto_id
on conflict do nothing;

-- O pedido já está travado pelo chamador. Retiradas usam FIFO e reduções
-- devolvem primeiro a última retirada, mantendo o custo das unidades restantes.
create function public.ajustar_consumo_embalagem(p_pedido uuid, p_insumo uuid, p_delta numeric)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_nome text;
  v_linha record;
  v_qtd numeric;
  v_restante numeric := abs(p_delta);
begin
  if p_delta > 0 then
    select nome into v_nome from insumos where id = p_insumo
      and categoria = 'embalagens' and unidade_base = 'un' for update;
    if not found then raise exception 'Escolha uma embalagem cadastrada por unidade.'; end if;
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
revoke all on function public.ajustar_consumo_embalagem(uuid, uuid, numeric) from public, anon, authenticated;

create function public.definir_embalagens_pedido(p_pedido uuid, p_embalagens jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_status pedido_status;
  v_item record;
begin
  if auth.uid() is null then raise exception 'Autenticação necessária'; end if;
  select status into strict v_status from pedidos where id = p_pedido for update;
  if v_status = 'cancelado' or exists(select 1 from encomenda_acertos where pedido_id = p_pedido) then
    raise exception 'Pedido cancelado ou com acerto fechado.';
  end if;
  if jsonb_typeof(p_embalagens) is distinct from 'array' or jsonb_array_length(p_embalagens) > 100 then
    raise exception 'Lista de embalagens inválida.';
  end if;
  if exists(select 1 from jsonb_to_recordset(p_embalagens) e(insumo_id uuid, quantidade int)
    group by insumo_id having insumo_id is null or count(*) > 1 or count(quantidade) <> count(*) or min(quantidade) < 1) then
    raise exception 'Informe cada embalagem uma vez, com quantidade inteira positiva.';
  end if;
  for v_item in
    with atual as (select insumo_id, sum(quantidade) as quantidade from pedido_embalagens
      where pedido_id = p_pedido group by insumo_id),
    novo as (select * from jsonb_to_recordset(p_embalagens) e(insumo_id uuid, quantidade int))
    select insumo_id, coalesce(novo.quantidade,0) - coalesce(atual.quantidade,0) as delta
    from atual full join novo using(insumo_id) where atual.quantidade is distinct from novo.quantidade
    order by insumo_id
  loop
    perform ajustar_consumo_embalagem(p_pedido, v_item.insumo_id, v_item.delta);
  end loop;
end $$;
revoke all on function public.definir_embalagens_pedido(uuid, jsonb) from public, anon;
grant execute on function public.definir_embalagens_pedido(uuid, jsonb) to authenticated;

-- O endpoint anterior continua atendendo os clientes que não enviam embalagens.
create function public.criar_pedido_com_embalagens(
  p_cliente_id uuid, p_itens jsonb, p_observacoes text, p_tipo_venda public.pedido_tipo_venda,
  p_data_entrega timestamptz, p_origem public.pedido_origem, p_valor_liquido numeric, p_embalagens jsonb
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  v_id := criar_pedido_crm(p_cliente_id, p_itens, p_observacoes, p_tipo_venda, p_data_entrega, p_origem, p_valor_liquido);
  perform definir_embalagens_pedido(v_id, p_embalagens);
  return v_id;
end $$;
revoke all on function public.criar_pedido_com_embalagens(uuid,jsonb,text,public.pedido_tipo_venda,timestamptz,public.pedido_origem,numeric,jsonb) from public, anon;
grant execute on function public.criar_pedido_com_embalagens(uuid,jsonb,text,public.pedido_tipo_venda,timestamptz,public.pedido_origem,numeric,jsonb) to authenticated;

create function public.estornar_embalagens_pedido() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_item record;
begin
  if tg_op = 'UPDATE' and old.status = 'cancelado' then
    -- Ao reabrir, os lotes devolvidos podem já ter sido usados em outro pedido.
    for v_item in select insumo_id, sum(quantidade) as qtd from pedido_embalagens
      where pedido_id = old.id group by insumo_id order by insumo_id loop
      delete from pedido_embalagens where pedido_id = old.id and insumo_id = v_item.insumo_id;
      perform ajustar_consumo_embalagem(old.id, v_item.insumo_id, v_item.qtd);
    end loop;
  elsif old.status <> 'cancelado' then
    for v_item in select insumo_id, lote_id, sum(quantidade) as qtd from pedido_embalagens
      where pedido_id = old.id group by insumo_id, lote_id order by insumo_id, lote_id loop
      perform 1 from insumos where id = v_item.insumo_id for update;
      update insumo_lotes set quantidade_restante = quantidade_restante + v_item.qtd where id = v_item.lote_id;
      perform sincronizar_insumo_por_lotes(v_item.insumo_id);
    end loop;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function public.estornar_embalagens_pedido() from public, anon, authenticated;
create trigger estornar_embalagens_status after update of status on public.pedidos for each row
  when ((old.status = 'cancelado') <> (new.status = 'cancelado')) execute function public.estornar_embalagens_pedido();
create trigger estornar_embalagens_exclusao before delete on public.pedidos for each row
  execute function public.estornar_embalagens_pedido();

-- A correção de uma compra conserva todo o consumo, inclusive o de pedidos.
create or replace function editar_lote_insumo(
  p_lote_id uuid,
  p_quantidade numeric,   -- na unidade de compra (kg/L/un)
  p_valor_pago numeric,
  p_data timestamptz
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insumo_id uuid;
  v_unidade text;
  v_fator numeric;
  v_qtd_base numeric;
  v_consumido numeric;
begin
  if p_quantidade is null or p_quantidade <= 0 then
    raise exception 'Quantidade precisa ser maior que zero.';
  end if;
  if p_valor_pago is null or p_valor_pago < 0 then
    raise exception 'Valor pago não pode ser negativo.';
  end if;

  select l.insumo_id, i.unidade_base, l.quantidade - l.quantidade_restante
    into v_insumo_id, v_unidade, v_consumido
  from insumo_lotes l
  join insumos i on i.id = l.insumo_id
  where l.id = p_lote_id for update of l;

  if v_insumo_id is null then
    raise exception 'Lote não encontrado.';
  end if;

  v_fator := case when v_unidade = 'un' then 1 else 1000 end;
  v_qtd_base := p_quantidade * v_fator;

  if v_qtd_base < v_consumido then
    raise exception
      'Esse lote já teve % % consumidos. A quantidade não pode ficar abaixo disso.',
      round(v_consumido, 2), v_unidade;
  end if;

  update insumo_lotes
  set quantidade = v_qtd_base,
      quantidade_restante = v_qtd_base - v_consumido,
      preco_unitario = p_valor_pago / v_qtd_base,
      data = coalesce(p_data, data)
  where id = p_lote_id;

  perform sincronizar_insumo_por_lotes(v_insumo_id);
end;
$$;
