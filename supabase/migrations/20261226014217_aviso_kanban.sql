-- O pg_net gerenciado pode permitir leitura da fila por outros papéis SQL.
-- Envie apenas o identificador. O serviço consulta a chave e chama o CRM diretamente.
-- A função de pareamento registra o próprio endereço de volta, sem credenciais.
alter table public.chat_numeros add column aviso_url text;
create or replace function chat_privado.ao_mudar_etapa() returns trigger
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
    on conflict (automacao_id,pedido_id,etapa) do nothing returning id,numero_id
  loop
    begin
      perform net.http_post(
        url := (select aviso_url from public.chat_numeros where id=disparo.numero_id),
        body := jsonb_build_object('id',disparo.id),
        timeout_milliseconds := 60000
      );
    exception when others then
      update public.chat_disparos set estado='falhou',erro='Não foi possível chamar o CRM.'
        where id=disparo.id;
    end;
  end loop;
  return new;
end $$;
