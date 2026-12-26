-- Cada tipo só gera sugestões. As preferências são compartilhadas pela equipe.
create table public.chat_remarketing_regras (
  motivo text primary key check (motivo in ('compra','interesse','fidelidade')),
  ativa boolean not null default true,
  horas_inativas integer not null default 2 check (horas_inativas between 1 and 720),
  dias_historico integer check (dias_historico between 1 and 365 and dias_historico*24>horas_inativas),
  dias_recontato integer not null default 7 check (dias_recontato between 1 and 365),
  usar_cliente boolean not null default true,
  usar_agente boolean not null default true,
  termos varchar(60)[] not null default '{}' check (cardinality(termos)<=20 and coalesce(array_ndims(termos),1)=1
    and array_position(termos,null) is null),
  max_faltam integer check (max_faltam between 1 and 9),
  mensagem text check (length(btrim(mensagem)) between 1 and 1000),
  revisao uuid not null default gen_random_uuid(),
  check (case when motivo='fidelidade' then max_faltam is not null and cardinality(termos)=0
    else max_faltam is null and dias_historico is not null and (usar_cliente or usar_agente or cardinality(termos)>0) end),
  check (regexp_replace(mensagem,case when motivo='fidelidade' then
    '\{\{(nome|cardapio|faltam|carimbos|progresso)\}\}' else '\{\{(nome|cardapio)\}\}' end,'','g') !~ '[{}]')
);
alter table public.chat_remarketing_regras enable row level security;
revoke all on public.chat_remarketing_regras from public,anon,authenticated;
grant select,update(ativa,horas_inativas,dias_historico,dias_recontato,usar_cliente,usar_agente,termos,
  max_faltam,mensagem,revisao) on public.chat_remarketing_regras to authenticated;
create policy remarketing_regras_ler on public.chat_remarketing_regras for select to authenticated
  using (exists (select from public.chat_equipe));
create policy remarketing_regras_editar on public.chat_remarketing_regras for update to authenticated
  using (exists (select from public.chat_equipe)) with check (exists (select from public.chat_equipe));
insert into public.chat_remarketing_regras(motivo,dias_historico,max_faltam)
  values ('compra',30,null),('interesse',30,null),('fidelidade',null,2);

-- A seleção e a conferência no momento do clique usam os mesmos critérios.
create or replace view public.chat_oportunidades with (security_invoker=true) as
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
), regras as materialized (
  select * from public.chat_remarketing_regras where ativa
), sinais as (
  select c.chave,c.id as conversa_id,c.numero_id,c.telefone,c.nome,c.cliente_id,
    regra.motivo,sinal.id as referencia,sinal.criada_em as atividade,null::integer as faltam
  from recentes c
  join regras regra on regra.motivo in ('compra','interesse')
  left join compras p on p.cliente_id=c.cliente_id
  left join public.chat_remarketing anterior on anterior.telefone=c.chave
  left join public.chat_mensagens recibo on recibo.id=anterior.mensagem_id
  join lateral (
    select m.id,m.criada_em from public.chat_mensagens m
    cross join lateral (values (m.texto ~*
      '\m(quero|vou querer|gostaria de|me v[eê]|separa|separe) (pedir |comprar |reservar )?([1-9][0-9]?|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis) (de|cookies?|caixas?|box|unidades?)\M')) pedido(explicito)
    where m.conversa_id=c.id and not m.importada and m.apagada_em is null
      and m.criada_em>=now()-make_interval(days=>regra.dias_historico)
      and (p.ultima is null or p.ultima<m.criada_em)
      and (anterior.abordado_em is null or recibo.estado='falhou' or m.criada_em>anterior.abordado_em)
      and case when m.saida then
        regra.usar_agente and m.estado in ('enviada','entregue','lida') and m.pedido_agente_id is null and
          case when regra.motivo='compra' then m.proposta_agente is not null
            else m.proposta_agente is null and (length(btrim(m.nota_agente->>'interesse'))>=3 and
            m.nota_agente->>'interesse' !~* '^(sem |n[aã]o |nenhum|indefinido)') end
      else
        (regra.usar_cliente and case when regra.motivo='compra' then pedido.explicito
          else not pedido.explicito and m.texto ~* '\m(card[aá]pio|quanto custa|pre[çc]os?|sabor(es)?|valor(es)?|dispon[ií]ve(l|is)|quero pedir|vou querer|tem pra hoje|(quero|tem|vendem|fazem) (um |uma |os )?(cookies?|caixas?))\M' end)
        -- Termos da loja são sempre texto literal, inclusive sinais como +, % e parênteses.
        or exists (select from unnest(regra.termos) t where length(btrim(t))>=2
          and strpos(lower(m.texto),lower(btrim(t)))>0)
      end
    order by m.criada_em desc,m.id limit 1
  ) sinal on true
  where (c.cliente_confirmado or (c.cliente_id is null and not exists (
      select from public.clientes cli where public.chat_telefone_br(cli.telefone)=c.chave)))
    and not coalesce(p.em_andamento,false)
  union all
  select public.chat_telefone_br(f.telefone),c.id,c.numero_id,
    coalesce(c.telefone,'55'||regexp_replace(f.telefone,'^55(?=[0-9]{10,11}$)','')),f.nome,f.cliente_id,
    'fidelidade',p.pedido,p.ultima,(10-f.cookies_no_cartao)::integer
  from public.fidelidade_clientes f
  join regras regra on regra.motivo='fidelidade'
  join compras p on p.cliente_id=f.cliente_id
  left join recentes c on c.chave=public.chat_telefone_br(f.telefone)
  where exists(select from public.chat_equipe) and not p.em_andamento
    and f.cookies_no_cartao between 10-regra.max_faltam and 9
    and (regra.dias_historico is null or p.ultima>=now()-make_interval(days=>regra.dias_historico))
    and f.cliente_id=public.chat_cliente_do_numero(public.chat_telefone_br(f.telefone))
    and (c.id is null or (c.cliente_confirmado and c.cliente_id=f.cliente_id))
)
select distinct on (o.chave) o.*,regra.revisao
from sinais o join regras regra on regra.motivo=o.motivo
left join public.chat_remarketing r on r.telefone=o.chave
left join public.chat_mensagens enviada on enviada.id=r.mensagem_id
where o.chave is not null and not coalesce(r.pausado,false)
  and o.atividade<=now()-make_interval(hours=>regra.horas_inativas)
  and (r.mensagem_id is null or enviada.estado='falhou'
    or (r.referencia is distinct from o.referencia and r.abordado_em<=now()-make_interval(days=>regra.dias_recontato)
      and r.abordado_em<o.atividade))
  and not exists(select from public.chat_numeros n where public.chat_telefone_br(n.telefone)=o.chave)
  and not exists(select from public.chat_destinos_internos d where public.chat_telefone_br(d.telefone)=o.chave)
  and not exists(select from conversas c where c.chave=o.chave and c.ultima_em>now()-make_interval(hours=>regra.horas_inativas)
    and not exists (select from public.chat_mensagens m where m.conversa_id=c.id and m.criada_em=c.ultima_em
      and m.id=r.mensagem_id and m.estado='falhou'))
  and not exists(
    select from conversas c join public.chat_mensagens m on m.conversa_id=c.id
    where c.chave=o.chave and not m.saida and (
      (m.criada_em>=o.atividade and m.texto ~* '\m(n[aã]o (tenho interesse|quero|vou querer|preciso)|desisti|j[aá] (comprei|pedi)|deixa pra l[aá])\M')
      or m.texto ~* '(^[[:space:]]*(pare|parar|sair|stop|remover|cancelar inscri[çc][aã]o)[[:punct:][:space:]]*$|me (remov|tir|exclu).*(lista|contato)|n[aã]o (quero|desejo|mande|envie|mandem|enviem|me mande|me envie).*(mensage|promo[çc]|oferta|contato|novidade)|pare(m)? de (mandar|enviar))')
  )
order by o.chave,case o.motivo when 'compra' then 1 when 'interesse' then 2 else 3 end;
