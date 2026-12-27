alter table public.produtos add column arquivado boolean not null default false;

-- Estornos, produção e ajustes de saldo também escrevem em disponivel.
create function public.ocultar_produto_arquivado() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.disponivel := false;
  return new;
end;
$$;
revoke execute on function public.ocultar_produto_arquivado() from public, anon, authenticated;
create trigger ocultar_produto_arquivado before insert or update of arquivado, disponivel
  on public.produtos for each row when (new.arquivado and new.disponivel)
  execute function public.ocultar_produto_arquivado();

-- Uma aba aberta antes do arquivamento ainda pode enviar um pedido antigo.
create function public.validar_item_cardapio() returns trigger
language plpgsql set search_path = '' as $$
declare
  produto uuid;
begin
  if tg_table_name = 'pedido_itens' then
    produto := new.produto_id;
  else
    produto := new.cookie_produto_id;
  end if;
  perform 1 from public.produtos where id = produto and not arquivado
    and (tg_table_name <> 'pedido_itens' or coalesce(codigo_natal, '') not like 'natal-cookie-%')
    for share;
  if not found then
    raise exception 'Um item saiu do cardápio. Confira os produtos do pedido.';
  end if;
  return new;
end;
$$;
revoke execute on function public.validar_item_cardapio() from public, anon, authenticated;
create trigger validar_item_cardapio before insert or update of produto_id on public.pedido_itens
  for each row execute function public.validar_item_cardapio();
create trigger validar_sabor_cardapio before insert or update of cookie_produto_id on public.pedido_item_composicao
  for each row execute function public.validar_item_cardapio();

-- O estado esperado protege uma seleção antiga. Qualquer erro desfaz o lote inteiro.
create function public.gerenciar_cardapio(p_ids uuid[], p_acao text, p_arquivados boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  caixas uuid[];
  alterados integer;
begin
  if not exists (select 1 from public.chat_equipe where usuario_id = (select auth.uid())) then
    raise insufficient_privilege;
  end if;
  if coalesce(cardinality(p_ids), 0) = 0 or p_arquivados is null then
    raise invalid_parameter_value;
  end if;

  select array_agg(distinct box_id) into caixas from public.produto_box_itens
    where cookie_id = any(p_ids) or box_id = any(p_ids);

  if p_acao = 'excluir' then
    delete from public.produtos where id = any(p_ids) and arquivado = p_arquivados;
  elsif (p_acao = 'arquivar' and not p_arquivados) or (p_acao = 'restaurar' and p_arquivados) then
    update public.produtos set arquivado = not p_arquivados
      where id = any(p_ids) and arquivado = p_arquivados;
  else
    raise invalid_parameter_value;
  end if;
  get diagnostics alterados = row_count;
  if alterados <> cardinality(p_ids) then
    raise exception 'A seleção mudou.' using errcode = 'P0002';
  end if;

  -- A caixa comum segue o estoque dos sabores ativos. As natalinas são sob demanda.
  update public.produtos box set disponivel = exists (
    select 1 from public.produto_box_itens b join public.produtos c on c.id = b.cookie_id
    where b.box_id = box.id and not c.arquivado and c.qtd_estoque > 0
  ) where box.id = any(caixas) and box.tipo_produto = 'box' and not box.arquivado
      and box.codigo_natal is null and box.canal <> 'encomenda';
end;
$$;
revoke execute on function public.gerenciar_cardapio(uuid[], text, boolean) from public, anon;
grant execute on function public.gerenciar_cardapio(uuid[], text, boolean) to authenticated;
