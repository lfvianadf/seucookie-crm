-- O CRM usa DDD + número. A UAZAPI pode entregar o mesmo celular com DDI 55 e sem o nono dígito.
-- A chave serve para comparação. O número que recebe o WhatsApp continua sendo o informado pela UAZAPI.
create function public.chat_telefone_br(valor text) returns text
language sql immutable strict parallel safe security invoker set search_path = '' as $$
  select case when n ~ '^[1-9][0-9]{9,10}$' and (ltrim(valor) not like '+%' or ltrim(valor) like '+55%') then
    '55' || regexp_replace(n, '^([1-9][0-9])([6-9][0-9]{7})$', '\19\2') end
  from (select regexp_replace(regexp_replace(valor, '[ ().+-]', '', 'g'), '^55(?=[0-9]{10,11}$)', '') n) numero
$$;

create index chat_cliente_telefone_br_idx on public.clientes(public.chat_telefone_br(telefone));
create index chat_contato_telefone_br_idx on public.chat_contatos(public.chat_telefone_br(telefone));

-- Sem DDI brasileiro no WhatsApp ou com mais de uma ficha compatível, a equipe decide.
create function public.chat_cliente_do_numero(whatsapp text) returns uuid
language sql stable strict security invoker set search_path = '' as $$
  select (array_agg(c.id))[1] from public.clientes c
  where whatsapp ~ '^55[1-9][0-9]{9,10}$'
    and exists (select 1 from public.chat_equipe)
    and public.chat_telefone_br(c.telefone) = public.chat_telefone_br(whatsapp)
  having count(*) = 1
$$;
revoke all on function public.chat_telefone_br(text),public.chat_cliente_do_numero(text) from public,anon;
grant execute on function public.chat_telefone_br(text),public.chat_cliente_do_numero(text) to authenticated,service_role;

create or replace function chat_privado.atualizar_vinculo() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.cliente_id is distinct from old.cliente_id then
    new.desvinculado := new.cliente_id is null;
  elsif new.cliente_id is null and not new.desvinculado
      and new.telefone_consultado is distinct from old.telefone_consultado then
    new.cliente_id := public.chat_cliente_do_numero(new.telefone);
  end if;
  return new;
end $$;

create or replace function chat_privado.vincular_cliente_novo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  telefone_crm text := public.chat_telefone_br(new.telefone);
begin
  if telefone_crm is null or
      (auth.uid() is not null and not exists (select 1 from public.chat_equipe where usuario_id=auth.uid())) then
    return new;
  end if;
  update public.chat_contatos set cliente_id=new.id
    where cliente_id is null and not desvinculado
      and public.chat_telefone_br(telefone)=telefone_crm and public.chat_cliente_do_numero(telefone)=new.id;
  return new;
end $$;

create or replace function public.chat_abrir(p_numero_id uuid, p_telefone text, p_nome_whatsapp text default null, p_consulta text default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  contato uuid;
  conversa uuid;
  cliente uuid;
begin
  cliente := public.chat_cliente_do_numero(p_telefone);
  if p_telefone ~ '^55[1-9][0-9]{9,10}$' then
    -- Se o formato mudar, preserve a conversa, o apelido e eventuais desvínculos manuais.
    update public.chat_contatos t set telefone=p_telefone, telefone_consultado=nullif(p_consulta,p_telefone)
      where t.telefone ~ '^55[1-9][0-9]{9,10}$' and t.telefone <> p_telefone
        and public.chat_telefone_br(t.telefone)=public.chat_telefone_br(p_telefone)
        and not exists (select 1 from public.chat_contatos d where d.telefone=p_telefone);
  end if;
  insert into public.chat_contatos(telefone,nome_whatsapp,cliente_id,telefone_consultado)
  values (p_telefone,nullif(left(btrim(p_nome_whatsapp),100),''),cliente,nullif(p_consulta,p_telefone))
  on conflict (telefone) do update set
    cliente_id=case when chat_contatos.desvinculado then chat_contatos.cliente_id
      else coalesce(chat_contatos.cliente_id,excluded.cliente_id) end,
    nome_whatsapp=coalesce(excluded.nome_whatsapp,chat_contatos.nome_whatsapp),
    telefone_consultado=coalesce(excluded.telefone_consultado,chat_contatos.telefone_consultado)
    where (excluded.cliente_id is not null and chat_contatos.cliente_id is null and not chat_contatos.desvinculado)
       or (excluded.nome_whatsapp is not null and chat_contatos.nome_whatsapp is distinct from excluded.nome_whatsapp)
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

create or replace view public.chat_caixa with (security_invoker=true) as
select c.id, c.numero_id, c.contato_id, c.arquivada, c.nao_lidas, c.previa, c.ultima_em,
  coalesce(c.ultima_em,c.criada_em) as atividade, p.telefone, p.nome, p.nome_whatsapp,
  p.apelidos, p.cliente_id, cli.nome as cliente_nome, cli.telefone as cliente_telefone,
  coalesce(cli.id=public.chat_cliente_do_numero(p.telefone),false) as cliente_confirmado,
  concat_ws(' ',p.telefone,public.chat_telefone_br(p.telefone),p.nome,p.nome_whatsapp,cli.nome,cli.telefone,array_to_string(p.apelidos,' ')) as busca,
  case when c.agente_entrada is not null and c.agente_inicio >= now() - interval '2 minutes'
    then 'agente' else c.atendimento end as atendimento,
  case when c.agente_entrada is not null and c.agente_inicio < now() - interval '2 minutes'
    then 'O agente não concluiu a resposta. Confira a conversa.' else c.aviso_repasse end as aviso_repasse
from public.chat_conversas c join public.chat_contatos p on p.id=c.contato_id
left join public.clientes cli on cli.id=p.cliente_id;

create or replace view public.chat_diretorio with (security_invoker=true) as
select c.id as cliente_id,c.nome as cliente_nome,c.telefone as cliente_telefone,
  p.id as contato_id,p.nome,p.nome_whatsapp,p.cliente_id as vinculo,
  coalesce(p.apelidos,'{}'::text[]) as apelidos,
  case when length(c.telefone)<=11 then '55'||c.telefone else c.telefone end as telefone,
  concat_ws(' ',c.nome,c.telefone,p.telefone,public.chat_telefone_br(c.telefone),p.nome,p.nome_whatsapp,array_to_string(p.apelidos,' ')) as busca
from public.clientes c left join lateral (
  select t.* from public.chat_contatos t where
    t.telefone ~ '^55[1-9][0-9]{9,10}$'
    and public.chat_telefone_br(t.telefone)=public.chat_telefone_br(c.telefone)
    and (t.cliente_id is null or t.cliente_id=c.id or public.chat_cliente_do_numero(t.telefone)=c.id)
  order by (t.cliente_id=c.id) desc nulls last, t.telefone_consultado nulls first,t.id limit 1
) p on true
where exists (select 1 from public.chat_equipe);

create or replace function public.chat_cadastrar(p_token uuid,p_nome text,p_telefone text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  contato public.chat_contatos%rowtype;
  cliente uuid;
begin
  if coalesce(length(btrim(p_nome)),0) not between 2 and 100 or p_nome ~ '[[:cntrl:]]'
    or coalesce(p_telefone,'') !~ '^[1-9][0-9]{9,10}$' then return false; end if;
  select p.* into contato from public.chat_convites i
    join public.chat_conversas c on c.id=i.conversa_id
    join public.chat_contatos p on p.id=c.contato_id
    where i.token=p_token and i.expira_em>now() and i.telefone=p.telefone and i.desvinculado=p.desvinculado
      and p.telefone ~ '^55[1-9][0-9]{9,10}$'
      and public.chat_telefone_br('55'||p_telefone)=public.chat_telefone_br(p.telefone)
    for update of i,p;
  if not found then return false; end if;
  cliente := public.chat_cliente_do_numero(contato.telefone);
  if contato.cliente_id is not null and contato.cliente_id is distinct from cliente then return false; end if;
  if cliente is null then
    if exists (select 1 from public.clientes where public.chat_telefone_br(telefone)=public.chat_telefone_br(contato.telefone))
      then return false; end if;
    insert into public.clientes(nome,telefone) values(btrim(p_nome),p_telefone)
      on conflict (telefone) do nothing returning id into cliente;
    if not found then select id into strict cliente from public.clientes where telefone=p_telefone; end if;
  end if;
  update public.chat_contatos set cliente_id=cliente where id=contato.id and cliente_id is null;
  delete from public.chat_convites where token=p_token;
  return true;
end $$;

-- Corrige apenas contatos sem vínculo automático. Não modifica cadastros, pedidos nem históricos.
with encontrados as (
  select id, public.chat_cliente_do_numero(telefone) as cliente from public.chat_contatos
  where cliente_id is null and not desvinculado
)
update public.chat_contatos p set cliente_id=e.cliente
from encontrados e where p.id=e.id and e.cliente is not null and p.cliente_id is null and not p.desvinculado;
