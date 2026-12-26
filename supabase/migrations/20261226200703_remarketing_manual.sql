-- Última abordagem manual por telefone. Não há tarefa agendada, webhook ou
-- gatilho de envio. A mensagem, quando enviada, fica no histórico do Chat.
create table public.chat_remarketing (
  telefone text primary key check (telefone ~ '^55[1-9][0-9]{9,10}$' and telefone=public.chat_telefone_br(telefone)),
  pausado boolean not null default false,
  mensagem_id uuid unique,
  referencia uuid,
  conversa_id uuid references public.chat_conversas(id) on delete set null,
  motivo text check (motivo in ('compra','interesse','fidelidade')),
  abordado_em timestamptz,
  check ((mensagem_id is null)=(abordado_em is null))
);
create index chat_remarketing_conversa_idx on public.chat_remarketing(conversa_id);
alter table public.chat_remarketing enable row level security;
revoke all on public.chat_remarketing from public,anon,authenticated;
grant select,insert,update on public.chat_remarketing to authenticated;
create policy remarketing_equipe on public.chat_remarketing for all to authenticated
  using (exists (select from public.chat_equipe)) with check (exists (select from public.chat_equipe));

-- Os sinais ficam no banco. A lista não traz o texto da conversa, notas
-- internas ou dados do pagamento. Agrupa também números com e sem o nono dígito.
create view public.chat_oportunidades with (security_invoker=true) as
with conversas as materialized (
  select c.id,c.numero_id,c.cliente_id,c.cliente_confirmado,c.ultima_em,c.telefone,
    coalesce(nullif(c.cliente_nome,''),nullif(c.nome_whatsapp,''),nullif(c.nome,'')) as nome,
    public.chat_telefone_br(c.telefone) as chave
  from public.chat_caixa c
  where c.ultima_em is not null and c.telefone ~ '^55[1-9][0-9]{9,10}$'
    and exists(select from public.chat_equipe)
), recentes as (
  select distinct on (chave) * from conversas order by chave,ultima_em desc,id
), compras as (
  select p.cliente_id,max(p.data_pedido) as ultima,
    (array_agg(p.id order by p.data_pedido desc,p.id desc))[1] as pedido,
    bool_or(p.status<>'entregue') as em_andamento
  from public.pedidos p where p.tipo_venda='varejo' and p.status<>'cancelado'
  group by p.cliente_id
), sinais as (
  select c.chave,c.id as conversa_id,c.numero_id,c.telefone,c.nome,c.cliente_id,
    sinal.motivo,sinal.id as referencia,sinal.criada_em as atividade,null::integer as faltam
  from recentes c
  left join compras p on p.cliente_id=c.cliente_id
  left join public.chat_remarketing anterior on anterior.telefone=c.chave
  left join public.chat_mensagens recibo on recibo.id=anterior.mensagem_id
  join lateral (
    select m.id,m.criada_em,
      case when m.proposta_agente is not null or pedido.explicito then 'compra' else 'interesse' end as motivo
    from public.chat_mensagens m
    cross join lateral (values (not m.saida and m.texto ~*
      '\m(quero|vou querer|gostaria de|me v[eê]|separa|separe) (pedir |comprar |reservar )?([1-9][0-9]?|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis) (de|cookies?|caixas?|box|unidades?)\M')) pedido(explicito)
    where m.conversa_id=c.id and not m.importada and m.apagada_em is null
      and m.criada_em>=now()-interval '30 days' and (p.ultima is null or p.ultima<m.criada_em)
      and (anterior.abordado_em is null or recibo.estado='falhou' or m.criada_em>anterior.abordado_em)
      and ((m.saida and m.estado in ('enviada','entregue','lida') and m.pedido_agente_id is null
        and (m.proposta_agente is not null or
          (length(btrim(m.nota_agente->>'interesse'))>=3 and
            m.nota_agente->>'interesse' !~* '^(sem |n[aã]o |nenhum|indefinido)')))
        or pedido.explicito
        or (not m.saida and m.texto ~* '\m(card[aá]pio|quanto custa|pre[çc]os?|sabor(es)?|valor(es)?|dispon[ií]ve(l|is)|quero pedir|vou querer|tem pra hoje|(quero|tem|vendem|fazem) (um |uma |os )?(cookies?|caixas?))\M'))
    order by motivo,m.criada_em desc,m.id limit 1
  ) sinal on true
  where (c.cliente_confirmado or (c.cliente_id is null and not exists (
      select from public.clientes cli where public.chat_telefone_br(cli.telefone)=c.chave)))
    and not coalesce(p.em_andamento,false)
  union all
  select public.chat_telefone_br(f.telefone),c.id,c.numero_id,
    coalesce(c.telefone,'55'||regexp_replace(f.telefone,'^55(?=[0-9]{10,11}$)','')),f.nome,f.cliente_id,
    'fidelidade',p.pedido,p.ultima,(10-f.cookies_no_cartao)::integer
  from public.fidelidade_clientes f
  join compras p on p.cliente_id=f.cliente_id
  left join recentes c on c.chave=public.chat_telefone_br(f.telefone)
  where exists(select from public.chat_equipe) and not p.em_andamento and f.cookies_no_cartao in (8,9)
    and f.cliente_id=public.chat_cliente_do_numero(public.chat_telefone_br(f.telefone))
    and (c.id is null or (c.cliente_confirmado and c.cliente_id=f.cliente_id))
), opcoes as (
  select distinct on (s.chave) s.* from sinais s
  where s.chave is not null and s.atividade<=now()-interval '2 hours'
  order by s.chave,case s.motivo when 'compra' then 1 when 'interesse' then 2 else 3 end
)
select o.* from opcoes o
left join public.chat_remarketing r on r.telefone=o.chave
left join public.chat_mensagens enviada on enviada.id=r.mensagem_id
where not coalesce(r.pausado,false)
  and (r.mensagem_id is null or enviada.estado='falhou'
    or (r.referencia is distinct from o.referencia and r.abordado_em<=now()-interval '7 days' and r.abordado_em<o.atividade))
  and not exists(select from public.chat_numeros n where public.chat_telefone_br(n.telefone)=o.chave)
  and not exists(select from public.chat_destinos_internos d where public.chat_telefone_br(d.telefone)=o.chave)
  and not exists(select from conversas c where c.chave=o.chave and c.ultima_em>now()-interval '2 hours'
    and not exists (select from public.chat_mensagens m where m.conversa_id=c.id and m.criada_em=c.ultima_em
      and m.id=r.mensagem_id and m.estado='falhou'))
  and not exists(
    select from conversas c join public.chat_mensagens m on m.conversa_id=c.id
    where c.chave=o.chave and not m.saida and (
      (m.criada_em>=o.atividade and m.texto ~* '\m(n[aã]o (tenho interesse|quero|vou querer|preciso)|desisti|j[aá] (comprei|pedi)|deixa pra l[aá])\M')
      or m.texto ~* '(^[[:space:]]*(pare|parar|sair|stop|remover|cancelar inscri[çc][aã]o)[[:punct:][:space:]]*$|me (remov|tir|exclu).*(lista|contato)|n[aã]o (quero|desejo|mande|envie|mandem|enviem|me mande|me envie).*(mensage|promo[çc]|oferta|contato|novidade)|pare(m)? de (mandar|enviar))')
  );
revoke all on public.chat_oportunidades from public,anon,authenticated;
grant select on public.chat_oportunidades to authenticated;

-- O clique é individual. Duas telas simultâneas não podem enviar a mesma
-- abordagem. Recibos incertos exigem conferência manual, sem repetição.
create function public.chat_registrar_abordagem(p_chave text,p_referencia uuid,p_motivo text,
  p_conversa uuid,p_numero uuid,p_id uuid,p_cliente uuid,p_faltam integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if not exists(select from public.chat_equipe) then
    raise exception 'Acesso restrito à equipe de atendimento.' using errcode='42501';
  end if;
  if p_id is null or p_chave is null or exists(select from public.chat_mensagens where id=p_id)
    then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_chave,0));
  if not exists (
    select from public.chat_oportunidades o join public.chat_caixa c on c.id=p_conversa
    join public.chat_numeros n on n.id=c.numero_id and n.estado='conectado'
    where o.chave=p_chave and o.referencia=p_referencia and o.motivo=p_motivo
      and o.cliente_id is not distinct from p_cliente and o.faltam is not distinct from p_faltam
      and c.numero_id=p_numero and public.chat_telefone_br(c.telefone)=p_chave
      and c.cliente_id is not distinct from o.cliente_id and (c.cliente_id is null or c.cliente_confirmado)
  ) then return false; end if;
  insert into public.chat_remarketing(telefone,mensagem_id,referencia,conversa_id,motivo,abordado_em)
    values(p_chave,p_id,p_referencia,p_conversa,p_motivo,clock_timestamp())
  on conflict(telefone) do update set mensagem_id=excluded.mensagem_id,referencia=excluded.referencia,
    conversa_id=excluded.conversa_id,motivo=excluded.motivo,abordado_em=excluded.abordado_em
  where not chat_remarketing.pausado;
  return found;
end $$;
revoke all on function public.chat_registrar_abordagem(text,uuid,text,uuid,uuid,uuid,uuid,integer) from public,anon;
grant execute on function public.chat_registrar_abordagem(text,uuid,text,uuid,uuid,uuid,uuid,integer) to authenticated;

-- Permite conferir o recibo no Chat e gerenciar números pausados.
create view public.chat_remarketing_historico with (security_invoker=true) as
select r.telefone as chave,coalesce(c.telefone,r.telefone) as telefone,
  coalesce(nullif(c.cliente_nome,''),cli.nome,nullif(c.nome_whatsapp,''),nullif(c.nome,'')) as nome,
  r.pausado,r.conversa_id,r.abordado_em,r.motivo,m.estado
from public.chat_remarketing r
left join public.chat_caixa c on c.id=r.conversa_id and public.chat_telefone_br(c.telefone)=r.telefone
left join public.clientes cli on cli.id=public.chat_cliente_do_numero(r.telefone)
left join public.chat_mensagens m on m.id=r.mensagem_id and m.conversa_id=r.conversa_id and m.saida
where (r.pausado or r.mensagem_id is not null) and exists(select from public.chat_equipe);
revoke all on public.chat_remarketing_historico from public,anon,authenticated;
grant select on public.chat_remarketing_historico to authenticated;
