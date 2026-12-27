-- A primeira confirmação também existe quando a equipe escolheu "Sem embalagem".
-- As retiradas atuais permanecem em pedido_embalagens, uma por lote.
create table public.pedido_embalagens_historico (
  pedido_id uuid not null references public.pedidos on delete cascade,
  revisao integer not null,
  criado_em timestamptz not null default now(),
  usuario_id uuid not null,
  antes jsonb not null,
  depois jsonb not null,
  primary key (pedido_id, revisao)
);
alter table public.pedido_embalagens_historico enable row level security;
revoke all on public.pedido_embalagens_historico from public, anon, authenticated;
grant select on public.pedido_embalagens_historico to authenticated;
create policy leitura_equipe on public.pedido_embalagens_historico for select to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));

create schema embalagens_interno;
revoke all on schema embalagens_interno from public, anon, authenticated;
grant usage on schema embalagens_interno to authenticated;

-- Conserva a validação do pedido e o acerto das diferenças por SKU da rotina original.
alter function public.definir_embalagens_pedido(uuid,jsonb) set schema embalagens_interno;
revoke all on function embalagens_interno.definir_embalagens_pedido(uuid,jsonb) from public, anon, authenticated;

create function embalagens_interno.confirmar(p_pedido uuid, p_embalagens jsonb, p_revisao integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_revisao integer;
  v_antes jsonb;
  v_depois jsonb;
begin
  if not exists (select from public.chat_equipe where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à equipe.' using errcode = '42501';
  end if;
  perform 1 from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  select coalesce(max(revisao), 0) into v_revisao
    from public.pedido_embalagens_historico where pedido_id = p_pedido;
  select coalesce(jsonb_agg(e order by e.id), '[]') into v_antes
    from public.pedido_embalagens e where pedido_id = p_pedido;

  perform embalagens_interno.definir_embalagens_pedido(p_pedido, p_embalagens);

  select coalesce(jsonb_agg(e order by e.id), '[]') into v_depois
    from public.pedido_embalagens e where pedido_id = p_pedido;
  -- Uma repetição após perda de conexão é segura, mesmo com a revisão anterior.
  if v_antes = v_depois and (v_revisao > 0 or v_antes <> '[]') then return; end if;
  if p_revisao is not null and p_revisao <> v_revisao then
    raise exception 'As embalagens mudaram. Atualize o pedido antes de corrigir.';
  end if;
  insert into public.pedido_embalagens_historico(pedido_id, revisao, usuario_id, antes, depois)
    values (p_pedido, v_revisao + 1, auth.uid(), v_antes, v_depois);
end $$;
revoke all on function embalagens_interno.confirmar(uuid,jsonb,integer) from public, anon, authenticated;
grant execute on function embalagens_interno.confirmar(uuid,jsonb,integer) to authenticated;

-- A criação manual e o Chat continuam chamando com dois argumentos.
create function public.definir_embalagens_pedido(p_pedido uuid, p_embalagens jsonb, p_revisao integer default null)
returns void language sql security invoker set search_path = '' as $$
  select embalagens_interno.confirmar(p_pedido, p_embalagens, p_revisao);
$$;
revoke all on function public.definir_embalagens_pedido(uuid,jsonb,integer) from public, anon, authenticated;
grant execute on function public.definir_embalagens_pedido(uuid,jsonb,integer) to authenticated;

-- Também protege a nova retirada feita ao reabrir um cancelamento.
create function embalagens_interno.validar_custo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.preco_unitario is null or new.preco_unitario <= 0 or new.preco_unitario >= 'Infinity'::numeric then
    raise exception 'Custo pendente para %. Confira o lote antes de confirmar.', new.nome;
  end if;
  return new;
end $$;
revoke all on function embalagens_interno.validar_custo() from public, anon, authenticated;
create trigger validar_custo_embalagem before insert on public.pedido_embalagens
  for each row execute function embalagens_interno.validar_custo();

-- O custo da caixa vem dos sabores. Não se recalcula nenhum pedido antigo.
alter table public.pedido_custos_receita alter column custo_unitario drop not null;
create or replace function public.congelar_custo_item_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pedido uuid;
  v_produto uuid;
  v_custo numeric;
begin
  if tg_table_name = 'pedido_item_composicao' then
    select pedido_id into strict v_pedido from public.pedido_itens where id = new.pedido_item_id;
    v_produto := new.cookie_produto_id;
  else
    v_pedido := new.pedido_id;
    v_produto := new.produto_id;
  end if;
  -- Uma ficha incompleta não deve congelar só parte do custo do cookie.
  if not exists (
    select from public.produtos p join public.receita_insumos r on r.receita_id = p.receita_id
    join public.insumos i on i.id = r.insumo_id
    where p.id = v_produto and i.custo_medio_por_unidade <= 0
  ) then
    v_custo := nullif(public.custo_receita_produto_crm(v_produto), 0);
  end if;
  insert into public.pedido_custos_receita(pedido_id, produto_id, custo_unitario)
    values (v_pedido, v_produto, v_custo) on conflict do nothing;
  return new;
end $$;
create trigger congelar_custo_sabor after insert on public.pedido_item_composicao
  for each row execute function public.congelar_custo_item_pedido();
