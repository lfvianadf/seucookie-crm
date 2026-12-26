-- O HTTP só sai após o commit. Uma falha no WhatsApp nunca desfaz a venda.
do $$
begin
  if not exists (select 1 from pg_extension where extname='pg_net') then
    create extension if not exists pg_net with schema extensions;
    -- Somente o gatilho precisa enfileirar solicitações.
    revoke all on schema net from public, anon, authenticated;
  end if;
end $$;
create schema if not exists chat_privado;
revoke all on schema chat_privado from public, anon, authenticated;

create table public.chat_automacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  etapa public.pedido_status not null,
  origem public.pedido_origem,
  numero_id uuid references public.chat_numeros(id),
  mensagem text not null check (length(btrim(mensagem)) between 1 and 1000),
  cartao boolean not null default false,
  ativa boolean not null default false,
  criada_em timestamptz not null default now(),
  check (not ativa or numero_id is not null),
  check (not cartao or etapa <> 'cancelado')
);
create index chat_automacoes_numero_idx on public.chat_automacoes(numero_id);

insert into public.chat_automacoes(nome,etapa,mensagem,cartao)
values ('Cartão após a entrega','entregue','{{fidelidade}}',true);

-- A chave é exclusiva do disparo, não aparece na interface, no MCP ou no Realtime.
-- O histórico deve sobreviver à exclusão de um pedido ou regra.
create table public.chat_disparos (
  id uuid primary key default gen_random_uuid(),
  chave uuid not null default gen_random_uuid(),
  automacao_id uuid not null,
  nome text not null,
  pedido_id uuid not null,
  cliente_id uuid not null,
  numero_id uuid not null,
  telefone text not null,
  mensagem text not null,
  cartao boolean not null,
  etapa public.pedido_status not null,
  estado text not null default 'pendente' check (estado in ('pendente','processando','enviado','falhou','incerto','ignorado')),
  erro text,
  conversa_id uuid,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique(automacao_id,pedido_id,etapa)
);
create index chat_disparos_ordem_idx on public.chat_disparos(criado_em desc);
create index chat_disparos_pedido_idx on public.chat_disparos(pedido_id);

alter table public.chat_automacoes enable row level security;
alter table public.chat_disparos enable row level security;
revoke all on public.chat_automacoes, public.chat_disparos from public, anon, authenticated;
grant select, insert, update, delete on public.chat_automacoes to authenticated;
grant select (id,automacao_id,nome,pedido_id,numero_id,etapa,estado,erro,conversa_id,criado_em,atualizado_em)
  on public.chat_disparos to authenticated;
grant select on public.chat_automacoes to service_role;
grant select, update on public.chat_disparos to service_role;

create policy chat_gerenciar_automacoes on public.chat_automacoes for all to authenticated
  using (exists (select 1 from public.chat_equipe))
  with check (exists (select 1 from public.chat_equipe) and
    (not ativa or exists(select 1 from public.chat_numeros n where n.id=numero_id and n.estado='conectado')));
create policy chat_ler_disparos on public.chat_disparos for select to authenticated
  using (exists (select 1 from public.chat_equipe));

-- O checkout público grava via RPC. O gatilho só pode ser executado pelo Postgres
-- sobre a venda gravada e não dá ao visitante acesso às regras ou à fila.
create function chat_privado.ao_mudar_etapa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  disparo record;
begin
  if new.tipo_venda <> 'varejo' or (tg_op='UPDATE' and old.status is not distinct from new.status)
     or (auth.uid() is not null and not exists (select 1 from public.chat_equipe where usuario_id=auth.uid()))
     or (current_setting('role')='anon' and (tg_op<>'INSERT' or new.origem<>'site' or new.status<>'novo')) then
    return new;
  end if;
  for disparo in
    insert into public.chat_disparos(automacao_id,nome,pedido_id,cliente_id,telefone,numero_id,etapa,mensagem,cartao)
    select a.id,a.nome,new.id,new.cliente_id,c.telefone,a.numero_id,new.status,a.mensagem,a.cartao
    from public.chat_automacoes a join public.clientes c on c.id=new.cliente_id
    where a.ativa and a.etapa=new.status and (a.origem is null or a.origem=new.origem)
    on conflict (automacao_id,pedido_id,etapa) do nothing returning id,chave
  loop
    begin
      perform net.http_post(
        url := 'https://admin.sigaseucookie.com.br/api/automacoes',
        body := jsonb_build_object('id',disparo.id,'chave',disparo.chave),
        timeout_milliseconds := 60000
      );
    exception when others then
      update public.chat_disparos set estado='falhou',erro='Não foi possível chamar o CRM.'
        where id=disparo.id;
    end;
  end loop;
  return new;
end $$;
revoke all on function chat_privado.ao_mudar_etapa() from public, anon, authenticated;
create trigger chat_mudanca_kanban after insert or update of status on public.pedidos
  for each row execute function chat_privado.ao_mudar_etapa();
