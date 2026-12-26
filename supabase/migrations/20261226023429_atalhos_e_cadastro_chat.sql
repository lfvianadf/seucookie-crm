create table public.chat_atalhos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[a-z0-9_-]{1,32}$' and
    codigo not in ('cadastro','cartao','sugerir','atalhos','assumir')),
  titulo text not null check (length(btrim(titulo)) between 1 and 70),
  mensagem text not null check (length(btrim(mensagem)) between 1 and 2000),
  agente boolean not null default false
);
alter table public.chat_atalhos enable row level security;
revoke all on public.chat_atalhos from public,anon,authenticated;
grant select, insert, update, delete on public.chat_atalhos to authenticated;
grant select on public.chat_atalhos to service_role;
create policy chat_atalhos_equipe on public.chat_atalhos for all to authenticated
  using (exists (select 1 from public.chat_equipe))
  with check (exists (select 1 from public.chat_equipe));
insert into public.chat_atalhos(codigo,titulo,mensagem,agente) values
  ('oi','Boas-vindas','Oi, {{nome}}! Tudo bem? Como posso te ajudar hoje?',false),
  ('cardapio','Link do cardápio','Aqui está o nosso cardápio com os sabores disponíveis e os preços https://www.sigaseucookie.com.br/',true),
  ('entrega','Entrega ou retirada','Você prefere receber em casa ou retirar? Para entrega, me diga o bairro e a data desejada.',true),
  ('sabores','Montar uma caixa','Quais sabores você quer na caixa? Pode me dizer a quantidade de cada um.',true),
  ('obrigado','Agradecimento','Obrigada pelo pedido, {{nome}}! Espero que você aproveite cada cookie.',false);

-- O convite nunca fica exposto na API de dados nem na publicação Realtime.
create table public.chat_convites (
  conversa_id uuid primary key references public.chat_conversas(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  telefone text not null,
  desvinculado boolean not null,
  expira_em timestamptz not null default (now() + interval '24 hours')
);
alter table public.chat_convites enable row level security;
revoke all on public.chat_convites from public,anon,authenticated;
grant select,insert,update,delete on public.chat_convites to service_role;
create policy chat_convites_servico on public.chat_convites for all to service_role
  using (true) with check (true);

create function public.chat_criar_convite(p_conversa uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  convite uuid;
begin
  insert into public.chat_convites(conversa_id,telefone,desvinculado)
    select c.id,c.telefone,p.desvinculado from public.chat_caixa c join public.chat_contatos p on p.id=c.contato_id
    where c.id=p_conversa and c.telefone ~ '^55[1-9][0-9]{9,10}$' and (c.cliente_id is null or c.cliente_confirmado)
    on conflict (conversa_id) do update set telefone=excluded.telefone, desvinculado=excluded.desvinculado,
      expira_em=excluded.expira_em,
      token=case when chat_convites.expira_em<=now() or chat_convites.telefone<>excluded.telefone
        or chat_convites.desvinculado<>excluded.desvinculado then excluded.token else chat_convites.token end
    returning token into convite;
  return convite;
end $$;

create function public.chat_cadastrar(p_token uuid,p_nome text,p_telefone text)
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
      and ('55'||p_telefone) in (p.telefone,p.telefone_consultado)
    for update of i,p;
  if not found then return false; end if;
  select id into cliente from public.clientes
    where telefone in (p_telefone,'55'||p_telefone,contato.telefone,substring(contato.telefone from 3),
      contato.telefone_consultado,substring(contato.telefone_consultado from 3))
    order by (id=contato.cliente_id) desc, length(telefone) limit 1;
  if contato.cliente_id is not null and contato.cliente_id is distinct from cliente then return false; end if;
  if cliente is null then
    insert into public.clientes(nome,telefone) values(btrim(p_nome),p_telefone)
      on conflict (telefone) do nothing returning id into cliente;
    if not found then select id into strict cliente from public.clientes where telefone=p_telefone; end if;
  end if;
  update public.chat_contatos set cliente_id=cliente where id=contato.id and cliente_id is null;
  delete from public.chat_convites where token=p_token;
  return true;
end $$;
revoke all on function public.chat_criar_convite(uuid),public.chat_cadastrar(uuid,text,text) from public,anon,authenticated;
grant execute on function public.chat_criar_convite(uuid),public.chat_cadastrar(uuid,text,text) to service_role;
