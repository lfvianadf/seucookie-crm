-- Destinatários internos pertencem à loja. Só quem gerencia integrações
-- autoriza ou remove um número. As regras usam o ID e nunca um telefone livre.
create table public.chat_destinos_internos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  telefone text not null unique check (telefone ~ '^55[1-9][0-9]{9,10}$')
);
alter table public.chat_destinos_internos enable row level security;
revoke all on public.chat_destinos_internos from public,anon,authenticated;
grant select,delete,insert(nome,telefone) on public.chat_destinos_internos to authenticated;
grant select on public.chat_destinos_internos to service_role;
create policy destinos_ler on public.chat_destinos_internos for select to authenticated
  using (exists (select from public.chat_equipe));
create policy destinos_cadastrar on public.chat_destinos_internos for insert to authenticated
  with check (exists (select from public.chat_equipe where gerencia_integracoes));
create policy destinos_remover on public.chat_destinos_internos for delete to authenticated
  using (exists (select from public.chat_equipe where gerencia_integracoes));

alter table public.chat_automacoes
  alter column mensagem drop not null,
  drop constraint chat_automacoes_check,
  add column ao_criar boolean not null default false,
  add column aviso_interno text check (length(btrim(aviso_interno)) between 1 and 1000),
  add column mensagem_interna text check (length(btrim(mensagem_interna)) between 1 and 1000),
  add column destino_id uuid references public.chat_destinos_internos(id) on delete restrict,
  add column posicoes jsonb not null default '{}'::jsonb check (jsonb_typeof(posicoes)='object'
    and length(posicoes::text) <= 500 and posicoes - array['gatilho','cliente','aviso','equipe']::text[]='{}'),
  add constraint fluxo_acoes check (coalesce(mensagem,mensagem_interna,aviso_interno) is not null),
  add constraint fluxo_cartao check (not cartao or mensagem is not null),
  add constraint fluxo_destino check ((destino_id is null or mensagem_interna is not null)
    and (not ativa or mensagem_interna is null or destino_id is not null)),
  add constraint fluxo_linha check (not ativa or numero_id is not null or (mensagem is null and mensagem_interna is null));
create index chat_automacoes_destino_idx on public.chat_automacoes(destino_id);
alter policy chat_gerenciar_automacoes on public.chat_automacoes
  with check (exists (select from public.chat_equipe) and (not ativa
    or (mensagem is null and mensagem_interna is null)
    or exists (select from public.chat_numeros n where n.id=numero_id and n.estado='conectado')));

-- Por pedido e etapa, uma saída por destino. A chave e o telefone continuam privados.
alter table public.chat_disparos
  add column ao_criar boolean not null default false,
  add column destino text not null default 'cliente' check (destino in ('cliente','equipe')),
  drop constraint chat_disparos_automacao_id_pedido_id_etapa_key,
  add constraint chat_disparo_por_destino unique (automacao_id,pedido_id,etapa,destino);
grant select(destino) on public.chat_disparos to authenticated;
alter table public.chat_avisos
  add column automacao_id uuid,
  add column etapa public.pedido_status,
  add constraint chat_aviso_da_etapa unique(automacao_id,pedido_id,etapa);

-- O gatilho é privado para atender também ao checkout anônimo. O aviso do
-- pg_net continua levando somente o UUID do trabalho, após o commit.
create or replace function chat_privado.ao_mudar_etapa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  disparo record;
  recebida boolean := tg_op='INSERT';
  rotulo text;
  venda public.pedidos%rowtype;
begin
  if new.tipo_venda <> 'varejo' or (tg_op='UPDATE' and old.status is not distinct from new.status)
     or (auth.uid() is not null and not exists (select 1 from public.chat_equipe where usuario_id=auth.uid()))
     or (current_setting('role')='anon' and (tg_op<>'INSERT' or new.origem<>'site' or new.status<>'novo')) then
    return new;
  end if;
  -- O checkout calcula o total depois do INSERT, ainda na mesma transação.
  select * into venda from public.pedidos where id=new.id;
  if not found or venda.status<>new.status or venda.tipo_venda<>'varejo' then return new; end if;
  rotulo := case venda.status when 'novo' then 'Recebido' when 'em_producao' then 'Em produção'
    when 'pronto' then 'Pedido pronto' when 'saiu_entrega' then 'Rota de entrega'
    when 'entregue' then 'Pedido entregue' else 'Cancelado' end;

  insert into public.chat_avisos(automacao_id,pedido_id,etapa,titulo,texto,data_pedido,conversa_id)
    select a.id,venda.id,venda.status,a.nome,
      replace(replace(replace(replace(a.aviso_interno,'{{pedido}}','#'||left(venda.id::text,8)),
        '{{total}}','R$ '||replace(round(venda.valor_total,2)::text,'.',',')),
        '{{etapa}}',rotulo),'{{nome}}',split_part(btrim(c.nome),' ',1)),venda.data_pedido,
      (select m.conversa_id from public.chat_mensagens m where m.pedido_agente_id=venda.id)
    from public.chat_automacoes a join public.clientes c on c.id=venda.cliente_id
    where a.ativa and a.aviso_interno is not null and (a.origem is null or a.origem=venda.origem)
      and case when a.ao_criar then recebida else a.etapa=venda.status end
    on conflict (automacao_id,pedido_id,etapa) do nothing;

  for disparo in
    insert into public.chat_disparos(automacao_id,nome,pedido_id,cliente_id,telefone,numero_id,etapa,mensagem,cartao,destino,ao_criar)
    select a.id,a.nome,venda.id,venda.cliente_id,m.telefone,a.numero_id,venda.status,m.mensagem,m.cartao,m.destino,a.ao_criar
    from public.chat_automacoes a join public.clientes c on c.id=venda.cliente_id
      left join public.chat_destinos_internos d on d.id=a.destino_id
      cross join lateral (values
        ('cliente',c.telefone,a.mensagem,a.cartao),
        ('equipe',d.telefone,a.mensagem_interna,false)
      ) m(destino,telefone,mensagem,cartao)
    where a.ativa and m.mensagem is not null and m.telefone is not null
      and (a.origem is null or a.origem=venda.origem)
      and case when a.ao_criar then recebida else a.etapa=venda.status end
      and (m.destino='cliente' or public.chat_telefone_br(d.telefone) is distinct from public.chat_telefone_br(c.telefone))
      and not (venda.status='cancelado' and m.cartao)
    on conflict (automacao_id,pedido_id,etapa,destino) do nothing returning id,numero_id
  loop
    begin
      perform net.http_post(
        url := (select aviso_url from public.chat_numeros where id=disparo.numero_id),
        body := jsonb_build_object('id',disparo.id),
        timeout_milliseconds := 60000
      );
    exception when others then
      update public.chat_disparos set estado='falhou',erro='Não foi possível chamar o CRM.' where id=disparo.id;
    end;
  end loop;
  return new;
end $$;
revoke all on function chat_privado.ao_mudar_etapa() from public,anon,authenticated;
drop trigger chat_mudanca_kanban on public.pedidos;
create constraint trigger chat_mudanca_kanban after insert or update of status on public.pedidos
  deferrable initially deferred for each row execute function chat_privado.ao_mudar_etapa();

-- Mensagens de um número interno vão para a equipe em vez de iniciar uma venda.
create function chat_privado.atendimento_interno() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select from public.chat_contatos c join public.chat_destinos_internos d
    on public.chat_telefone_br(d.telefone)=public.chat_telefone_br(c.telefone) where c.id=new.contato_id) then
    new.atendimento := 'equipe';
    new.agente_desde := null;
    new.agente_entrada := null;
    new.agente_inicio := null;
  end if;
  return new;
end $$;
revoke all on function chat_privado.atendimento_interno() from public,anon,authenticated;
create trigger chat_interno before update of agente_entrada on public.chat_conversas
  for each row when (new.agente_entrada is not null) execute function chat_privado.atendimento_interno();
