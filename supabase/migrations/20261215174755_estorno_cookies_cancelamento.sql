-- A composição já guarda o total por sabor, inclusive nas caixas com quantidade > 1.
-- A devolução acontece uma única vez: na mudança de status OU na exclusão ativa.
create function public.movimentar_cookies_pedido()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_cookie record;
  v_reabrindo boolean := old.status = 'cancelado';
  v_delta bigint;
begin
  if old.tipo_venda = 'encomenda' and exists (
    select from public.encomenda_acertos where pedido_id = old.id
  ) then
    raise exception 'Desfaça o acerto da encomenda antes de cancelar ou excluir.';
  end if;

  -- Soma avulsos e caixas antes de conferir a disponibilidade para reabrir.
  -- Os bloqueios em ordem estável também protegem contra vendas simultâneas.
  for v_cookie in
    select p.id, p.nome, p.qtd_estoque, venda.quantidade
    from public.produtos p
    join (
      select coalesce(c.cookie_produto_id, i.produto_id) as produto_id,
             sum(coalesce(c.quantidade, i.quantidade)) as quantidade
      from public.pedido_itens i
      left join public.pedido_item_composicao c on c.pedido_item_id = i.id
      where i.pedido_id = old.id
      group by 1
    ) venda on venda.produto_id = p.id
    where p.tipo_produto = 'cookie' and p.codigo_natal is null
    order by p.id for update of p
  loop
    if v_reabrindo and v_cookie.qtd_estoque < v_cookie.quantidade then
      raise exception 'Estoque insuficiente de % para reabrir o pedido.', v_cookie.nome;
    end if;
    v_delta := case when v_reabrindo then -v_cookie.quantidade else v_cookie.quantidade end;
    update public.produtos
    set qtd_estoque = qtd_estoque + v_delta,
        disponivel = qtd_estoque + v_delta > 0 and canal <> 'encomenda'
    where id = v_cookie.id;
  end loop;
  return old;
end $$;

revoke all on function public.movimentar_cookies_pedido() from public, anon, authenticated;
create trigger cookies_pedido_status after update of status on public.pedidos for each row
  when ((old.status = 'cancelado') <> (new.status = 'cancelado'))
  execute function public.movimentar_cookies_pedido();
create trigger cookies_pedido_exclusao before delete on public.pedidos for each row
  when (old.status <> 'cancelado') execute function public.movimentar_cookies_pedido();

-- O acerto de uma consignação já devolve as sobras. Ele e o cancelamento
-- precisam ser mutuamente exclusivos, mesmo quando chegam ao mesmo tempo.
create function public.validar_acerto_pedido_ativo()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if (select status from public.pedidos where id = new.pedido_id for no key update) = 'cancelado' then
    raise exception 'Reabra a encomenda antes de registrar o acerto.';
  end if;
  return new;
end $$;
revoke all on function public.validar_acerto_pedido_ativo() from public, anon, authenticated;
create trigger acerto_pedido_ativo before insert or update of pedido_id on public.encomenda_acertos
  for each row execute function public.validar_acerto_pedido_ativo();

-- Uma edição em pedido cancelado só muda os itens que serão baixados na reabertura.
-- Na exclusão em cascata o pai já saiu e a devolução já foi tratada por ele.
create or replace function public.sincronizar_estoque_pedido_item()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_sabor record;
begin
  if tg_op <> 'INSERT' and (select p.status from public.pedidos p
    where p.id = old.pedido_id for no key update) <> 'cancelado' then
    perform public.ajustar_estoque_produto(old.produto_id, old.quantidade);
    if tg_op = 'DELETE' then
      -- Antes de remover diretamente uma caixa ainda temos acesso aos sabores.
      for v_sabor in select cookie_produto_id, quantidade from public.pedido_item_composicao
        where pedido_item_id = old.id order by cookie_produto_id
      loop
        perform public.ajustar_estoque_produto(v_sabor.cookie_produto_id, v_sabor.quantidade);
      end loop;
    end if;
  end if;
  if tg_op <> 'DELETE' and (select p.status from public.pedidos p
    where p.id = new.pedido_id for no key update) <> 'cancelado' then
    perform public.ajustar_estoque_produto(new.produto_id, -new.quantidade);
  end if;
  return coalesce(new, old);
end $$;

drop trigger pedido_itens_sincronizar_estoque on public.pedido_itens;
create trigger pedido_itens_sincronizar_estoque after insert or update on public.pedido_itens
  for each row execute function public.sincronizar_estoque_pedido_item();
create trigger pedido_itens_estornar_estoque before delete on public.pedido_itens
  for each row execute function public.sincronizar_estoque_pedido_item();

create or replace function public.sincronizar_estoque_composicao_box()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and (select p.status from public.pedidos p
    join public.pedido_itens i on i.pedido_id = p.id
    where i.id = old.pedido_item_id for no key update of p) <> 'cancelado' then
    perform public.ajustar_estoque_produto(old.cookie_produto_id, old.quantidade);
  end if;
  if tg_op <> 'DELETE' and (select p.status from public.pedidos p
    join public.pedido_itens i on i.pedido_id = p.id
    where i.id = new.pedido_item_id for no key update of p) <> 'cancelado' then
    perform public.ajustar_estoque_produto(new.cookie_produto_id, -new.quantidade);
  end if;
  return null;
end $$;

revoke all on function public.sincronizar_estoque_pedido_item(), public.sincronizar_estoque_composicao_box()
  from public, anon, authenticated;
