-- Aplicar com a migração dos pedidos na mesma transação, após conferir o saldo físico.
lock table public.produtos in share row exclusive mode;

-- A etapa pertence ao uso. Mudar a categoria amanhã não altera a ficha de hoje.
alter table public.receita_insumos add column etapa text
  check (etapa in ('producao', 'recheio', 'finalizacao'));
update public.receita_insumos r
  set etapa = case when i.categoria = 'topping' then 'finalizacao' else 'producao' end
  from public.insumos i where i.id = r.insumo_id;

-- Apenas as fichas conferidas com a cozinha. Mantém o total e o próprio insumo.
do $$
declare
  uso record;
  saldos jsonb;
begin
  for uso in
    select ri.*, r.nome, r.rendimento_cookies, i.unidade_base, ficha.ingrediente, ficha.top_g,
           count(ri.id) over (partition by r.id) as ocorrencias
    from (values
      ('Nutella (Cobertura)', 'Nutella', 5),
      ('Churros', 'Doce de leite', 5),
      ('Nutella (Encomenda)', 'Nutella', 0),
      ('Kinder Bueno', 'Creme de Kinder - Caribe', 0),
      ('Red Galak', 'Creme de Galak', 0),
      ('Ovomaltine', 'Creme de ovomaltine', 0)
    ) ficha(receita, ingrediente, top_g)
    join public.receitas r on r.nome = ficha.receita
    left join (public.receita_insumos ri join public.insumos i on i.id = ri.insumo_id)
      on ri.receita_id = r.id and i.nome = ficha.ingrediente
  loop
    if uso.ocorrencias <> 1 then
      raise exception 'Confira o ingrediente % na ficha %. Esperada uma única linha.', uso.ingrediente, uso.nome;
    end if;
    if uso.unidade_base <> 'g' or uso.rendimento_cookies <> 11
       or uso.quantidade <> (15 + uso.top_g) * uso.rendimento_cookies then
      raise exception 'Confira as quantidades de recheio e finalização da ficha %.', uso.nome;
    end if;
    update public.receita_insumos set etapa = 'recheio', quantidade = 15 * uso.rendimento_cookies
      where id = uso.id;
    if uso.top_g > 0 then
      insert into public.receita_insumos(receita_id, insumo_id, quantidade, etapa)
        values (uso.receita_id, uso.insumo_id, uso.top_g * uso.rendimento_cookies, 'finalizacao');
    end if;
  end loop;

  -- Só aceita saldo antigo conferido sem top. Uma movimentação invalida a conferência.
  select coalesce(jsonb_object_agg(p.id, jsonb_build_array(p.qtd_estoque, extract(epoch from p.updated_at))), '{}')
    into saldos from public.produtos p where p.qtd_estoque > 0 and exists (
      select from public.receita_insumos ri where ri.receita_id = p.receita_id and ri.etapa = 'finalizacao'
    );
  if saldos <> coalesce(nullif(current_setting('seucookie.bases_conferidas', true), '')::jsonb, '{}') then
    raise exception 'Confira o saldo antigo e as coberturas pendentes antes da migração. Consulte FINALIZACOES.md.';
  end if;
end $$;
alter table public.receita_insumos alter column etapa set not null;

-- Preserva a leitura autenticada e exige a mesma equipe da RPC nas escritas diretas.
revoke truncate on public.receitas, public.receita_insumos from public, anon, authenticated;
create policy criar_equipe on public.receitas as restrictive for insert to authenticated
  with check (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy editar_equipe on public.receitas as restrictive for update to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())))
  with check (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy excluir_equipe on public.receitas as restrictive for delete to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy criar_equipe on public.receita_insumos as restrictive for insert to authenticated
  with check (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy editar_equipe on public.receita_insumos as restrictive for update to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())))
  with check (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));
create policy excluir_equipe on public.receita_insumos as restrictive for delete to authenticated
  using (exists (select from public.chat_equipe where usuario_id = (select auth.uid())));

-- Clientes antigos ainda podem inserir uma linha omitindo a etapa.
create function public.etapa_ingrediente_receita() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_insumo public.insumos;
begin
  select * into strict v_insumo from public.insumos where id = new.insumo_id;
  if new.etapa is null then
    new.etapa := case when v_insumo.categoria = 'topping' then 'finalizacao' else 'producao' end;
  end if;
  if new.etapa in ('recheio', 'finalizacao') and (v_insumo.arquivado or v_insumo.categoria in ('embalagens','custos')) then
    raise exception 'Escolha um ingrediente ativo para o recheio ou a finalização.';
  end if;
  return new;
end $$;
revoke all on function public.etapa_ingrediente_receita() from public, anon, authenticated;
create trigger etapa_ingrediente_receita before insert or update on public.receita_insumos
  for each row execute function public.etapa_ingrediente_receita();

create or replace function public.salvar_receita_crm(
  p_id uuid, p_nome text, p_rendimento integer, p_itens jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_etapas jsonb;
begin
  if not exists (select from public.chat_equipe where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à equipe.' using errcode = '42501';
  end if;
  if nullif(trim(p_nome), '') is null or p_rendimento is null or p_rendimento <= 0
    or jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nome, rendimento positivo e insumos são obrigatórios.';
  end if;
  if exists (select from jsonb_to_recordset(p_itens) x(quantidade numeric)
    where quantidade is null or not (quantidade between 0.001 and 999999999.999)
      or quantidade <> round(quantidade, 3)) then
    raise exception 'Use quantidades positivas com até três casas decimais.';
  end if;

  if p_id is null then
    insert into public.receitas(nome, rendimento_cookies) values(trim(p_nome), p_rendimento) returning id into v_id;
  else
    update public.receitas set nome = trim(p_nome), rendimento_cookies = p_rendimento
      where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Receita não encontrada.'; end if;
    -- Ao editar por um cliente antigo, só dá para inferir a etapa se houver um uso único.
    if exists (select from public.receita_insumos r
      join jsonb_to_recordset(p_itens) x(insumo_id uuid, etapa text) using (insumo_id)
      where r.receita_id = v_id and x.etapa is null
      group by insumo_id having count(distinct r.etapa) > 1) then
      raise exception 'Informe a etapa de cada uso do mesmo ingrediente.';
    end if;
    select jsonb_object_agg(insumo_id, etapa) into v_etapas from public.receita_insumos where receita_id = v_id;
    delete from public.receita_insumos where receita_id = v_id;
  end if;
  insert into public.receita_insumos(receita_id, insumo_id, quantidade, etapa)
    select v_id, x.insumo_id, x.quantidade, coalesce(x.etapa, v_etapas ->> x.insumo_id::text)
    from jsonb_to_recordset(p_itens) x(insumo_id uuid, quantidade numeric, etapa text);
  if not exists (select from public.receita_insumos where receita_id = v_id and etapa <> 'finalizacao') then
    raise exception 'Inclua ao menos um ingrediente na produção.';
  end if;
  if exists (select from public.receita_insumos where receita_id = v_id
    group by insumo_id, etapa having count(*) > 1) then
    raise exception 'Informe cada ingrediente uma vez por etapa.';
  end if;
  return v_id;
end $$;

-- O preço original de uma retirada antiga não pode ser reconstruído a partir do lote editável.
alter table public.producao_consumos add column preco_unitario numeric
  check (preco_unitario > 0 and preco_unitario < 'Infinity'::numeric);
revoke insert, update, delete, truncate on public.producoes, public.producao_consumos, public.insumo_lotes
  from public, anon, authenticated;

create schema producao_interno;
revoke all on schema producao_interno from public, anon, authenticated;
grant usage on schema producao_interno to authenticated;

-- A produção e o pedido registram as retiradas em históricos diferentes.
create function producao_interno.retirar_fifo(p_insumo_id uuid, p_quantidade numeric)
returns table(lote_id uuid, quantidade numeric, preco_unitario numeric)
language plpgsql security invoker set search_path = '' as $$
declare
  v_restante numeric := p_quantidade;
  v_nome text;
  v_lote record;
begin
  select nome into v_nome from public.insumos where id = p_insumo_id and not arquivado for update;
  if not found then raise exception 'Insumo não encontrado ou arquivado.'; end if;
  if not (p_quantidade > 0 and p_quantidade < 'Infinity'::numeric) or p_quantidade is null then
    raise exception 'Quantidade inválida de %.', v_nome;
  end if;
  for v_lote in
    select l.id, l.quantidade_restante, l.preco_unitario from public.insumo_lotes l
      where l.insumo_id = p_insumo_id and l.quantidade_restante > 0
      order by l.data, l.created_at, l.id for update
  loop
    if v_lote.preco_unitario <= 0 or v_lote.preco_unitario >= 'Infinity'::numeric then
      raise exception 'Custo pendente de %. Confira o lote antes de confirmar.', v_nome;
    end if;
    lote_id := v_lote.id;
    preco_unitario := v_lote.preco_unitario;
    quantidade := least(v_lote.quantidade_restante, v_restante);
    update public.insumo_lotes set quantidade_restante = v_lote.quantidade_restante - retirar_fifo.quantidade
      where id = v_lote.id;
    return next;
    v_restante := v_restante - quantidade;
    exit when v_restante = 0;
  end loop;
  if v_restante > 0 then
    raise exception 'Estoque insuficiente de %: precisa de %, tem %.',
      v_nome, round(p_quantidade, 3), round(p_quantidade - v_restante, 3);
  end if;
  perform public.sincronizar_insumo_por_lotes(p_insumo_id);
end $$;
revoke all on function producao_interno.retirar_fifo(uuid, numeric) from public, anon, authenticated;

create or replace function public.consumir_insumo_fifo(
  p_producao_id uuid, p_insumo_id uuid, p_quantidade numeric
) returns void language sql security invoker set search_path = '' as $$
  insert into public.producao_consumos(producao_id, lote_id, quantidade, preco_unitario)
    select p_producao_id, f.lote_id, f.quantidade, f.preco_unitario
      from producao_interno.retirar_fifo(p_insumo_id, p_quantidade) f;
$$;
revoke all on function public.consumir_insumo_fifo(uuid, uuid, numeric),
  public.reverter_estoque_producao(uuid) from public, anon, authenticated;

-- Registro e correção aplicam a mesma ficha. O estorno usa apenas as retiradas originais.
create function producao_interno.gravar(
  p_acao text, p_producao_id uuid, p_receita_id uuid, p_produto_id uuid, p_quantidade integer, p_data timestamptz
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_anterior public.producoes;
  v_id uuid;
  v_rendimento integer;
  v_item record;
begin
  if not exists (select from public.chat_equipe where usuario_id = auth.uid()) then
    raise exception 'Acesso restrito à equipe.' using errcode = '42501';
  end if;
  if p_acao is null or p_acao not in ('registrar', 'atualizar', 'estornar') then
    raise invalid_parameter_value;
  end if;
  if p_acao <> 'registrar' then
    select * into v_anterior from public.producoes where id = p_producao_id for update;
    if not found then raise exception 'Produção não encontrada.'; end if;
    if not coalesce((select bool_and(preco_unitario is not null) from public.producao_consumos
      where producao_id = p_producao_id), false) then
      raise exception 'Produção anterior à separação de finalizações. Confira o histórico antes de ajustar o estoque.';
    end if;
    if p_acao = 'atualizar' and v_anterior.receita_id = p_receita_id
      and v_anterior.produto_id = p_produto_id and v_anterior.quantidade_produzida = p_quantidade then
      update public.producoes set data = coalesce(p_data, data) where id = p_producao_id;
      return p_producao_id;
    end if;
  end if;
  if p_acao <> 'estornar' then
    if p_quantidade is null or p_quantidade <= 0 then
      raise exception 'Quantidade produzida deve ser maior que zero.';
    end if;
    select rendimento_cookies into v_rendimento from public.receitas where id = p_receita_id for share;
    if v_rendimento is null or v_rendimento <= 0 then
      raise exception 'Receita inválida ou sem rendimento definido.';
    end if;
  end if;

  -- Trava primeiro os produtos e depois a união dos insumos, sempre na mesma ordem.
  perform 1 from public.produtos where id in (v_anterior.produto_id, p_produto_id) order by id for update;
  if p_acao <> 'estornar' and not exists (select from public.produtos
    where id = p_produto_id and tipo_produto = 'cookie' and receita_id = p_receita_id) then
    raise exception 'O produto precisa ser um cookie vinculado à receita informada.';
  end if;
  perform 1 from public.insumos where id in (
    select insumo_id from public.receita_insumos where receita_id = p_receita_id and etapa <> 'finalizacao'
    union
    select l.insumo_id from public.producao_consumos c join public.insumo_lotes l on l.id = c.lote_id
      where c.producao_id = v_anterior.id
  ) order by id for update;

  if p_acao = 'registrar' then
    insert into public.producoes(receita_id, produto_id, quantidade_produzida, data)
      values (p_receita_id, p_produto_id, p_quantidade, coalesce(p_data, now())) returning id into v_id;
  else
    if (select qtd_estoque from public.produtos where id = v_anterior.produto_id) < v_anterior.quantidade_produzida then
      raise exception 'Cookies insuficientes em estoque para estornar a produção original.';
    end if;
    perform public.reverter_estoque_producao(p_producao_id);
    if p_acao = 'estornar' then
      delete from public.producoes where id = p_producao_id;
      return p_producao_id;
    end if;
    update public.producoes set receita_id = p_receita_id, produto_id = p_produto_id,
      quantidade_produzida = p_quantidade, data = coalesce(p_data, data)
      where id = p_producao_id returning id into v_id;
  end if;
  for v_item in
    select insumo_id, sum(quantidade) as quantidade from public.receita_insumos
      where receita_id = p_receita_id and etapa <> 'finalizacao' group by insumo_id order by insumo_id
  loop
    perform public.consumir_insumo_fifo(v_id, v_item.insumo_id, v_item.quantidade * p_quantidade / v_rendimento);
  end loop;
  if not found then raise exception 'Inclua ao menos um ingrediente na produção.'; end if;
  update public.produtos set qtd_estoque = qtd_estoque + p_quantidade, disponivel = true where id = p_produto_id;
  return v_id;
end $$;
revoke all on function producao_interno.gravar(text, uuid, uuid, uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function producao_interno.gravar(text, uuid, uuid, uuid, integer, timestamptz) to authenticated;

create or replace function public.registrar_producao(
  p_receita_id uuid, p_produto_id uuid, p_quantidade integer, p_data timestamptz default now()
) returns uuid language sql security invoker set search_path = '' as $$
  select producao_interno.gravar('registrar', null, p_receita_id, p_produto_id, p_quantidade, p_data);
$$;

create or replace function public.atualizar_producao(
  p_producao_id uuid, p_receita_id uuid, p_produto_id uuid, p_quantidade integer, p_data timestamptz default null
) returns void language sql security invoker set search_path = '' as $$
  select producao_interno.gravar('atualizar', p_producao_id, p_receita_id, p_produto_id, p_quantidade, p_data);
$$;

create or replace function public.estornar_producao(p_producao_id uuid)
returns void language sql security invoker set search_path = '' as $$
  select producao_interno.gravar('estornar', p_producao_id, null, null, null, null);
$$;

revoke all on function public.registrar_producao(uuid, uuid, integer, timestamptz),
  public.atualizar_producao(uuid, uuid, uuid, integer, timestamptz), public.estornar_producao(uuid) from public, anon;
grant execute on function public.registrar_producao(uuid, uuid, integer, timestamptz),
  public.atualizar_producao(uuid, uuid, uuid, integer, timestamptz), public.estornar_producao(uuid) to authenticated;
