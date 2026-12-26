-- O modo padrão continua com uma única resposta. Só conversas entregues ao agente
-- ou iniciadas no modo contínuo ganham uma data de início do atendimento virtual.
alter table public.chat_agente add column continuo boolean not null default false,
  add column notas_internas boolean not null default true;
grant update (continuo, notas_internas) on public.chat_agente to authenticated;
alter table public.chat_conversas add column agente_desde timestamptz;
-- A nota é um campo privado da equipe. A política de chat_mensagens só dá leitura
-- a membros e só o servidor escreve. Ela nunca compõe texto, prévia ou anexo.
alter table public.chat_mensagens add column nota_agente jsonb check (
  nota_agente is null or (jsonb_typeof(nota_agente) = 'object'
    and nota_agente - array['interesse','pedido','valor','pendencia']::text[] = '{}'::jsonb
    and length(nota_agente::text) <= 1500)
);
alter table public.chat_mensagens add column decisao_agente text check (
  decisao_agente is null or (resposta_agente_a is not null and
    decisao_agente in ('continuar','humano','pedido','conferir','anexo'))
);
alter table public.chat_atalhos add constraint chat_atalho_agente_reservado check (codigo <> 'agente');

create or replace function chat_privado.controlar_atendimento() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.arquivada then new.atendimento := 'novo'; end if;
  if new.atendimento <> 'aguardando' then
    new.agente_entrada := null;
    new.agente_inicio := null;
    new.agente_desde := null;
    new.aviso_repasse := null;
  end if;
  return new;
end $$;

-- Só a função autenticada do servidor inicia o atendimento virtual. O clique vale para
-- a mensagem exibida e não pode reativar uma conversa arquivada ou já assumida pelo agente.
create function public.chat_passar_agente(p_numero uuid,p_conversa uuid,p_mensagem uuid,p_atendimento text)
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
  if not ultima.saida and not ultima.importada and ultima.estado='recebida' then
    entrada := ultima.id;
  end if;
  update public.chat_conversas set atendimento='aguardando',aviso_repasse=null,
    agente_entrada=entrada, agente_inicio=case when entrada is not null then clock_timestamp() end,
    agente_desde=case when entrada is not null then ultima.criada_em else date_trunc('second',clock_timestamp()) end
    where id=c.id;
  return entrada;
end $$;
revoke all on function public.chat_passar_agente(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.chat_passar_agente(uuid,uuid,uuid,text) to service_role;

create or replace function public.chat_atualizar_previa() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  c public.chat_conversas%rowtype;
  config public.chat_agente%rowtype;
  resumo text := case when new.resposta_agente_a is not null then 'Agente: '
    when new.via_kanban then 'Kanban: ' when new.saida then 'Você: ' else '' end ||
    left(coalesce(nullif(new.texto,''),new.arquivo_nome,initcap(new.tipo)),160);
begin
  select * into strict c from public.chat_conversas where id=new.conversa_id for no key update;
  -- Alguns eventos do WhatsApp só informam o segundo. Desempate pela chegada,
  -- para que a resposta imediata do cliente não fique antes da mensagem da loja.
  if not new.importada and not new.saida and
    (new.criada_em=c.ultima_em or new.criada_em=date_trunc('second',c.ultima_em)) then
    new.criada_em := c.ultima_em + interval '1 microsecond';
    update public.chat_mensagens set criada_em=new.criada_em where id=new.id;
  end if;
  if new.resposta_agente_a is not null then
    -- A reserva, a última mensagem e o responsável são verificados antes do POST ao WhatsApp.
    if c.agente_entrada is distinct from new.resposta_agente_a or c.atendimento <> 'aguardando'
       or c.arquivada or c.agente_inicio is null or c.agente_inicio < clock_timestamp() - interval '2 minutes'
       or not exists (select 1 from public.chat_agente where ativo and (automatico or c.agente_desde is not null))
       or not exists (select 1 from public.chat_numeros where id=c.numero_id and estado='conectado') then
      raise exception 'O agente não está mais responsável pela resposta';
    end if;
    c.agente_entrada := null;
    c.agente_inicio := null;
    if new.decisao_agente is distinct from 'continuar' then c.agente_desde := null; end if;
  elsif not new.importada and not new.via_kanban then
    if new.saida then
      c.atendimento := 'equipe';
    elsif c.atendimento='novo' or ((c.agente_entrada is not null or c.agente_desde is not null) and new.criada_em >= c.ultima_em) then
      select * into config from public.chat_agente where ativo;
      c.atendimento := 'aguardando';
      c.agente_entrada := null;
      if (c.ultima_em is null or new.criada_em >= c.ultima_em)
        and new.criada_em >= clock_timestamp() - interval '1 minute'
        and (c.agente_inicio is null or c.agente_inicio > clock_timestamp() - interval '2 minutes')
        and config.ativo and (config.automatico or c.agente_desde is not null) then
        c.agente_entrada := new.id;
        c.agente_inicio := coalesce(c.agente_inicio, least(new.criada_em,clock_timestamp()));
        if config.automatico and config.continuo then
          c.agente_desde := coalesce(c.agente_desde,c.agente_inicio);
        end if;
      else
        c.agente_inicio := null;
        c.agente_desde := null;
      end if;
    end if;
  end if;
  update public.chat_conversas set
    previa = case when ultima_em is null or ultima_em <= new.criada_em then resumo else previa end,
    ultima_em = greatest(ultima_em,new.criada_em),
    nao_lidas = nao_lidas + case when new.saida or new.importada then 0 else 1 end,
    arquivada = arquivada and new.importada, atendimento = c.atendimento,
    agente_entrada = c.agente_entrada, agente_inicio = c.agente_inicio, agente_desde = c.agente_desde
  where id=new.conversa_id;
  return new;
end $$;

-- A pausa global leva as conversas que estavam com o agente de volta à fila.
-- O papel da equipe não tem permissão para alterar as colunas internas de reserva.
create function chat_privado.pausar_atendimentos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  linha uuid;
begin
  if tg_table_name='chat_numeros' then linha := new.id; end if;
  update public.chat_conversas set agente_desde=null,agente_entrada=null,agente_inicio=null,
    aviso_repasse=case when linha is null then 'O agente foi pausado. A equipe pode continuar o atendimento.'
      else 'O WhatsApp desconectou. Confira as últimas mensagens antes de continuar.' end
  where atendimento='aguardando' and (agente_desde is not null or agente_entrada is not null)
    and (linha is null or numero_id=linha);
  return new;
end $$;
revoke all on function chat_privado.pausar_atendimentos() from public,anon,authenticated;
create trigger chat_pausa_geral after update of ativo,automatico,continuo on public.chat_agente for each row
  when ((old.ativo and not new.ativo) or (old.automatico and not new.automatico) or (old.continuo and not new.continuo))
  execute function chat_privado.pausar_atendimentos();
create trigger chat_pausa_numero after update of estado on public.chat_numeros for each row
  when (old.estado='conectado' and new.estado<>'conectado')
  execute function chat_privado.pausar_atendimentos();

-- Nunca deixe um bot esperando por outra mensagem se a resposta anterior não chegou.
create function chat_privado.falha_envio_agente() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.chat_conversas set agente_desde=null,agente_entrada=null,agente_inicio=null,
    aviso_repasse='Confira a entrega no WhatsApp antes de responder.'
  where id=new.conversa_id and atendimento='aguardando'
    and (ultima_em=new.criada_em or agente_desde <= new.criada_em);
  return new;
end $$;
revoke all on function chat_privado.falha_envio_agente() from public,anon,authenticated;
create trigger chat_falha_envio_agente after update of estado on public.chat_mensagens for each row
  when (new.resposta_agente_a is not null and new.estado in ('falhou','incerta'))
  execute function chat_privado.falha_envio_agente();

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
  coalesce(c.agente_entrada is not null and c.agente_inicio >= now() - interval '2 minutes',false) as agente_respondendo
from public.chat_conversas c join public.chat_contatos p on p.id=c.contato_id
left join public.clientes cli on cli.id=p.cliente_id;
