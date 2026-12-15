-- O site vende estas opções sob demanda. Os códigos já estão nos carrinhos salvos.
alter table public.produtos add column codigo_natal text unique;

-- Só o cookie de pronta entrega movimenta estoque. A caixa dá baixa pela composição.
create or replace function public.ajustar_estoque_produto(p_produto_id uuid, p_delta integer)
returns void language sql security definer set search_path = '' as $$
  update public.produtos
  set qtd_estoque = greatest(qtd_estoque + p_delta, 0),
      disponivel = (qtd_estoque + p_delta > 0)
  where id = p_produto_id and tipo_produto = 'cookie' and codigo_natal is null;
$$;
revoke all on function public.ajustar_estoque_produto(uuid, integer) from public, anon, authenticated;

-- O visitante não consulta cadastros nem escolhe cliente, origem, status ou valor da venda.
create schema if not exists checkout;
revoke all on schema checkout from public;
grant usage on schema checkout to anon;

create function checkout.criar_pedido_site(p_chave uuid, p_nome text, p_telefone text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := btrim(p_nome);
  v_tel text := regexp_replace(p_telefone, '[^0-9]', '', 'g');
  v_cliente uuid;
  v_pedido uuid;
  v_item_id uuid;
  v_item record;
  v_sabor record;
  v_produto public.produtos%rowtype;
  v_cookie public.produtos%rowtype;
  v_preco numeric;
  v_total numeric := 0;
  v_qtd integer;
  v_caixa boolean;
begin
  if auth.uid() is not null or current_setting('role') <> 'anon' then
    raise exception 'Use o checkout público da loja.';
  end if;
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if p_chave is null or coalesce(length(v_nome), 0) not between 1 and 100 or v_nome !~ '[^[:space:]]'
     or coalesce(v_tel, '') !~ '^[1-9][0-9]{9,10}$' or p_telefone ~ '[^0-9()+ .-]' then
    raise exception 'Confira seu nome e WhatsApp com DDD.';
  end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 50 then
    raise exception 'Confira os itens do carrinho.';
  end if;

  -- A mesma tentativa após uma falha de rede deve devolver o mesmo número, inclusive em paralelo.
  v_pedido := left(encode(sha256(convert_to(jsonb_build_array(p_chave, v_nome, v_tel, p_itens)::text, 'UTF8')), 'hex'), 32)::uuid;
  if exists (select from public.pedidos where id = v_pedido) then return v_pedido; end if;

  select id into v_cliente from public.clientes
    where telefone in (v_tel, '55' || v_tel) order by length(telefone) limit 1;
  if v_cliente is null then
    insert into public.clientes(nome, telefone) values (v_nome, v_tel)
      on conflict (telefone) do nothing returning id into v_cliente;
    if not found then select id into strict v_cliente from public.clientes where telefone = v_tel; end if;
  end if;

  insert into public.pedidos(id, cliente_id, origem, tipo_venda, status, valor_total)
    values (v_pedido, v_cliente, 'site', 'varejo', 'novo', 0)
    on conflict (id) do nothing;
  if not found then return v_pedido; end if;

  for v_item in select * from jsonb_to_recordset(p_itens)
      as i(produto text, quantidade integer, preco_unitario numeric, composicao jsonb)
  loop
    if coalesce(v_item.quantidade, 0) not between 1 and 100 then
      raise exception 'Escolha de 1 a 100 unidades por item.';
    end if;
    select * into v_produto from public.produtos
      where coalesce(codigo_natal, id::text) = v_item.produto and disponivel and canal <> 'encomenda'
        and preco > 0 and coalesce(codigo_natal, '') not like 'natal-cookie-%'
      for update;
    if not found then raise exception 'Um item saiu do cardápio. Atualize a página e reveja o carrinho.'; end if;
    v_caixa := v_produto.tipo_produto = 'box';
    if v_caixa then
      if jsonb_typeof(v_item.composicao) is distinct from 'array' or jsonb_array_length(v_item.composicao) not between 1 and 50 then
        raise exception 'Confira os sabores da caixa.';
      end if;
    elsif v_item.composicao is not null then
      raise exception 'Só a caixa aceita uma seleção de sabores.';
    elsif v_produto.codigo_natal is null and v_produto.qtd_estoque < v_item.quantidade then
      raise exception 'Estoque insuficiente de %. Reduza a quantidade.', v_produto.nome;
    end if;

    -- Uma linha por caixa para que as baixas e os estornos usem exatamente seus sabores.
    for unidade in 1..(case when v_caixa then v_item.quantidade else 1 end) loop
      v_preco := v_produto.preco;
      v_qtd := 0;
      insert into public.pedido_itens(pedido_id, produto_id, quantidade, preco_unitario)
        values (v_pedido, v_produto.id, case when v_caixa then 1 else v_item.quantidade end, v_item.preco_unitario)
        returning id into v_item_id;
      if v_caixa then
        for v_sabor in select * from jsonb_to_recordset(v_item.composicao) as s(produto text, quantidade integer) loop
          if coalesce(v_sabor.quantidade, 0) not between 1 and 100 then raise exception 'Confira a quantidade por sabor.'; end if;
          select p.* into v_cookie from public.produtos p
            join public.produto_box_itens b on b.cookie_id = p.id
            where b.box_id = v_produto.id and coalesce(p.codigo_natal, p.id::text) = v_sabor.produto
              and p.tipo_produto = 'cookie' and p.disponivel and p.canal <> 'encomenda'
              and (p.codigo_natal is null) = (v_produto.codigo_natal is null)
            for update of p;
          if not found then raise exception 'Um sabor da caixa está indisponível. Monte a caixa novamente.'; end if;
          if v_cookie.codigo_natal is null and v_cookie.qtd_estoque < v_sabor.quantidade then
            raise exception 'Estoque insuficiente de % para a caixa.', v_cookie.nome;
          end if;
          v_qtd := v_qtd + v_sabor.quantidade;
          v_preco := v_preco + v_cookie.acrescimo_box * v_sabor.quantidade;
          insert into public.pedido_item_composicao(pedido_item_id, cookie_produto_id, quantidade)
            values (v_item_id, v_cookie.id, v_sabor.quantidade);
        end loop;
        if v_qtd <> v_produto.qtd_cookies_box then raise exception 'Confira a quantidade de cookies da caixa.'; end if;
      end if;
      if v_preco is distinct from v_item.preco_unitario then
        raise exception 'O preço mudou. Atualize a página e adicione o item novamente.';
      end if;
    end loop;
    v_total := v_total + v_preco * v_item.quantidade;
  end loop;
  update public.pedidos set valor_total = v_total where id = v_pedido;
  return v_pedido;
end $$;

create function public.criar_pedido_site(p_chave uuid, p_nome text, p_telefone text, p_itens jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select checkout.criar_pedido_site(p_chave, p_nome, p_telefone, p_itens);
$$;
revoke all on function checkout.criar_pedido_site(uuid,text,text,jsonb), public.criar_pedido_site(uuid,text,text,jsonb)
  from public, authenticated;
grant execute on function checkout.criar_pedido_site(uuid,text,text,jsonb), public.criar_pedido_site(uuid,text,text,jsonb) to anon;
revoke insert on public.clientes, public.pedidos, public.pedido_itens, public.pedido_item_composicao from anon;
revoke execute on function public.buscar_cliente_por_telefone(text) from public, anon;

do $$
begin
  if exists (select from pg_publication where pubname = 'supabase_realtime')
     and not exists (select from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pedidos') then
    alter publication supabase_realtime add table public.pedidos;
  end if;
end $$;
