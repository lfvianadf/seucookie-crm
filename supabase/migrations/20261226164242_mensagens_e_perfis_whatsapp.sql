-- Apenas o servidor altera as mensagens. O ID continua reservado após a exclusão,
-- inclusive quando o provedor reenvia o histórico ou um recibo atrasado.
alter table public.chat_mensagens add column editada_em timestamptz, add column apagada_em timestamptz;
alter table public.chat_contatos add column perfil_whatsapp_em timestamptz, add column foto_whatsapp text
  check (length(foto_whatsapp)<=2048 and foto_whatsapp ~* '^https://([a-z0-9-]+\.)+(whatsapp\.net|fbcdn\.net)/[^[:space:]\\]+$');

create or replace view public.chat_caixa with (security_invoker=true) as
select c.id, c.numero_id, c.contato_id, c.arquivada, c.nao_lidas, c.previa, c.ultima_em,
  coalesce(c.ultima_em,c.criada_em) as atividade, p.telefone, p.nome, p.nome_whatsapp,
  p.apelidos, p.cliente_id, cli.nome as cliente_nome, cli.telefone as cliente_telefone,
  coalesce(cli.id=public.chat_cliente_do_numero(p.telefone),false) as cliente_confirmado,
  concat_ws(' ',p.telefone,public.chat_telefone_br(p.telefone),p.nome,p.nome_whatsapp,cli.nome,cli.telefone,array_to_string(p.apelidos,' ')) as busca,
  case when c.agente_entrada is not null and c.agente_inicio >= now() - interval '2 minutes'
    then 'agente' when c.agente_desde is not null and c.agente_entrada is null then 'agente'
    else c.atendimento end as atendimento,
  case when c.agente_entrada is not null and c.agente_inicio < now() - interval '2 minutes'
    then 'O agente não concluiu a resposta. Confira a conversa.' else c.aviso_repasse end as aviso_repasse,
  coalesce(c.agente_entrada is not null and c.agente_inicio >= now() - interval '2 minutes',false) as agente_respondendo,
  p.foto_whatsapp,p.perfil_whatsapp_em
from public.chat_conversas c join public.chat_contatos p on p.id=c.contato_id
left join public.clientes cli on cli.id=p.cliente_id;

create or replace view public.chat_diretorio with (security_invoker=true) as
select c.id as cliente_id,c.nome as cliente_nome,c.telefone as cliente_telefone,
  p.id as contato_id,p.nome,p.nome_whatsapp,p.cliente_id as vinculo,
  coalesce(p.apelidos,'{}'::text[]) as apelidos,
  case when length(c.telefone)<=11 then '55'||c.telefone else c.telefone end as telefone,
  concat_ws(' ',c.nome,c.telefone,p.telefone,public.chat_telefone_br(c.telefone),p.nome,p.nome_whatsapp,array_to_string(p.apelidos,' ')) as busca,
  p.foto_whatsapp
from public.clientes c left join lateral (
  select t.* from public.chat_contatos t where
    t.telefone ~ '^55[1-9][0-9]{9,10}$'
    and public.chat_telefone_br(t.telefone)=public.chat_telefone_br(c.telefone)
    and (t.cliente_id is null or t.cliente_id=c.id or public.chat_cliente_do_numero(t.telefone)=c.id)
  order by (t.cliente_id=c.id) desc nulls last, t.telefone_consultado nulls first,t.id limit 1
) p on true
where exists (select 1 from public.chat_equipe);

create or replace function public.chat_receber(p_numero_id uuid, p_mensagens jsonb, p_historico boolean default false)
returns setof public.chat_mensagens language plpgsql security invoker set search_path = '' as $$
declare
  m record;
  conversa uuid;
begin
  for m in select * from jsonb_to_recordset(p_mensagens) as x(
    telefone text, nome text, foto text, externo_id text, saida boolean, estado text, texto text,
    tipo text, arquivo_nome text, mime text, criada_em timestamptz
  ) order by telefone, criada_em
  loop
    if m.externo_id is null or exists (
      select 1 from public.chat_mensagens where numero_id=p_numero_id and externo_id=m.externo_id
    ) then continue; end if;
    conversa := public.chat_abrir(p_numero_id,m.telefone,m.nome);
    if m.foto is not null and not p_historico then
      update public.chat_contatos p set foto_whatsapp=m.foto,perfil_whatsapp_em=now()
        where p.telefone=m.telefone and p.foto_whatsapp is distinct from m.foto;
    end if;
    return query
      insert into public.chat_mensagens(numero_id,conversa_id,externo_id,saida,estado,texto,
        tipo,arquivo_nome,mime,criada_em,importada)
      values(p_numero_id,conversa,m.externo_id,m.saida,m.estado,m.texto,
        m.tipo,m.arquivo_nome,m.mime,m.criada_em,p_historico)
      on conflict (numero_id,externo_id) do nothing returning *;
  end loop;
end $$;

create or replace function public.chat_passar_agente(p_numero uuid,p_conversa uuid,p_mensagem uuid,p_atendimento text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  c public.chat_conversas%rowtype;
  ultima public.chat_mensagens%rowtype;
  entrada uuid;
begin
  select * into c from public.chat_conversas where id=p_conversa and numero_id=p_numero
    and not arquivada for no key update;
  if not found or c.atendimento is distinct from p_atendimento
      or (c.agente_desde is not null and c.agente_entrada is null)
      or c.agente_inicio >= clock_timestamp() - interval '2 minutes'
      or not exists (select 1 from public.chat_agente where ativo)
      or not exists (select 1 from public.chat_numeros where id=p_numero and estado='conectado') then
    raise exception 'Atendimento indisponível';
  end if;
  select * into ultima from public.chat_mensagens where conversa_id=c.id
    order by criada_em desc,id desc limit 1;
  if ultima.id is distinct from p_mensagem or ultima.estado in ('enviando','incerta','falhou') then
    raise exception 'Confira a última mensagem';
  end if;
  if ultima.apagada_em is null and not ultima.saida and not ultima.importada and ultima.estado='recebida' then
    entrada := ultima.id;
  end if;
  update public.chat_conversas set atendimento='aguardando',aviso_repasse=null,
    agente_entrada=entrada, agente_inicio=case when entrada is not null then clock_timestamp() end,
    agente_desde=case when entrada is not null then ultima.criada_em else date_trunc('second',clock_timestamp()) end
    where id=c.id;
  return entrada;
end $$;

-- A atualização ocupa a mesma posição na conversa. Não reabre a caixa, conta
-- uma nova mensagem, altera o pedido ou permite confirmar uma proposta antiga.
create function public.chat_revisar_mensagem(p_numero uuid, p_externo text, p_saida boolean,
  p_telefone text, p_conversa uuid, p_apagar boolean, p_texto text, p_instante timestamptz)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  c public.chat_conversas%rowtype;
  m public.chat_mensagens%rowtype;
  momento timestamptz := least(p_instante,clock_timestamp());
  anexo text;
begin
  select cv.* into c from public.chat_conversas cv
    join public.chat_contatos p on p.id=cv.contato_id
    join public.chat_mensagens x on x.conversa_id=cv.id and x.numero_id=cv.numero_id
    where x.numero_id=p_numero and x.externo_id=p_externo and x.saida=p_saida
      and (case when p_conversa is not null then cv.id=p_conversa
           else p.telefone=p_telefone or (p_telefone like '55%' and p.telefone like '55%' and
             public.chat_telefone_br(p.telefone)=public.chat_telefone_br(p_telefone)) end)
    for no key update of cv;
  if not found then return null; end if;
  select * into strict m from public.chat_mensagens
    where conversa_id=c.id and numero_id=p_numero and externo_id=p_externo for update;
  if m.apagada_em is null and (p_apagar or
      (p_apagar=false and m.pedido_agente_id is null and nullif(btrim(p_texto),'') is not null
       and m.texto<>p_texto and (m.editada_em is null or m.editada_em<=momento))) then
    if p_apagar and m.arquivo=c.id::text||'/'||m.id::text then anexo:=m.arquivo; end if;
    update public.chat_mensagens set
      editada_em=case when p_apagar then null else momento end,
      apagada_em=case when p_apagar then momento end,
      texto=case when p_apagar then 'Mensagem apagada' else p_texto end,
      arquivo=case when not p_apagar then arquivo end,
      arquivo_nome=case when not p_apagar then arquivo_nome end,
      mime=case when not p_apagar then mime end,
      proposta_agente=null, nota_agente=case when pedido_agente_id is not null then nota_agente end
      where id=m.id returning * into m;
    if c.ultima_em=m.criada_em and m.id=(select id from public.chat_mensagens
        where conversa_id=c.id order by criada_em desc,id desc limit 1) then
      update public.chat_conversas set
        previa=(case when m.resposta_agente_a is not null then 'Agente: '
          when m.via_kanban then 'Kanban: ' when m.saida then 'Você: ' else '' end)||left(m.texto,160),
        agente_entrada=case when not (p_apagar and agente_entrada=m.id) then agente_entrada end,
        agente_inicio=case when not (p_apagar and agente_entrada=m.id) then agente_inicio end
      where id=c.id;
    end if;
  end if;
  return jsonb_build_object('id',m.id,'editada_em',m.editada_em,'apagada_em',m.apagada_em,
    'texto',m.texto,'anexo',anexo);
end $$;
revoke all on function public.chat_revisar_mensagem(uuid,text,boolean,text,uuid,boolean,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.chat_revisar_mensagem(uuid,text,boolean,text,uuid,boolean,text,timestamptz)
  to service_role;
