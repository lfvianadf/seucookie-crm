-- NULL preserva o contrato das vendas antigas. Até uma ficha nova sem cobertura grava [].
alter table public.pedido_custos_receita add column sugestoes_finalizacao jsonb;
alter policy leitura_crm on public.pedido_custos_receita
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));

-- Nenhuma cobertura entra no custo da base.
create or replace function public.custo_receita_produto_crm(p_produto uuid) returns numeric
language sql stable security invoker set search_path = '' as $$
  select case when bool_and(i.custo_medio_por_unidade > 0 and i.custo_medio_por_unidade < 'Infinity'::numeric)
    then sum(ri.quantidade * i.custo_medio_por_unidade /
      case when i.unidade_base = 'un' then 1 else 1000 end / nullif(r.rendimento_cookies, 0)) end
  from public.produtos p join public.receitas r on r.id = p.receita_id
  join public.receita_insumos ri on ri.receita_id = r.id join public.insumos i on i.id = ri.insumo_id
  where p.id = p_produto and ri.etapa <> 'finalizacao';
$$;

-- Os dois gatilhos existentes cobrem itens avulsos e sabores das caixas, inclusive no checkout.
create or replace function public.congelar_custo_item_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pedido uuid;
  v_produto uuid;
begin
  if tg_table_name = 'pedido_item_composicao' then
    select pedido_id into strict v_pedido from public.pedido_itens where id = new.pedido_item_id;
    v_produto := new.cookie_produto_id;
  else
    v_pedido := new.pedido_id;
    v_produto := new.produto_id;
  end if;
  -- O snapshot antigo continua válido para a quantidade vendida antes do corte.
  if exists (select from public.pedido_custos_receita
      where pedido_id = v_pedido and sugestoes_finalizacao is null) then
    raise exception 'Registre as unidades adicionais em um novo pedido. Este pedido usa a ficha anterior.';
  end if;
  if tg_op = 'UPDATE' then return new; end if;
  insert into public.pedido_custos_receita(pedido_id, produto_id, custo_unitario, sugestoes_finalizacao)
    select v_pedido, v_produto, public.custo_receita_produto_crm(v_produto),
      coalesce(jsonb_agg(jsonb_build_object(
        'insumo_id', i.id, 'nome', i.nome, 'unidade_base', i.unidade_base,
        'quantidade', ri.quantidade / r.rendimento_cookies
      ) order by i.id), '[]')
    from public.produtos p join public.receitas r on r.id = p.receita_id
    join public.receita_insumos ri on ri.receita_id = r.id join public.insumos i on i.id = ri.insumo_id
    where p.id = v_produto and ri.etapa = 'finalizacao'
    on conflict do nothing;
  return new;
end $$;

create trigger validar_aumento_item after update of quantidade on public.pedido_itens
  for each row when (new.quantidade > old.quantidade) execute function public.congelar_custo_item_pedido();
create trigger validar_aumento_sabor after update of quantidade on public.pedido_item_composicao
  for each row when (new.quantidade > old.quantidade) execute function public.congelar_custo_item_pedido();

-- Sem estorno automático no cancelamento ou no acerto. Uma retirada em uso
-- impede a exclusão do pedido e do lote. Corrigir é uma operação explícita.
create table public.pedido_finalizacoes (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos on delete restrict,
  insumo_id uuid not null references public.insumos,
  lote_id uuid not null references public.insumo_lotes,
  nome text not null,
  unidade_base public.unidade_base not null,
  quantidade numeric not null check (quantidade > 0 and quantidade < 'Infinity'::numeric),
  preco_unitario numeric not null check (preco_unitario > 0 and preco_unitario < 'Infinity'::numeric)
);
create index pedido_finalizacoes_pedido_idx on public.pedido_finalizacoes(pedido_id, insumo_id, id);
create index pedido_finalizacoes_lote_idx on public.pedido_finalizacoes(lote_id);
create index pedido_finalizacoes_insumo_idx on public.pedido_finalizacoes(insumo_id);

create table public.pedido_finalizacoes_historico (
  pedido_id uuid not null references public.pedidos on delete cascade,
  revisao integer not null,
  criado_em timestamptz not null default now(),
  usuario_id uuid not null,
  antes jsonb not null,
  depois jsonb not null,
  primary key (pedido_id, revisao)
);
alter table public.pedido_finalizacoes enable row level security;
alter table public.pedido_finalizacoes_historico enable row level security;
revoke all on public.pedido_finalizacoes, public.pedido_finalizacoes_historico from public, anon, authenticated;
revoke all on sequence public.pedido_finalizacoes_id_seq from public, anon, authenticated;
grant select on public.pedido_finalizacoes, public.pedido_finalizacoes_historico to authenticated;
create policy leitura_equipe on public.pedido_finalizacoes for select to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy leitura_equipe on public.pedido_finalizacoes_historico for select to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));

create schema finalizacoes_interno;
revoke all on schema finalizacoes_interno from public, anon, authenticated;
grant usage on schema finalizacoes_interno to authenticated;

create function finalizacoes_interno.confirmar(p_pedido uuid, p_finalizacoes jsonb, p_revisao integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_status public.pedido_status;
  v_revisao integer;
  v_antes jsonb;
  v_depois jsonb;
  v_item record;
  v_insumo public.insumos;
  v_linha public.pedido_finalizacoes;
  v_devolver numeric;
  v_qtd numeric;
begin
  if not exists (select from public.chat_equipe where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à equipe.' using errcode = '42501';
  end if;
  select status into v_status from public.pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido não encontrado.'; end if;
  if v_status = 'cancelado' or exists (select from public.encomenda_acertos where pedido_id = p_pedido) then
    raise exception 'Pedido cancelado ou com acerto fechado.';
  end if;
  if not coalesce((select bool_and(sugestoes_finalizacao is not null)
      from public.pedido_custos_receita where pedido_id = p_pedido), false) then
    raise exception 'Este pedido não separa as finalizações. Confira o histórico da produção.';
  end if;
  if p_revisao is null or p_revisao < 0 or jsonb_typeof(p_finalizacoes) is distinct from 'array'
     or jsonb_array_length(p_finalizacoes) > 100 then
    raise exception 'Confira as finalizações e a revisão do pedido.';
  end if;
  if exists (select from jsonb_to_recordset(p_finalizacoes) x(insumo_id uuid, quantidade numeric)
    group by insumo_id having insumo_id is null or count(*) > 1 or count(quantidade) = 0
      or not (min(quantidade) between 0.001 and 999999999.999) or min(quantidade) <> round(min(quantidade),3)) then
    raise exception 'Informe cada ingrediente uma vez, com quantidade positiva de até três casas decimais.';
  end if;

  select coalesce(max(revisao), 0) into v_revisao
    from public.pedido_finalizacoes_historico where pedido_id = p_pedido;
  select coalesce(jsonb_agg(f order by id), '[]') into v_antes
    from public.pedido_finalizacoes f where pedido_id = p_pedido;

  -- A ordem dos SKUs é a mesma da produção. Repetir a mesma lista após
  -- perder a resposta não gera baixa nem revisão, mesmo com a versão antiga.
  for v_item in
    with atual as (select insumo_id, sum(quantidade) as quantidade from public.pedido_finalizacoes
      where pedido_id = p_pedido group by insumo_id),
    novo as (select * from jsonb_to_recordset(p_finalizacoes) x(insumo_id uuid, quantidade numeric))
    select insumo_id, coalesce(novo.quantidade,0) - coalesce(atual.quantidade,0) as delta
    from atual full join novo using(insumo_id) where atual.quantidade is distinct from novo.quantidade
    order by insumo_id
  loop
    if p_revisao <> v_revisao then
      raise exception 'As finalizações mudaram. Atualize o pedido antes de corrigir.';
    end if;
    select * into v_insumo from public.insumos where id = v_item.insumo_id for update;
    if not found then raise exception 'Ingrediente não encontrado.'; end if;
    if exists (select from public.pedido_finalizacoes where pedido_id = p_pedido and insumo_id = v_item.insumo_id
        and unidade_base <> v_insumo.unidade_base) then
      raise exception 'A unidade de % mudou. Confira o cadastro antes de corrigir.', v_insumo.nome;
    end if;
    if v_item.delta > 0 then
      if v_insumo.arquivado or v_insumo.categoria in ('embalagens', 'custos') then
        raise exception 'Escolha um ingrediente ativo para finalizar.';
      end if;
      insert into public.pedido_finalizacoes(pedido_id, insumo_id, lote_id, nome, unidade_base, quantidade, preco_unitario)
        select p_pedido, v_insumo.id, lote_id, v_insumo.nome, v_insumo.unidade_base, quantidade, preco_unitario
        from producao_interno.retirar_fifo(v_insumo.id, v_item.delta);
    else
      -- Redução por último consumo, preservando o preço das retiradas que ficaram.
      v_devolver := -v_item.delta;
      for v_linha in select * from public.pedido_finalizacoes
        where pedido_id = p_pedido and insumo_id = v_item.insumo_id order by id desc
      loop
        v_qtd := least(v_linha.quantidade, v_devolver);
        update public.insumo_lotes set quantidade_restante = quantidade_restante + v_qtd where id = v_linha.lote_id;
        if v_qtd = v_linha.quantidade then
          delete from public.pedido_finalizacoes where id = v_linha.id;
        else
          update public.pedido_finalizacoes set quantidade = quantidade - v_qtd where id = v_linha.id;
        end if;
        v_devolver := v_devolver - v_qtd;
        exit when v_devolver = 0;
      end loop;
      perform public.sincronizar_insumo_por_lotes(v_item.insumo_id);
    end if;
  end loop;
  if not found and v_revisao > 0 then return; end if;
  if p_revisao <> v_revisao then raise exception 'Atualize o pedido antes de confirmar.'; end if;
  select coalesce(jsonb_agg(f order by id), '[]') into v_depois
    from public.pedido_finalizacoes f where pedido_id = p_pedido;
  insert into public.pedido_finalizacoes_historico(pedido_id, revisao, usuario_id, antes, depois)
    values (p_pedido, v_revisao + 1, auth.uid(), v_antes, v_depois);
end $$;
revoke all on function finalizacoes_interno.confirmar(uuid,jsonb,integer) from public, anon, authenticated;
grant execute on function finalizacoes_interno.confirmar(uuid,jsonb,integer) to authenticated;

create function public.definir_finalizacoes_pedido(p_pedido uuid, p_finalizacoes jsonb, p_revisao integer)
returns void language sql security invoker set search_path = '' as $$
  select finalizacoes_interno.confirmar(p_pedido, p_finalizacoes, p_revisao);
$$;
revoke all on function public.definir_finalizacoes_pedido(uuid,jsonb,integer) from public, anon, authenticated;
grant execute on function public.definir_finalizacoes_pedido(uuid,jsonb,integer) to authenticated;

-- Uma sobra descartada custa o que foi congelado no pedido, mesmo após troca de ficha.
create or replace function public.registrar_acerto_crm(p_pedido uuid,p_valor numeric,p_data timestamptz,p_obs text,p_itens jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_acerto uuid;
  v_item uuid;
  v_perda uuid;
  v_custo numeric;
  v_data timestamptz := coalesce(p_data,now());
  s record;
begin
  perform 1 from public.pedidos where id = p_pedido and tipo_venda = 'encomenda' and status = 'entregue' for update;
  if not found then raise exception 'Finalize a encomenda antes de registrar o acerto.'; end if;
  if p_itens is null or jsonb_array_length(p_itens) = 0 or exists (
    with entregue as (select produto_id,quantidade,preco_unitario from public.pedido_itens where pedido_id = p_pedido),
    informado as (select "produtoId","qtdEntregue","precoUnitario" from jsonb_to_recordset(p_itens)
      as t("produtoId" uuid,"qtdEntregue" int,"precoUnitario" numeric))
    (table entregue except all table informado) union all (table informado except all table entregue)
  ) then raise exception 'Confira os itens da encomenda antes do acerto.'; end if;
  insert into public.encomenda_acertos(pedido_id,valor_recebido,data,observacoes)
    values (p_pedido,p_valor,v_data,p_obs) returning id into v_acerto;
  for s in select * from jsonb_to_recordset(p_itens) as t("produtoId" uuid,"qtdEntregue" int,"qtdSobra" int,
    destino public.encomenda_destino_sobra,"precoUnitario" numeric)
  loop
    -- Primeiro devolve ao estoque. Só depois pode baixar a perda.
    insert into public.encomenda_acerto_itens(acerto_id,produto_id,qtd_entregue,qtd_sobra,destino_sobra,preco_unitario)
    values (v_acerto,s."produtoId",s."qtdEntregue",s."qtdSobra",s.destino,s."precoUnitario") returning id into v_item;
    if s.destino = 'perda' and s."qtdSobra" > 0 then
      select custo_unitario into v_custo from public.pedido_custos_receita
        where pedido_id = p_pedido and produto_id = s."produtoId";
      if v_custo is null or v_custo <= 0 then
        raise exception 'Custo da sobra pendente na ficha do pedido. Confira o acerto.';
      end if;
      insert into public.perdas(produto_id,quantidade,custo_unitario,motivo,data)
      values (s."produtoId",s."qtdSobra",v_custo,
        'Sobra de encomenda não revendida',v_data) returning id into v_perda;
      update public.encomenda_acerto_itens set perda_id = v_perda where id = v_item;
    end if;
  end loop;
  return v_acerto;
end $$;
