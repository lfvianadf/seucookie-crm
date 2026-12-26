-- A marca do link é operacional. Não confirma o recebimento nem movimenta o caixa.
alter table public.pedidos add column link_cartao_enviado_em timestamptz;

-- O link antigo deixa de servir quando o valor muda ou a venda é cancelada.
create function chat_privado.invalidar_link_cartao() returns trigger
language plpgsql security invoker set search_path = '' as $func$
begin
  if new.status='cancelado' or new.valor_total is distinct from old.valor_total
     or coalesce(new.observacoes,'') not like '% · Enviar link do cartão%' then
    new.link_cartao_enviado_em := null;
  end if;
  return new;
end $func$;
revoke all on function chat_privado.invalidar_link_cartao() from public,anon,authenticated;
create trigger pedido_revisar_link before update of status,valor_total,observacoes on public.pedidos
  for each row when (old.link_cartao_enviado_em is not null)
  execute function chat_privado.invalidar_link_cartao();

-- A ficha do Chat usa o cliente já vinculado. O formulário deve ter mostrado
-- cada pedido em aberto antes de aceitar uma venda adicional para a mesma pessoa.
create function public.chat_criar_pedido(
  p_cliente uuid, p_itens jsonb, p_embalagens jsonb, p_observacoes text, p_abertos uuid[]
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  pedido uuid;
begin
  if not exists (select from public.chat_equipe) then
    raise exception 'Acesso restrito à equipe de atendimento.' using errcode='42501';
  end if;
  perform 1 from public.clientes where id=p_cliente for update;
  if not found then raise exception 'Confira o cliente vinculado.'; end if;
  if exists (
    select from public.pedidos where cliente_id=p_cliente and tipo_venda='varejo'
      and status not in ('cancelado','entregue')
      and not (id = any(array_remove(coalesce(p_abertos,'{}'::uuid[]),null)))
  ) then
    raise exception 'Já existe um pedido em andamento. Feche o formulário e confira os pedidos do cliente antes de criar outro.';
  end if;
  pedido := public.criar_pedido_crm(p_cliente,p_itens,p_observacoes,'varejo',null,'whatsapp',null);
  if jsonb_array_length(p_embalagens)>0 then
    perform public.definir_embalagens_pedido(pedido,p_embalagens);
  end if;
  return pedido;
end $$;
revoke all on function public.chat_criar_pedido(uuid,jsonb,jsonb,text,uuid[]) from public,anon;
grant execute on function public.chat_criar_pedido(uuid,jsonb,jsonb,text,uuid[]) to authenticated;

-- A mesma compra pode precisar de pagamento e entrega. Uma linha por pedido,
-- inclusive quando a compra do site foi concluída na conversa.
create view public.chat_pendencias with (security_invoker=true) as
with vendas as (
  select p.id,p.cliente_id,p.origem,p.status,p.data_pedido,p.link_cartao_enviado_em,
    coalesce(p.valor_liquido_recebido,p.valor_total) as valor,
    p.pagamento_recebido is false and coalesce(p.valor_liquido_recebido,p.valor_total)>0 as cobrar,
    case when p.origem in ('whatsapp','site') then
      substring(p.observacoes from '(?n)^WhatsApp · (.+)$') end as instrucao
  from public.pedidos p
  where exists (select from public.chat_equipe) and p.tipo_venda='varejo' and p.status<>'cancelado'
    and (p.status in ('pronto','saiu_entrega') or p.pagamento_recebido is false
      or (p.status in ('novo','em_producao') and p.observacoes like '%WhatsApp · Entrega a combinar com a equipe · %'))
), tarefas as (
  select v.*,
    case when cobrar then case
      when instrucao like '% · Pix' then 'pix'
      when instrucao like '% · Enviar link do cartão' and link_cartao_enviado_em is null then 'cartao'
      when status='entregue' or instrucao like '% · Enviar link do cartão'
        or (status='pronto' and instrucao like '% · Na retirada') then 'pagamento'
    end end as pagamento,
    (status in ('pronto','saiu_entrega') or (status in ('novo','em_producao')
      and coalesce(instrucao like 'Entrega a combinar com a equipe · %',false))) as logistica
  from vendas v
)
select t.id as pedido_id, contato.id as conversa_id,t.cliente_id,cli.nome,cli.telefone,
  t.origem,t.status,t.data_pedido as atividade,t.valor,t.pagamento,t.logistica,
  t.link_cartao_enviado_em,split_part(t.instrucao,' · ',1) as detalhe
from tarefas t
join public.clientes cli on cli.id=t.cliente_id
left join public.chat_mensagens m on m.pedido_agente_id=t.id
left join lateral (
  select c.id from public.chat_caixa c
  where c.cliente_id=t.cliente_id and c.cliente_confirmado
  order by (c.id=m.conversa_id) desc nulls last,c.arquivada,c.atividade desc,c.id limit 1
) contato on true
where t.pagamento is not null or t.logistica
union all
select null,c.id,c.cliente_id,coalesce(nullif(c.nome,''),nullif(c.cliente_nome,''),nullif(c.nome_whatsapp,'')),
  c.telefone,null,null,c.atividade,null,null,false,null,
  coalesce(c.aviso_repasse,case
    when u.saida and u.decisao_agente='humano' then 'Cliente pediu para falar com a equipe'
    when u.saida and u.decisao_agente='anexo' then 'Conferir anexo do cliente'
    when u.saida then 'Continuar atendimento'
    else 'Responder ao cliente' end)
from public.chat_caixa c
join lateral (
  select m.saida,m.decisao_agente,m.pedido_agente_id,m.importada,m.apagada_em
  from public.chat_mensagens m where m.conversa_id=c.id
  order by m.criada_em desc,m.id desc limit 1
) u on true
where exists (select from public.chat_equipe) and not c.arquivada and c.atendimento<>'agente'
  and not u.importada and u.apagada_em is null
  and (not u.saida or (c.atendimento='aguardando' and
    (u.pedido_agente_id is null or c.aviso_repasse is not null)));
revoke all on public.chat_pendencias from public,anon,authenticated;
grant select on public.chat_pendencias to authenticated;

-- O vínculo pedido_agente_id é único. Não atribuímos ao agente vendas
-- manuais da equipe no WhatsApp, nem o faturamento do checkout do site.
create index chat_respostas_periodo_idx on public.chat_mensagens(criada_em)
  where resposta_agente_a is not null;
create function public.chat_indicadores_agente(p_dias integer)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  inicio date;
begin
  if not exists (select from public.chat_equipe) then
    raise exception 'Acesso restrito à equipe de atendimento.' using errcode='42501';
  end if;
  if p_dias is null or p_dias not between 1 and 90 then raise exception 'Período inválido.'; end if;
  inicio := hoje - (p_dias-1);
  return (
    with interacoes as (
      select m.conversa_id, m.decisao_agente, m.estado in ('enviada','entregue','lida') as enviada,
        p.origem,p.status,p.pagamento_recebido,p.valor_total
      from public.chat_mensagens m
      left join public.pedidos p on p.id=m.pedido_agente_id and p.tipo_venda='varejo' and p.status<>'cancelado'
      where m.resposta_agente_a is not null and m.saida and not m.importada
        and m.criada_em>=inicio::timestamp at time zone 'America/Fortaleza'
        and m.criada_em<(hoje+1)::timestamp at time zone 'America/Fortaleza'
        and (m.estado in ('enviada','entregue','lida') or p.id is not null)
    )
    select jsonb_build_object(
      'inicio',inicio,'fim',hoje,
      'conversas',count(distinct conversa_id),
      'respostas',count(*) filter(where enviada),
      'repasses',count(distinct conversa_id) filter(where enviada and decisao_agente<>'continuar'),
      'convertidas',count(distinct conversa_id) filter(where origem='whatsapp'),
      'pedidos',count(*) filter(where origem='whatsapp'),
      'site',count(*) filter(where origem='site'),
      'valor',coalesce(sum(valor_total) filter(where origem='whatsapp'),0),
      'recebido',coalesce(sum(valor_total) filter(where origem='whatsapp' and status='entregue' and pagamento_recebido),0)
    ) from interacoes
  );
end $$;
revoke all on function public.chat_indicadores_agente(integer) from public,anon;
grant execute on function public.chat_indicadores_agente(integer) to authenticated;
