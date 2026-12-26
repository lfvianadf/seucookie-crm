-- Um primeiro atendimento por conversa. A fila continua visível se o agente parar.
alter table public.chat_agente
  add column automatico boolean not null default true,
  add column repasse text not null default 'Vou passar a conversa para a nossa equipe continuar o atendimento por aqui.'
    check (length(btrim(repasse)) between 1 and 300);
grant update (automatico, repasse) on public.chat_agente to authenticated;

alter table public.chat_conversas
  add column atendimento text not null default 'novo' check (atendimento in ('novo','aguardando','equipe')),
  add column agente_entrada uuid,
  add column agente_inicio timestamptz,
  add column aviso_repasse text;
grant update (atendimento) on public.chat_conversas to authenticated;

-- Nem a ativação do agente, nem uma importação devem interromper um atendimento em curso.
update public.chat_conversas set atendimento='equipe' where not arquivada and ultima_em is not null;
alter table public.chat_mensagens
  add column resposta_agente_a uuid unique references public.chat_mensagens(id),
  add column via_kanban boolean not null default false,
  add constraint chat_origem_envio check (
    (resposta_agente_a is null and not via_kanban) or
    (saida and not importada and (resposta_agente_a is null or not via_kanban))
  );

create function chat_privado.controlar_atendimento() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.arquivada then new.atendimento := 'novo'; end if;
  if new.atendimento <> 'aguardando' then
    new.agente_entrada := null;
    new.agente_inicio := null;
    new.aviso_repasse := null;
  end if;
  return new;
end $$;
revoke all on function chat_privado.controlar_atendimento() from public, anon, authenticated;
create trigger chat_controlar_atendimento before update of atendimento, arquivada on public.chat_conversas
  for each row execute function chat_privado.controlar_atendimento();

create or replace function public.chat_atualizar_previa() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  c public.chat_conversas%rowtype;
  resumo text := case when new.resposta_agente_a is not null then 'Agente: '
    when new.via_kanban then 'Kanban: ' when new.saida then 'Você: ' else '' end ||
    left(coalesce(nullif(new.texto,''),new.arquivo_nome,initcap(new.tipo)),160);
begin
  select * into strict c from public.chat_conversas where id=new.conversa_id for no key update;
  if new.resposta_agente_a is not null then
    -- A reserva e a verificação ficam na mesma transação, antes do POST ao WhatsApp.
    if c.agente_entrada is distinct from new.resposta_agente_a or c.atendimento <> 'aguardando'
       or c.arquivada or c.agente_inicio is null or c.agente_inicio < clock_timestamp() - interval '2 minutes'
       or not exists (select 1 from public.chat_agente where ativo and automatico)
       or not exists (select 1 from public.chat_numeros where id=c.numero_id and estado='conectado') then
      raise exception 'O agente não está mais responsável pela resposta';
    end if;
    c.agente_entrada := null;
    c.agente_inicio := null;
  elsif not new.importada and not new.via_kanban then
    if new.saida then
      c.atendimento := 'equipe';
    elsif c.atendimento='novo' or (c.agente_entrada is not null and new.criada_em >= c.ultima_em) then
      c.atendimento := 'aguardando';
      c.agente_entrada := null;
      if (c.ultima_em is null or new.criada_em >= c.ultima_em)
        and new.criada_em >= clock_timestamp() - interval '1 minute'
        and (c.agente_inicio is null or c.agente_inicio > clock_timestamp() - interval '2 minutes')
        and exists (select 1 from public.chat_agente where ativo and automatico) then
        c.agente_entrada := new.id;
        c.agente_inicio := coalesce(c.agente_inicio, least(new.criada_em,clock_timestamp()));
      end if;
    end if;
  end if;
  update public.chat_conversas set
    previa = case when ultima_em is null or ultima_em <= new.criada_em then resumo else previa end,
    ultima_em = greatest(ultima_em,new.criada_em),
    nao_lidas = nao_lidas + case when new.saida or new.importada then 0 else 1 end,
    arquivada = arquivada and new.importada,
    atendimento = c.atendimento, agente_entrada = c.agente_entrada, agente_inicio = c.agente_inicio
  where id=new.conversa_id;
  return new;
end $$;

create or replace view public.chat_caixa with (security_invoker=true) as
select c.id, c.numero_id, c.contato_id, c.arquivada, c.nao_lidas, c.previa, c.ultima_em,
  coalesce(c.ultima_em,c.criada_em) as atividade, p.telefone, p.nome, p.nome_whatsapp,
  p.apelidos, p.cliente_id, cli.nome as cliente_nome, cli.telefone as cliente_telefone,
  coalesce((case when length(cli.telefone)<=11 then '55'||cli.telefone else cli.telefone end)
    in (p.telefone,p.telefone_consultado),false) as cliente_confirmado,
  concat_ws(' ',p.telefone,p.nome,p.nome_whatsapp,cli.nome,cli.telefone,array_to_string(p.apelidos,' ')) as busca,
  case when c.agente_entrada is not null and c.agente_inicio >= now() - interval '2 minutes'
    then 'agente' else c.atendimento end as atendimento,
  case when c.agente_entrada is not null and c.agente_inicio < now() - interval '2 minutes'
    then 'O agente não concluiu a resposta. Confira a conversa.' else c.aviso_repasse end as aviso_repasse
from public.chat_conversas c join public.chat_contatos p on p.id=c.contato_id
left join public.clientes cli on cli.id=p.cliente_id;
