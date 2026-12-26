-- Só o administrador original pode cadastrar ou substituir credenciais.
-- Os próximos atendentes recebem apenas acesso às conversas por padrão.
alter table public.chat_equipe add column gerencia_integracoes boolean not null default false;
update public.chat_equipe set gerencia_integracoes=true where usuario_id=(
  select e.usuario_id from public.chat_equipe e join auth.users u on u.id=e.usuario_id
    where u.email_confirmed_at is not null and not u.is_anonymous and u.deleted_at is null
    order by u.created_at,u.id limit 1
);
revoke insert,update,delete on public.chat_equipe from anon,authenticated;

-- A tela só precisa do nome e do estado de cada linha.
alter table public.chat_numeros add column credencial_removida boolean not null default false;
revoke select on public.chat_numeros from authenticated;
grant select (id,nome,estado,telefone,credencial_removida) on public.chat_numeros to authenticated;
grant update (ativa) on public.chat_automacoes to service_role;

-- Conferir a presença da chave não precisa descriptografá-la.
create function public.chat_openai_configurada() returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from vault.secrets where name='seucookie-chat-openai')
$$;
revoke all on function public.chat_openai_configurada() from public,anon,authenticated;
grant execute on function public.chat_openai_configurada() to service_role;

create or replace function public.chat_segredo(p_chave text, p_valor text default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  chave text := 'seucookie-chat-' || p_chave;
  segredo_id uuid;
begin
  if p_chave is null or (p_chave <> 'openai' and (p_chave !~ '^[a-f0-9-]{36}$' or
     not exists (select 1 from public.chat_numeros where id::text=p_chave))) then
    raise exception 'Chave inválida';
  end if;
  if p_valor is null then
    return (select decrypted_secret from vault.decrypted_secrets where name=chave);
  elsif p_valor='' then
    delete from vault.secrets where name=chave;
    if p_chave<>'openai' then
      update public.chat_numeros set estado='desconectado', aviso_url=null, credencial_removida=true where id=p_chave::uuid;
      update public.chat_automacoes set ativa=false where numero_id=p_chave::uuid and ativa;
    end if;
    return null;
  end if;
  select id into segredo_id from vault.secrets where name=chave;
  if segredo_id is null then
    perform vault.create_secret(p_valor, chave);
  else
    perform vault.update_secret(segredo_id, p_valor);
  end if;
  if p_chave<>'openai' then
    update public.chat_numeros set credencial_removida=false where id=p_chave::uuid and credencial_removida;
  end if;
  return null;
end $$;
revoke all on function public.chat_segredo(text,text) from public,anon,authenticated;
grant execute on function public.chat_segredo(text,text) to service_role;
