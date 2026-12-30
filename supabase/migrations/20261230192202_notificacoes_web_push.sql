-- O navegador só conversa com a função web-push. As assinaturas nunca vão para a Data API.
create schema push_privado;
revoke all on schema push_privado from public, anon, authenticated;
grant usage on schema push_privado to service_role;

create table push_privado.dispositivos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.chat_equipe(usuario_id) on delete cascade,
  sessao_id uuid not null,
  endpoint text not null unique check (octet_length(endpoint) between 1 and 2048),
  chaves jsonb not null,
  ativado_em timestamptz not null default now()
);
create index push_dispositivos_usuario on push_privado.dispositivos(usuario_id);

create table push_privado.eventos (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('pedido', 'mensagem')),
  registro uuid not null,
  criado_em timestamptz not null default now()
);
alter table push_privado.dispositivos enable row level security;
alter table push_privado.eventos enable row level security;
grant select, insert, update, delete on push_privado.dispositivos to service_role;
grant select, delete on push_privado.eventos to service_role;

-- A sessão pode ser revogada em outro aparelho mesmo com um JWT ainda válido.
create function push_privado.sessao_ativa(usuario uuid, sessao uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from auth.sessions s join auth.users u on u.id = s.user_id
    join public.chat_equipe e on e.usuario_id = u.id
    where s.id = sessao and u.id = usuario and (s.not_after is null or s.not_after > now())
      and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until <= now())
  )
$$;
revoke all on function push_privado.sessao_ativa from public, anon, authenticated;
grant execute on function push_privado.sessao_ativa to service_role;

create function public.push_dispositivo(p_usuario uuid, p_sessao uuid, p_acao text,
  p_inscricao jsonb, p_config jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  destino text := p_inscricao->>'endpoint';
  config jsonb;
  dispositivo uuid;
begin
  if not push_privado.sessao_ativa(p_usuario, p_sessao) then return null; end if;
  if p_config is not null then
    -- Duas primeiras instalações simultâneas precisam receber a mesma chave VAPID.
    perform pg_advisory_xact_lock(hashtext('seucookie-push'));
    if not exists (select from vault.secrets where name = 'seucookie-push') then
      perform vault.create_secret(p_config::text, 'seucookie-push');
    end if;
  end if;
  select decrypted_secret::jsonb into config from vault.decrypted_secrets where name = 'seucookie-push';
  if config is null then return '{"inicializar":true}'::jsonb; end if;

  if p_acao = 'ativar' then
    insert into push_privado.dispositivos(usuario_id, sessao_id, endpoint, chaves)
    values (p_usuario, p_sessao, destino, p_inscricao->'keys')
    on conflict (endpoint) do update set id = excluded.id, usuario_id = excluded.usuario_id,
      sessao_id = excluded.sessao_id, chaves = excluded.chaves, ativado_em = now();
  elsif p_acao = 'desativar' then
    delete from push_privado.dispositivos where usuario_id = p_usuario and sessao_id = p_sessao
      and endpoint = destino;
  end if;
  select id into dispositivo from push_privado.dispositivos
    where usuario_id = p_usuario and sessao_id = p_sessao and endpoint = destino and chaves = p_inscricao->'keys';
  return jsonb_build_object('id', dispositivo, 'publicKey', config->>'publicKey',
    'privateKey', case when p_acao = 'testar' and dispositivo is not null then config->>'privateKey' end);
end $$;

create function public.push_expirar(p_id uuid) returns void
language sql security invoker set search_path = '' as $$
  delete from push_privado.dispositivos where id = p_id
$$;

-- Assim como nas automações, o pg_net só recebe um UUID aleatório de uso único.
-- A requisição só sai após o commit, mesmo no checkout que ainda vai gravar os itens.
create function push_privado.enfileirar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  evento uuid;
  destino text;
begin
  if not exists (select from push_privado.dispositivos) then return new; end if;
  select decrypted_secret::jsonb->>'url' into destino from vault.decrypted_secrets where name = 'seucookie-push';
  if destino is null then return new; end if;
  delete from push_privado.eventos where criado_em < now() - interval '15 minutes';
  insert into push_privado.eventos(tipo, registro) values (tg_argv[0], new.id) returning id into evento;
  perform net.http_post(url := destino, body := jsonb_build_object('evento', evento), timeout_milliseconds := 30000);
  return new;
exception when others then
  -- Uma falha de notificação não pode impedir a venda ou a entrada da mensagem.
  raise warning 'Falha ao agendar Web Push (%)', sqlstate;
  return new;
end $$;
revoke all on function push_privado.enfileirar from public, anon, authenticated;

create trigger push_pedido after insert on public.pedidos for each row
  when (new.tipo_venda = 'varejo' and new.status = 'novo')
  execute function push_privado.enfileirar('pedido');
create trigger push_mensagem after insert on public.chat_mensagens for each row
  when (not new.saida and not new.importada and new.estado = 'recebida' and new.apagada_em is null)
  execute function push_privado.enfileirar('mensagem');

create function public.push_consumir(p_evento uuid) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  evento push_privado.eventos%rowtype;
  dados jsonb;
  alvos jsonb;
begin
  delete from push_privado.eventos where id = p_evento returning * into evento;
  if not found or evento.criado_em < now() - interval '15 minutes' then return null; end if;

  delete from push_privado.dispositivos where not push_privado.sessao_ativa(usuario_id, sessao_id);
  select jsonb_agg(jsonb_build_object('id', id, 'endpoint', endpoint, 'keys', chaves))
    into alvos from push_privado.dispositivos where ativado_em <= evento.criado_em;
  if alvos is null then return null; end if;
  if evento.tipo = 'pedido' then
    select jsonb_build_object('id', p.id, 'origem', p.origem, 'nome', c.nome,
      'mes', to_char(p.data_pedido at time zone 'America/Fortaleza', 'YYYY-MM'))
    into dados from public.pedidos p left join public.clientes c on c.id = p.cliente_id
    where p.id = evento.registro and p.tipo_venda = 'varejo' and p.status <> 'cancelado';
  else
    select jsonb_build_object('id', m.conversa_id, 'nome', c.nome, 'cliente', cli.nome, 'whatsapp', c.nome_whatsapp)
    into dados from public.chat_mensagens m join public.chat_conversas v on v.id = m.conversa_id
    join public.chat_contatos c on c.id = v.contato_id left join public.clientes cli on cli.id = c.cliente_id
    where m.id = evento.registro and m.apagada_em is null and not m.saida and not m.importada
      and not exists (select from public.chat_destinos_internos d
        where public.chat_telefone_br(d.telefone) = public.chat_telefone_br(c.telefone));
  end if;
  if dados is null then return null; end if;
  return jsonb_build_object('tipo', evento.tipo, 'dados', dados, 'alvos', alvos,
    'config', (select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'seucookie-push'));
end $$;
revoke all on function public.push_dispositivo, public.push_expirar, public.push_consumir from public, anon, authenticated;
grant execute on function public.push_dispositivo, public.push_expirar, public.push_consumir to service_role;
