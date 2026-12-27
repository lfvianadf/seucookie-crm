-- O site só envia eventos. As leituras agregadas exigem a mesma equipe do Cardápio.
create schema metricas;
revoke all on schema metricas from public, anon, authenticated;
grant usage on schema metricas to anon, authenticated;

create table metricas.visitas (
  id uuid primary key,
  visitante uuid not null,
  inicio timestamptz not null default now(),
  ultima timestamptz not null default now(),
  origem text not null,
  meio text not null,
  campanha text not null,
  conteudo text not null,
  eventos int not null default 0
);
create index visitas_inicio on metricas.visitas(inicio);

create table metricas.eventos (
  id uuid primary key,
  visita uuid not null references metricas.visitas(id) on delete cascade,
  tipo text not null,
  alvo text,
  produto text,
  pedido uuid unique references public.pedidos(id) on delete cascade,
  check ((tipo = 'pedido') = (pedido is not null))
);
create index eventos_visita on metricas.eventos(visita);
alter table metricas.visitas enable row level security;
alter table metricas.eventos enable row level security;
revoke all on all tables in schema metricas from public, anon, authenticated;

-- Nunca persistir URLs, identificadores de anúncios, texto livre, nome ou telefone.
create function metricas.etiqueta(valor text, padrao text) returns text
language sql immutable set search_path = '' as $$
  select case when valor ~ '^[a-z0-9][a-z0-9_.-]{0,63}$' and length(regexp_replace(valor,'[^0-9]','','g'))<10
    then valor else padrao end;
$$;
revoke all on function metricas.etiqueta(text,text) from public, anon, authenticated;

create function metricas.visita(dados jsonb, qtd int) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid := (dados->>'id')::uuid;
  v_visitante uuid := (dados->>'visitante')::uuid;
  resultado uuid;
begin
  if v_id is null or v_visitante is null or substr(v_id::text,15,1)<>'4'
     or substr(v_visitante::text,15,1)<>'4' or octet_length(dados::text)>650 then return null; end if;

  insert into metricas.visitas as v (id,visitante,origem,meio,campanha,conteudo,eventos)
  values (v_id,v_visitante,metricas.etiqueta(dados->>'origem','direto'),
    metricas.etiqueta(dados->>'meio','direto'),metricas.etiqueta(dados->>'campanha',''),
    metricas.etiqueta(dados->>'conteudo',''),qtd)
  on conflict (id) do update set ultima=greatest(v.ultima,now()), eventos=v.eventos+qtd
    where v.visitante=v_visitante and v.ultima >= now() - interval '31 minutes'
      and (qtd=0 or v.eventos+qtd<=500)
  returning id into resultado;

  -- A remoção em lotes afeta só a medição, nunca o pedido original.
  delete from metricas.visitas where id in (
    select id from metricas.visitas where inicio < now() - interval '13 months' order by inicio limit 50
  );
  return resultado;
end;
$$;
revoke all on function metricas.visita(jsonb,int) from public, anon, authenticated;

create function metricas.registrar(p_visita jsonb, p_eventos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_visita uuid;
  qtd int;
begin
  if auth.uid() is not null or current_setting('role') <> 'anon' then raise insufficient_privilege; end if;
  if jsonb_typeof(p_eventos) is distinct from 'array' or octet_length(p_eventos::text)>8192 then return; end if;
  qtd := jsonb_array_length(p_eventos);
  if qtd not between 1 and 20 or exists (
    select from jsonb_to_recordset(p_eventos) e(id uuid, tipo text, alvo text, produto text)
    where e.id is null or substr(e.id::text,15,1)<>'4' or e.tipo is null
      or e.tipo not in ('pagina','clique','rolagem','adicao','checkout')
      or (e.tipo='pagina' and coalesce(e.alvo,'') not in ('loja','conheca'))
      or (e.tipo='clique' and coalesce(e.alvo,'') not in
        ('cardapio','combos','encomendas','inicio','conheca','foto','adicionar','diminuir',
         'sabor_caixa','adicionar_caixa','abrir_carrinho','carrinho','whatsapp','orcamento',
         'instagram','galeria','voltar','outro'))
      or (e.tipo not in ('clique','pagina') and e.alvo is not null)
      or (e.tipo='adicao' and e.produto is null)
      or (e.produto is not null and (e.tipo<>'adicao' or e.produto !~ '^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|natal-[a-zA-Z-]{1,30}[0-9]?)$'))
  ) then return; end if;

  v_visita := metricas.visita(p_visita,qtd);
  if v_visita is null then return; end if;
  insert into metricas.eventos (id,visita,tipo,alvo,produto)
    select e.id,v_visita,e.tipo,e.alvo,e.produto
    from jsonb_to_recordset(p_eventos) e(id uuid, tipo text, alvo text, produto text)
    on conflict do nothing;
end;
$$;
create function public.registrar_eventos_site(p_visita jsonb, p_eventos jsonb) returns void
language sql security invoker set search_path='' as $$
  select metricas.registrar(p_visita,p_eventos);
$$;
revoke all on function metricas.registrar(jsonb,jsonb), public.registrar_eventos_site(jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function metricas.registrar(jsonb,jsonb), public.registrar_eventos_site(jsonb,jsonb) to anon;

-- Só o UUID devolvido pelo checkout validado gera uma conversão. O cliente não informa o pedido.
create function metricas.finalizar(p_chave uuid,p_nome text,p_telefone text,p_itens jsonb,p_visita jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_pedido uuid; v_visita uuid;
begin
  if auth.uid() is not null or current_setting('role')<>'anon' then raise insufficient_privilege; end if;
  v_pedido := checkout.criar_pedido_site(p_chave,p_nome,p_telefone,p_itens);
  begin
    -- Não atribuir de novo um pedido anterior, mesmo se o reenvio vier de outra campanha.
    if not exists (select from public.pedidos where id=v_pedido and origem='site' and created_at=now())
      or exists (select from metricas.eventos where pedido=v_pedido) then return v_pedido; end if;
    v_visita := metricas.visita(p_visita,0);
    if v_visita is not null then
      insert into metricas.eventos(id,visita,tipo,pedido)
        values(gen_random_uuid(),v_visita,'pedido',v_pedido)
        on conflict (pedido) do nothing;
    end if;
  exception when others then
    -- A falha na medição não pode desfazer uma venda válida.
    raise warning 'Falha na atribuição de um pedido da loja (%)', sqlstate;
  end;
  return v_pedido;
end;
$$;
create function public.criar_pedido_site_medido(p_chave uuid,p_nome text,p_telefone text,p_itens jsonb,p_visita jsonb)
returns uuid language sql security invoker set search_path='' as $$
  select metricas.finalizar(p_chave,p_nome,p_telefone,p_itens,p_visita);
$$;
revoke all on function metricas.finalizar(uuid,text,text,jsonb,jsonb), public.criar_pedido_site_medido(uuid,text,text,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function metricas.finalizar(uuid,text,text,jsonb,jsonb), public.criar_pedido_site_medido(uuid,text,text,jsonb,jsonb) to anon;


-- O período seleciona visitas pelo início no fuso da loja. Só saem contagens e totais.
create function metricas.resumo(p_inicio date, p_fim date, p_campanha text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  de timestamptz := p_inicio::timestamp at time zone 'America/Fortaleza';
  ate timestamptz := (p_fim + 1)::timestamp at time zone 'America/Fortaleza';
begin
  if auth.uid() is null or not exists (select from public.chat_equipe where usuario_id=auth.uid()) then
    raise insufficient_privilege;
  end if;
  if p_inicio is null or p_fim is null or p_fim-p_inicio not between 0 and 365 then
    raise exception 'Selecione de 1 a 366 dias.' using errcode='22023';
  end if;
  return (
    with periodo as materialized (
      select * from metricas.visitas v where inicio>=de and inicio<ate
        and exists (select from metricas.eventos e where e.visita=v.id)
    ), base as (
      select * from periodo where p_campanha is null or campanha=p_campanha
    ), detalhe as (
      select v.id,v.visitante,e.tipo,e.alvo,e.produto,p.status,p.valor_total
      from base v join metricas.eventos e on e.visita=v.id
      left join public.pedidos p on p.id=e.pedido
    ), sessoes as (
      select id,visitante,
        bool_or(tipo<>'pagina') interagiu, bool_or(tipo='adicao') adicionou,
        bool_or(tipo in ('checkout','pedido')) iniciou,
        count(*) filter (where tipo='pagina') paginas,
        count(*) filter (where tipo='clique') cliques,
        count(*) filter (where status<>'cancelado') pedidos,
        count(*) filter (where status='cancelado') cancelados,
        coalesce(sum(valor_total) filter (where status<>'cancelado'),0) valor
      from detalhe group by id,visitante
    ), pessoas as (
      select s.visitante, bool_or(interagiu) interagiu, bool_or(adicionou) adicionou, bool_or(iniciou) iniciou,
        sum(pedidos) pedidos, sum(cancelados) cancelados, max(v.ultima) ultima
      from sessoes s join base v on v.id=s.id group by s.visitante
    ), canais as (
      select v.origem, v.meio, v.campanha, v.conteudo,
        count(distinct s.visitante) visitantes, count(*) visitas, sum(s.cliques) cliques,
        count(distinct s.visitante) filter (where s.interagiu) interacoes,
        count(distinct s.visitante) filter (where s.adicionou) carrinhos,
        count(distinct s.visitante) filter (where s.pedidos>0) compradores,
        sum(s.pedidos) pedidos, sum(s.cancelados) cancelados, sum(s.valor) valor
      from sessoes s join base v on s.id=v.id group by v.origem,v.meio,v.campanha,v.conteudo
    ), acoes as (
      select alvo, count(*) cliques, count(distinct visitante) visitantes
      from detalhe where tipo='clique' group by alvo
    ), produtos as (
      select p.nome, count(*) adicoes, count(distinct d.visitante) visitantes
      from detalhe d join public.produtos p on d.produto=coalesce(p.codigo_natal,p.id::text)
      where d.tipo='adicao' group by p.nome
    ), dias as (
      select (v.inicio at time zone 'America/Fortaleza')::date dia, count(distinct s.visitante) visitantes,
        sum(s.cliques) cliques, count(distinct s.visitante) filter (where s.adicionou) carrinhos,
        sum(s.pedidos) pedidos, sum(s.valor) valor
      from sessoes s join base v on s.id=v.id group by 1
    )
    select jsonb_build_object(
      'visitantes',count(*),
      'interacoes',count(*) filter (where interagiu),
      'carrinhos',count(*) filter (where adicionou),
      'ativos',count(*) filter (where adicionou and pedidos+cancelados=0 and ultima>now()-interval '30 minutes'),
      'abandonos',count(*) filter (where adicionou and pedidos+cancelados=0 and ultima<=now()-interval '30 minutes'),
      'checkout',count(*) filter (where iniciou),
      'compradores',count(*) filter (where pedidos>0),
      'pedidos',coalesce(sum(pedidos),0), 'cancelados',coalesce(sum(cancelados),0),
      'visitas',(select count(*) from sessoes),
      'paginas',(select coalesce(sum(paginas),0) from sessoes),
      'cliques',(select coalesce(sum(cliques),0) from sessoes),
      'valor',(select coalesce(sum(valor),0) from sessoes),
      'campanhas',coalesce((select jsonb_agg(distinct campanha order by campanha) from periodo where campanha<>''),'[]'),
      'canais',coalesce((select jsonb_agg(c order by c.visitantes desc, c.campanha, c.origem, c.meio, c.conteudo) from canais c),'[]'),
      'acoes',coalesce((select jsonb_agg(a order by a.cliques desc,a.alvo) from acoes a),'[]'),
      'produtos',coalesce((select jsonb_agg(p order by p.visitantes desc,p.nome) from produtos p),'[]'),
      'dias',coalesce((select jsonb_agg(d order by d.dia desc) from dias d),'[]'),
      'loja',(select jsonb_build_object(
        'pedidos',count(*) filter (where status<>'cancelado'),
        'entregues',count(*) filter (where status='entregue'),
        'cancelados',count(*) filter (where status='cancelado'),
        'valor',coalesce(sum(valor_total) filter (where status<>'cancelado'),0)
      ) from public.pedidos where origem='site' and created_at>=de and created_at<ate)
    ) from pessoas
  );
end;
$$;
create function public.metricas_site(p_inicio date,p_fim date,p_campanha text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
  select metricas.resumo(p_inicio,p_fim,p_campanha);
$$;
revoke all on function metricas.resumo(date,date,text), public.metricas_site(date,date,text)
  from public, anon, authenticated;
grant execute on function metricas.resumo(date,date,text), public.metricas_site(date,date,text) to authenticated;
