-- Caixa única do Seu Cookie. Uma conversa por número da loja e contato.
-- Só a conta já confirmada do CRM ganha acesso. Novos membros entram por convite.
create table public.chat_equipe (
  usuario_id uuid primary key references auth.users(id) on delete cascade
);
insert into public.chat_equipe (usuario_id)
select id from auth.users
where email_confirmed_at is not null and not is_anonymous and deleted_at is null
order by created_at limit 1;

create table public.chat_numeros (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  servidor text not null,
  instancia text not null,
  telefone text unique check (telefone ~ '^[1-9][0-9]{7,14}$'),
  estado text not null default 'desconectado'
    check (estado in ('desconectado','conectando','conectado')),
  unique (servidor, instancia)
);

create table public.chat_contatos (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique check (telefone ~ '^[1-9][0-9]{7,14}$'),
  telefone_consultado text check (telefone_consultado ~ '^55[1-9][0-9]{9,10}$'),
  nome_whatsapp text,
  nome text check (length(btrim(nome)) between 1 and 100),
  apelidos text[] not null default '{}' check (cardinality(apelidos) <= 12 and octet_length(apelidos::text) <= 2400),
  cliente_id uuid references public.clientes(id) on delete set null
);
create index chat_contatos_cliente_idx on public.chat_contatos(cliente_id);
create index chat_contatos_consulta_idx on public.chat_contatos(telefone_consultado) where telefone_consultado is not null;

create table public.chat_conversas (
  id uuid primary key default gen_random_uuid(),
  numero_id uuid not null references public.chat_numeros(id),
  contato_id uuid not null references public.chat_contatos(id),
  arquivada boolean not null default false,
  nao_lidas int not null default 0 check (nao_lidas >= 0),
  previa text not null default '',
  ultima_em timestamptz,
  criada_em timestamptz not null default now(),
  unique (numero_id, contato_id),
  unique (numero_id, id)
);
create index chat_conversas_contato_idx on public.chat_conversas(contato_id);
create index chat_conversas_ordem_idx on public.chat_conversas(arquivada, coalesce(ultima_em, criada_em) desc);

create table public.chat_mensagens (
  id uuid primary key default gen_random_uuid(),
  numero_id uuid not null,
  conversa_id uuid not null,
  externo_id text,
  saida boolean not null,
  importada boolean not null default false,
  estado text not null check (estado in ('recebida','enviando','enviada','entregue','lida','falhou','incerta')),
  texto text not null default '' check (length(texto) <= 16000),
  tipo text not null default 'texto' check (tipo in ('texto','imagem','documento','video','audio')),
  arquivo text,
  arquivo_nome text,
  mime text,
  criada_em timestamptz not null default clock_timestamp(),
  foreign key (numero_id, conversa_id) references public.chat_conversas(numero_id, id),
  unique (numero_id, externo_id),
  check (tipo <> 'texto' or length(btrim(texto)) > 0)
);
create index chat_mensagens_ordem_idx on public.chat_mensagens(conversa_id, criada_em desc, id desc);
create index chat_mensagens_numero_idx on public.chat_mensagens(numero_id, conversa_id);

create table public.chat_agente (
  id boolean primary key default true check (id),
  nome text not null default 'Assistente Seu Cookie' check (length(btrim(nome)) between 1 and 60),
  modelo text not null default 'gpt-5.4-mini' check (modelo ~ '^[a-zA-Z0-9._-]{1,80}$'),
  ativo boolean not null default true,
  atendimento text not null check (length(btrim(atendimento)) between 1 and 4000),
  enviar_enter boolean not null default true,
  marcar_lida boolean not null default true,
  previa_links boolean not null default true,
  assinatura text not null default '' check (length(assinatura) <= 100)
);
insert into public.chat_agente (atendimento) values (
  'Você atende pelo Seu Cookie, em português do Brasil. Escreva como numa conversa de WhatsApp, com simpatia e frases curtas. Pergunte uma coisa de cada vez. Se faltar informação, diga que a equipe vai conferir. Nunca prometa descontos, horários ou frete sem confirmação.'
);
create table public.chat_bases (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(btrim(titulo)) between 1 and 100),
  fonte text not null default 'texto' check (fonte in ('texto','cardapio','pedidos')),
  conteudo text not null check (length(btrim(conteudo)) between 1 and 8000),
  ativa boolean not null default true
);
insert into public.chat_bases(titulo,fonte,conteudo) values
  ('Cardápio e montagem das caixas','cardapio',
  'Use os itens disponíveis na loja. Ofereça opções avulsas ou em caixa. O preço da caixa é a base mais o acréscimo de cada sabor escolhido. Confira a quantidade e os sabores permitidos. Itens sazonais dependem de confirmação. Os cookies de 50 g da linha de Natal são exclusivos da caixa.'),
  ('Pedidos, entrega e retirada','pedidos',
  'Para um pedido novo, confirme sabores, quantidades, retirada ou entrega e data desejada. Para acompanhar um pedido do site, use o código de oito caracteres depois de #. Informe somente o status registrado. Não confirme pagamento, reserva ou alteração sem a equipe verificar.'),
  ('Fidelidade e cuidados no atendimento','texto',
  'A cada 10 cookies no cartão, o cliente ganha um cookie de cortesia. A equipe confere o saldo e registra o resgate. Em caso de alergia, peça que a equipe confira os ingredientes e o risco de contaminação cruzada antes de recomendar um produto.');

alter table public.chat_equipe enable row level security;
revoke all on public.chat_equipe from public, anon, authenticated;
grant select on public.chat_equipe to authenticated, service_role;
create policy chat_minha_permissao on public.chat_equipe for select to authenticated
  using (usuario_id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array['chat_numeros','chat_contatos','chat_conversas','chat_mensagens','chat_agente','chat_bases']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update on public.%I to service_role', t);
    execute format('create policy chat_ler on public.%I for select to authenticated
      using (exists (select 1 from public.chat_equipe))', t);
    if t in ('chat_contatos','chat_conversas','chat_agente','chat_numeros','chat_bases') then
      execute format('create policy chat_editar on public.%I for update to authenticated
        using (exists (select 1 from public.chat_equipe))
        with check (exists (select 1 from public.chat_equipe))', t);
    end if;
    if t not in ('chat_agente','chat_bases') and exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

grant update (nome, apelidos, cliente_id) on public.chat_contatos to authenticated;
grant insert (telefone, nome, apelidos, cliente_id) on public.chat_contatos to authenticated;
create policy chat_contato_do_crm on public.chat_contatos for insert to authenticated
  with check (exists (select 1 from public.chat_equipe) and exists (
    select 1 from public.clientes c where c.id=cliente_id
      and chat_contatos.telefone=case when length(c.telefone)<=11 then '55'||c.telefone else c.telefone end
  ));
grant update (arquivada, nao_lidas) on public.chat_conversas to authenticated;
grant update (nome) on public.chat_numeros to authenticated;
grant update (nome, modelo, ativo, atendimento, enviar_enter, marcar_lida, previa_links, assinatura)
  on public.chat_agente to authenticated;
grant insert, update, delete on public.chat_bases to authenticated;
create policy chat_nova_base on public.chat_bases for insert to authenticated
  with check (exists (select 1 from public.chat_equipe));
create policy chat_excluir_base on public.chat_bases for delete to authenticated
  using (exists (select 1 from public.chat_equipe));

create view public.chat_caixa with (security_invoker=true) as
select c.id, c.numero_id, c.contato_id, c.arquivada, c.nao_lidas, c.previa, c.ultima_em,
  coalesce(c.ultima_em,c.criada_em) as atividade, p.telefone, p.nome, p.nome_whatsapp,
  p.apelidos, p.cliente_id, cli.nome as cliente_nome, cli.telefone as cliente_telefone,
  coalesce((case when length(cli.telefone)<=11 then '55'||cli.telefone else cli.telefone end)
    in (p.telefone,p.telefone_consultado),false) as cliente_confirmado,
  concat_ws(' ',p.telefone,p.nome,p.nome_whatsapp,cli.nome,cli.telefone,array_to_string(p.apelidos,' ')) as busca
from public.chat_conversas c join public.chat_contatos p on p.id=c.contato_id
left join public.clientes cli on cli.id=p.cliente_id;
revoke all on public.chat_caixa from public, anon, authenticated;
grant select on public.chat_caixa to authenticated, service_role;

create view public.chat_diretorio with (security_invoker=true) as
select c.id as cliente_id,c.nome as cliente_nome,c.telefone as cliente_telefone,
  p.id as contato_id,p.nome,p.nome_whatsapp,p.cliente_id as vinculo,
  coalesce(p.apelidos,'{}'::text[]) as apelidos,
  case when length(c.telefone)<=11 then '55'||c.telefone else c.telefone end as telefone,
  concat_ws(' ',c.nome,c.telefone,p.nome,p.nome_whatsapp,array_to_string(p.apelidos,' ')) as busca
from public.clientes c left join lateral (
  select t.* from public.chat_contatos t where
    (case when length(c.telefone)<=11 then '55'||c.telefone else c.telefone end)
      in (t.telefone,t.telefone_consultado)
  order by (t.cliente_id=c.id) desc nulls last, t.telefone_consultado nulls first,t.id limit 1
) p on true
where exists (select 1 from public.chat_equipe);
revoke all on public.chat_diretorio from public, anon, authenticated;
grant select on public.chat_diretorio to authenticated;

-- Só o backend acessa estas rotinas. Os tokens não fazem parte da publicação Realtime.
create function public.chat_segredo(p_chave text, p_valor text default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  chave text := 'seucookie-chat-' || p_chave;
  segredo_id uuid;
begin
  if p_chave is null or (p_chave <> 'openai' and p_chave !~ '^[a-f0-9-]{36}$') then
    raise exception 'Chave inválida';
  end if;
  if p_valor is null then
    return (select decrypted_secret from vault.decrypted_secrets where name=chave);
  end if;
  select id into segredo_id from vault.secrets where name=chave;
  if segredo_id is null then
    perform vault.create_secret(p_valor, chave);
  else
    perform vault.update_secret(segredo_id, p_valor);
  end if;
  return null;
end $$;

create function public.chat_abrir(p_numero_id uuid, p_telefone text, p_nome_whatsapp text default null, p_consulta text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  contato uuid;
  conversa uuid;
  cliente uuid;
begin
  -- O serviço confirma o destino antes de informar um telefone alternativo na abertura.
  -- Mensagens recebidas sozinhas só fazem vínculo por igualdade exata.
  if p_telefone ~ '^55[1-9][0-9]{9,10}$' then
    select id into cliente from public.clientes
      where telefone in (substring(p_telefone from 3),p_telefone,substring(p_consulta from 3),p_consulta)
      order by (telefone in (substring(p_telefone from 3),p_telefone)) desc, length(telefone) limit 1;
  end if;
  if p_consulta <> p_telefone then
    -- Preserve apelidos cadastrados na ficha antes da primeira conversa.
    update public.chat_contatos t set telefone=p_telefone,telefone_consultado=p_consulta
      where t.telefone=p_consulta and t.cliente_id=cliente and
        not exists (select 1 from public.chat_conversas c where c.contato_id=t.id) and
        not exists (select 1 from public.chat_contatos d where d.telefone=p_telefone);
  end if;
  insert into public.chat_contatos(telefone,nome_whatsapp,cliente_id,telefone_consultado)
  values (p_telefone,nullif(left(btrim(p_nome_whatsapp),100),''),cliente,nullif(p_consulta,p_telefone))
  on conflict (telefone) do update set
    nome_whatsapp=coalesce(excluded.nome_whatsapp,chat_contatos.nome_whatsapp),
    telefone_consultado=coalesce(excluded.telefone_consultado,chat_contatos.telefone_consultado)
    where (excluded.nome_whatsapp is not null and chat_contatos.nome_whatsapp is distinct from excluded.nome_whatsapp)
       or (excluded.telefone_consultado is not null and chat_contatos.telefone_consultado is distinct from excluded.telefone_consultado)
  returning id into contato;
  if contato is null then
    select id into contato from public.chat_contatos where telefone=p_telefone;
  end if;

  insert into public.chat_conversas(numero_id,contato_id) values (p_numero_id,contato)
  on conflict (numero_id,contato_id) do nothing returning id into conversa;
  if conversa is null then
    select id into conversa from public.chat_conversas where numero_id=p_numero_id and contato_id=contato;
  end if;
  return conversa;
end $$;

create function public.chat_atualizar_previa() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  resumo text := case when new.saida then 'Você: ' else '' end ||
    left(coalesce(nullif(new.texto,''),new.arquivo_nome,initcap(new.tipo)),160);
begin
  update public.chat_conversas set
    previa = case when ultima_em is null or ultima_em <= new.criada_em then resumo else previa end,
    ultima_em = greatest(ultima_em,new.criada_em),
    nao_lidas = nao_lidas + case when new.saida or new.importada then 0 else 1 end,
    arquivada = arquivada and new.importada
  where id=new.conversa_id;
  return new;
end $$;
create trigger chat_nova_mensagem after insert on public.chat_mensagens
for each row execute function public.chat_atualizar_previa();

-- O webhook e a sincronização podem entregar o mesmo evento, inclusive ao mesmo tempo.
create function public.chat_receber(p_numero_id uuid, p_mensagens jsonb, p_historico boolean default false)
returns setof public.chat_mensagens language plpgsql security invoker set search_path = '' as $$
declare
  m record;
  conversa uuid;
begin
  for m in select * from jsonb_to_recordset(p_mensagens) as x(
    telefone text, nome text, externo_id text, saida boolean, estado text, texto text,
    tipo text, arquivo_nome text, mime text, criada_em timestamptz
  ) order by telefone, criada_em
  loop
    if m.externo_id is null or exists (
      select 1 from public.chat_mensagens where numero_id=p_numero_id and externo_id=m.externo_id
    ) then continue; end if;
    conversa := public.chat_abrir(p_numero_id,m.telefone,case when not m.saida then m.nome end);
    return query
      insert into public.chat_mensagens(numero_id,conversa_id,externo_id,saida,estado,texto,
        tipo,arquivo_nome,mime,criada_em,importada)
      values(p_numero_id,conversa,m.externo_id,m.saida,m.estado,m.texto,
        m.tipo,m.arquivo_nome,m.mime,m.criada_em,p_historico)
      on conflict (numero_id,externo_id) do nothing returning *;
  end loop;
end $$;

revoke all on function public.chat_segredo(text,text), public.chat_abrir(uuid,text,text,text),
  public.chat_receber(uuid,jsonb,boolean), public.chat_atualizar_previa() from public, anon, authenticated;
grant execute on function public.chat_segredo(text,text), public.chat_abrir(uuid,text,text,text),
  public.chat_receber(uuid,jsonb,boolean), public.chat_atualizar_previa() to service_role;

insert into storage.buckets(id,name,public,file_size_limit)
values ('chat-anexos','chat-anexos',false,10485760);
create policy chat_anexos_equipe on storage.objects for select to authenticated
using (bucket_id='chat-anexos' and exists (select 1 from public.chat_equipe));
