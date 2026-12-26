-- Caixa único da loja. O histórico anterior à abertura continua no resultado,
-- sem inventar recebimentos ou recalcular o dinheiro disponível.
create schema caixa_interno;
revoke all on schema caixa_interno from public, anon, authenticated;
grant usage on schema caixa_interno to authenticated;

-- NULL identifica o histórico anterior ao controle de recebimentos.
alter table public.pedidos add column pagamento_recebido boolean;
alter table public.pedidos alter column pagamento_recebido set default false;

create table public.caixa_movimentos (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default clock_timestamp(),
  origem text not null check (origem in ('inicio','pedido','acerto','compra','custo','ajuste')),
  referencia uuid,
  descricao text not null,
  valor numeric(14,2) not null,
  saldo numeric(14,2) not null,
  usuario_id uuid default auth.uid()
);
create index caixa_origem_idx on public.caixa_movimentos (origem, referencia);
create index caixa_data_idx on public.caixa_movimentos (criado_em);
alter table public.caixa_movimentos enable row level security;
revoke all on public.caixa_movimentos from public, anon, authenticated;
revoke all on sequence public.caixa_movimentos_id_seq from public, anon, authenticated;
grant select on public.caixa_movimentos to authenticated;
create policy caixa_leitura on public.caixa_movimentos for select to authenticated
  using (exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid())));

insert into public.caixa_movimentos (origem,descricao,valor,saldo) values ('inicio','Abertura do caixa',0,0);

-- Cada competência pode ser paga uma única vez, pelo valor integral da parcela.
-- Uma projeção de custo não é um desembolso.
create table public.caixa_custos_pagos (
  id uuid primary key default gen_random_uuid(),
  custo_id uuid not null references public.custos_mensais(id) on delete restrict,
  competencia date not null check (extract(day from competencia) = 1),
  valor numeric(10,2) not null check (valor > 0),
  unique (custo_id, competencia)
);
alter table public.caixa_custos_pagos enable row level security;
revoke all on public.caixa_custos_pagos from public, anon, authenticated;
grant select, delete on public.caixa_custos_pagos to authenticated;
grant insert (custo_id,competencia,valor) on public.caixa_custos_pagos to authenticated;
create policy pagamentos_equipe on public.caixa_custos_pagos for all to authenticated
  using (exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid())))
  with check (exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid())));

-- A linha de abertura serializa os lançamentos da loja. A diferença para o
-- total já registrado por origem cobre repetições, correções e estornos.
create function caixa_interno.lancar(p_origem text, p_referencia uuid, p_descricao text,
  p_alvo numeric, p_revisao bigint default null) returns numeric
language plpgsql set search_path = '' as $$
declare
  v_ultimo public.caixa_movimentos;
  v_anterior numeric;
  v_delta numeric(14,2);
begin
  if not exists (select 1 from public.chat_equipe where usuario_id = auth.uid()) then
    raise exception 'Acesso ao caixa restrito à equipe.' using errcode = '42501';
  end if;
  if p_alvo is null or not (abs(p_alvo) < 1000000000000) then raise exception 'Valor inválido.'; end if;
  perform 1 from public.caixa_movimentos where origem = 'inicio' for update;
  select * into strict v_ultimo from public.caixa_movimentos order by id desc limit 1;
  if p_origem = 'ajuste' then
    if p_revisao is distinct from v_ultimo.id then
      raise exception 'O caixa mudou. Atualize o saldo e confira o valor novamente.';
    end if;
    v_delta := p_alvo - v_ultimo.saldo;
  else
    select coalesce(sum(valor),0) into v_anterior from public.caixa_movimentos
      where origem = p_origem and referencia = p_referencia;
    v_delta := p_alvo - v_anterior;
    if v_anterior <> 0 then
      p_descricao := (case when p_alvo = 0 then 'Estorno · ' else 'Correção · ' end) || p_descricao;
    end if;
  end if;
  if v_delta <> 0 then
    insert into public.caixa_movimentos (origem,referencia,descricao,valor,saldo)
    values (p_origem,p_referencia,p_descricao,v_delta,v_ultimo.saldo + v_delta);
  end if;
  return v_ultimo.saldo + v_delta;
end $$;
revoke all on function caixa_interno.lancar(text,uuid,text,numeric,bigint) from public, anon, authenticated;

-- Somente esta operação manual pode definir o total contado. A interface
-- envia a revisão que o operador viu, nunca um incremento a repetir.
create function caixa_interno.conferir(p_saldo numeric,p_motivo text,p_revisao bigint) returns numeric
language plpgsql security definer set search_path = '' as $$
begin
  if p_saldo < 0 or p_saldo <> round(p_saldo,2) or
    coalesce(length(btrim(p_motivo)),0) not between 3 and 160 then
    raise exception 'Confira o saldo e informe o motivo do ajuste.';
  end if;
  return caixa_interno.lancar('ajuste',null,btrim(p_motivo),p_saldo,p_revisao);
end $$;
revoke all on function caixa_interno.conferir(numeric,text,bigint) from public, anon, authenticated;
grant execute on function caixa_interno.conferir(numeric,text,bigint) to authenticated;

create function public.ajustar_saldo_caixa(p_saldo numeric,p_motivo text,p_revisao bigint) returns numeric
language sql security invoker set search_path = '' as $$
  select caixa_interno.conferir(p_saldo,p_motivo,p_revisao);
$$;
revoke all on function public.ajustar_saldo_caixa(numeric,text,bigint) from public, anon, authenticated;
grant execute on function public.ajustar_saldo_caixa(numeric,text,bigint) to authenticated;

-- Recebimento e finalização podem ocorrer em qualquer ordem.
create function caixa_interno.validar_pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.tipo_venda = 'encomenda' and
    (new.status <> 'entregue' or new.tipo_venda <> old.tipo_venda) and
    exists (select 1 from public.encomenda_acertos where pedido_id = old.id) then
    raise exception 'Desfaça o acerto antes de reabrir a encomenda.';
  end if;
  if tg_op = 'INSERT' and new.pagamento_recebido is null then new.pagamento_recebido := false; end if;
  if new.status = 'cancelado' then new.pagamento_recebido := false; end if;
  if tg_op = 'UPDATE' and new.pagamento_recebido is not true and
      (old.pagamento_recebido is distinct from new.pagamento_recebido) then
    new.pagamento_recebido := case when old.created_at <
      (select criado_em from public.caixa_movimentos where origem = 'inicio') then null else false end;
  end if;
  if new.pagamento_recebido then
    if new.tipo_venda <> 'varejo' or coalesce(new.valor_liquido_recebido,new.valor_total) <= 0 then
      raise exception 'Somente pedidos de varejo com valor positivo podem ser recebidos.';
    end if;
    if not exists (select 1 from public.chat_equipe where usuario_id = auth.uid()) then
      raise exception 'Acesso ao caixa restrito à equipe.' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.pagamento_recebido and
      (new.valor_total <> old.valor_total or new.valor_liquido_recebido is distinct from old.valor_liquido_recebido) then
      raise exception 'Desfaça o recebimento antes de alterar o valor do pedido.';
    end if;
  end if;
  return new;
end $$;
revoke all on function caixa_interno.validar_pedido() from public, anon, authenticated;
create trigger caixa_validar_pedido before insert or update of status, pagamento_recebido, valor_total, valor_liquido_recebido, tipo_venda
on public.pedidos for each row execute function caixa_interno.validar_pedido();

create function caixa_interno.pedido() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(new.id,old.id);
  v_total numeric := 0;
  v_cliente text;
begin
  if not (coalesce(new.pagamento_recebido,false) or coalesce(old.pagamento_recebido,false)) then return null; end if;
  if new.status = 'entregue' and new.tipo_venda = 'varejo' and new.pagamento_recebido then
    v_total := coalesce(new.valor_liquido_recebido,new.valor_total);
  end if;
  select nome into v_cliente from public.clientes where id = coalesce(new.cliente_id,old.cliente_id);
  perform caixa_interno.lancar('pedido',v_id,concat('Pedido · ',v_cliente,' #',left(v_id::text,8)),v_total);
  return null;
end $$;
revoke all on function caixa_interno.pedido() from public, anon, authenticated;
create trigger caixa_pedido after insert or update of status,pagamento_recebido or delete
on public.pedidos for each row execute function caixa_interno.pedido();

create function caixa_interno.acerto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pedido uuid := coalesce(new.pedido_id,old.pedido_id);
  v_cliente text;
  v_inicio timestamptz;
  v_valor numeric := 0;
begin
  select criado_em into strict v_inicio from public.caixa_movimentos where origem = 'inicio';
  if coalesce(old.created_at,new.created_at) < v_inicio then return null; end if;
  select c.nome into v_cliente from public.pedidos p join public.clientes c on c.id = p.cliente_id
    where p.id = v_pedido and p.tipo_venda = 'encomenda' and p.status = 'entregue' for update of p;
  if tg_op <> 'DELETE' then
    if not found or new.valor_recebido < 0 then raise exception 'Confira o valor e finalize a encomenda antes do acerto.'; end if;
    if new.data >= date_trunc('day',v_inicio,'America/Fortaleza') then v_valor := new.valor_recebido; end if;
  end if;
  perform caixa_interno.lancar('acerto',coalesce(new.id,old.id),
    concat('Acerto · ',v_cliente,' #',left(v_pedido::text,8)),v_valor);
  return null;
end $$;
revoke all on function caixa_interno.acerto() from public, anon, authenticated;
create trigger caixa_acerto after insert or update of valor_recebido,data,pedido_id or delete
on public.encomenda_acertos for each row execute function caixa_interno.acerto();

-- Só o preço total da compra afeta o dinheiro. Consumos FIFO, embalagens,
-- perdas e ajustes do inventário não cobram o mesmo insumo outra vez.
create function caixa_interno.compra() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text;
  v_inicio timestamptz;
  v_valor numeric := 0;
begin
  if tg_op = 'UPDATE' and new.ajuste_id is distinct from old.ajuste_id then
    raise exception 'Uma compra não pode ser convertida em ajuste de inventário.';
  end if;
  if coalesce(old.ajuste_id,new.ajuste_id) is not null then return null; end if;
  select criado_em into v_inicio from public.caixa_movimentos where origem = 'inicio';
  if coalesce(old.created_at,new.created_at) < v_inicio then return null; end if;
  select nome into v_nome from public.insumos where id = coalesce(new.insumo_id,old.insumo_id);
  if tg_op = 'DELETE' and not found then
    raise exception 'O insumo tem compras no histórico. Corrija os lotes antes de excluir o cadastro.';
  end if;
  if new.data >= date_trunc('day',v_inicio,'America/Fortaleza') then
    v_valor := -round(new.quantidade * new.preco_unitario,2);
  end if;
  perform caixa_interno.lancar('compra',coalesce(new.id,old.id),'Compra · ' || v_nome,v_valor);
  return null;
end $$;
revoke all on function caixa_interno.compra() from public, anon, authenticated;
create trigger caixa_compra after insert or update of quantidade,preco_unitario,data,ajuste_id or delete
on public.insumo_lotes for each row execute function caixa_interno.compra();

create function caixa_interno.custo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_custo public.custos_mensais;
begin
  select * into strict v_custo from public.custos_mensais where id = coalesce(new.custo_id,old.custo_id) for no key update;
  if tg_op = 'INSERT' and (new.valor <> v_custo.valor or new.competencia < v_custo.competencia
      or new.competencia > v_custo.encerrado_em
      or (v_custo.tipo = 'unica' and new.competencia <> v_custo.competencia)
      or (v_custo.tipo = 'parcelado' and new.competencia >= v_custo.competencia + make_interval(months => v_custo.parcelas))) then
    raise exception 'Confira o valor e a competência do custo antes de pagar.';
  end if;
  perform caixa_interno.lancar('custo',coalesce(new.id,old.id),
    v_custo.descricao || ' · ' || to_char(coalesce(new.competencia,old.competencia),'MM/YYYY'),-coalesce(new.valor,0));
  return null;
end $$;
revoke all on function caixa_interno.custo() from public, anon, authenticated;
create trigger caixa_custo after insert or delete on public.caixa_custos_pagos
for each row execute function caixa_interno.custo();

-- Encerrar uma recorrência ou reduzir as parcelas não pode ocultar um pagamento.
create function caixa_interno.validar_edicao_custo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.caixa_custos_pagos p where p.custo_id = old.id and
      (p.competencia < new.competencia or p.competencia > new.encerrado_em
       or (new.tipo = 'unica' and p.competencia <> new.competencia)
       or (new.tipo = 'parcelado' and p.competencia >= new.competencia + make_interval(months => new.parcelas)))
  ) then
    raise exception 'O novo período deixa pagamentos de fora. Confira as parcelas pagas no Financeiro.';
  end if;
  return new;
end $$;
revoke all on function caixa_interno.validar_edicao_custo() from public, anon, authenticated;
create trigger caixa_proteger_pagamentos before update of tipo,competencia,parcelas,encerrado_em on public.custos_mensais
for each row execute function caixa_interno.validar_edicao_custo();

-- O saldo é global. Extrato, fluxos e parcelas seguem o período da tela.
-- O cursor só pagina o histórico, sem alterar os totais.
create function public.resumo_caixa(p_inicio timestamptz, p_fim timestamptz, p_antes bigint default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with periodo as (
    select id,criado_em,origem,referencia,descricao,valor,saldo from public.caixa_movimentos
    where criado_em >= p_inicio and criado_em < p_fim
  ), operacoes as (
    -- Corrigir uma compra de 100 para 90 não cria 10 em recebimentos.
    select origem, referencia, sum(valor) valor, count(*) registros from periodo group by origem, referencia
  ), totais as (
    select coalesce(sum(valor) filter (where origem <> 'ajuste' and valor > 0),0) entradas,
           coalesce(-sum(valor) filter (where origem <> 'ajuste' and valor < 0),0) saidas,
           coalesce(sum(valor) filter (where origem = 'ajuste'),0) ajustes,
           coalesce(sum(registros),0) quantidade from operacoes
  ), pagina as (
    select * from periodo where p_antes is null or id < p_antes order by id desc limit 30
  ), pagamentos as (
    select id,custo_id,competencia,valor from public.caixa_custos_pagos
    where competencia >= date_trunc('month',p_inicio at time zone 'America/Fortaleza')::date
      and competencia < (p_fim at time zone 'America/Fortaleza')
  )
  select jsonb_build_object(
    'saldo', m.saldo, 'revisao', m.id, 'abertoEm', (select criado_em from public.caixa_movimentos where origem = 'inicio'),
    'aReceber', (select jsonb_build_object('pedidos',count(*),'valor',coalesce(sum(coalesce(valor_liquido_recebido,valor_total)),0))
      from public.pedidos where status = 'entregue' and tipo_venda = 'varejo' and pagamento_recebido = false
        and coalesce(valor_liquido_recebido,valor_total) > 0),
    'entradas', t.entradas, 'saidas', t.saidas, 'ajustes', t.ajustes, 'quantidade', t.quantidade,
    'movimentos', coalesce((select jsonb_agg(p order by p.id desc) from pagina p),'[]'),
    'pagamentos', coalesce((select jsonb_agg(c) from pagamentos c),'[]'))
  from public.caixa_movimentos m cross join totais t order by m.id desc limit 1;
$$;
revoke all on function public.resumo_caixa(timestamptz,timestamptz,bigint) from public, anon, authenticated;
grant execute on function public.resumo_caixa(timestamptz,timestamptz,bigint) to authenticated;

-- Validar a mesma linha em duas abas não pode criar duas compras. A nota,
-- o lote e a saída de caixa são confirmados na mesma transação.
create function public.validar_item_nota_crm(p_nota_id uuid,p_item_id uuid,p_insumo_id uuid,p_quantidade numeric,p_valor numeric)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_item public.nota_itens;
  v_data date;
  v_fator int;
  v_lote uuid;
begin
  select data_compra into strict v_data from public.notas_fiscais where id = p_nota_id for update;
  select * into strict v_item from public.nota_itens where id = p_item_id and nota_id = p_nota_id for update;
  if v_item.validado then raise exception 'Esse item já foi validado.'; end if;
  if not (p_quantidade > 0 and p_quantidade < 1000000000 and p_valor >= 0 and p_valor < 100000000) then
    raise exception 'Quantidade ou valor inválido.';
  end if;
  select case when unidade_base = 'un' then 1 else 1000 end into strict v_fator from public.insumos where id = p_insumo_id;
  v_lote := public.registrar_entrada_insumo(p_insumo_id,p_quantidade / v_fator,round(p_valor,2),
    (v_data + time '12:00') at time zone 'America/Fortaleza');
  update public.nota_itens set insumo_id = p_insumo_id, quantidade = p_quantidade, valor = p_valor, validado = true
    where id = p_item_id;
  insert into public.insumo_apelidos (insumo_id,texto_nota) values (p_insumo_id,v_item.texto_original)
    on conflict (texto_nota) do update set insumo_id = excluded.insumo_id;
  update public.notas_fiscais set valor_total = itens.total,
    status = case when itens.concluida then 'confirmada' else status end
  from (select sum(valor) total, bool_and(validado) concluida from public.nota_itens where nota_id = p_nota_id) itens
  where id = p_nota_id;
  return v_lote;
end $$;
revoke all on function public.validar_item_nota_crm(uuid,uuid,uuid,numeric,numeric) from public, anon, authenticated;
grant execute on function public.validar_item_nota_crm(uuid,uuid,uuid,numeric,numeric) to authenticated;

-- O valor do acerto só é efetivado se as sobras e perdas forem gravadas.
create function public.registrar_acerto_crm(p_pedido uuid,p_valor numeric,p_data timestamptz,p_obs text,p_itens jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_acerto uuid;
  v_item uuid;
  v_perda uuid;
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
      insert into public.perdas(produto_id,quantidade,custo_unitario,motivo,data)
      values (s."produtoId",s."qtdSobra",public.custo_receita_produto_crm(s."produtoId"),
        'Sobra de encomenda não revendida',v_data) returning id into v_perda;
      update public.encomenda_acerto_itens set perda_id = v_perda where id = v_item;
    end if;
  end loop;
  return v_acerto;
end $$;
-- Esta função lê apenas o custo dos ingredientes já visíveis sob RLS.
grant execute on function public.custo_receita_produto_crm(uuid) to authenticated;
revoke all on function public.registrar_acerto_crm(uuid,numeric,timestamptz,text,jsonb) from public, anon, authenticated;
grant execute on function public.registrar_acerto_crm(uuid,numeric,timestamptz,text,jsonb) to authenticated;

create function public.desfazer_acerto_crm(p_acerto uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.encomenda_acertos where id = p_acerto for update;
  if not found then raise exception 'Acerto não encontrado.'; end if;
  delete from public.perdas where id in (select perda_id from public.encomenda_acerto_itens where acerto_id = p_acerto);
  delete from public.encomenda_acertos where id = p_acerto;
end $$;
revoke all on function public.desfazer_acerto_crm(uuid) from public, anon, authenticated;
grant execute on function public.desfazer_acerto_crm(uuid) to authenticated;
