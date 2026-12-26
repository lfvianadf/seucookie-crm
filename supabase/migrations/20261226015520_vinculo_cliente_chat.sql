-- O contato pode chegar pelo WhatsApp antes do primeiro pedido.
-- Uma escolha explícita da equipe tem precedência sobre os vínculos automáticos.
alter table public.chat_contatos add column desvinculado boolean not null default false;

create function chat_privado.atualizar_vinculo() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.cliente_id is distinct from old.cliente_id then
    new.desvinculado := new.cliente_id is null;
  elsif new.cliente_id is null and not new.desvinculado
      and new.telefone_consultado is distinct from old.telefone_consultado then
    -- A UAZAPI confirmou a variante com ou sem o nono dígito depois do primeiro contato.
    select c.id into new.cliente_id from public.clientes c
      where c.telefone in (new.telefone_consultado, substring(new.telefone_consultado from 3))
      order by length(c.telefone) limit 1;
  end if;
  return new;
end $$;
revoke all on function chat_privado.atualizar_vinculo() from public, anon, authenticated;
create trigger chat_alteracao_vinculo before update of cliente_id,telefone_consultado on public.chat_contatos
  for each row execute function chat_privado.atualizar_vinculo();

create function chat_privado.vincular_cliente_novo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  telefone_crm text := case when length(new.telefone)<=11 then '55'||new.telefone else new.telefone end;
begin
  if telefone_crm !~ '^55[1-9][0-9]{9,10}$' or
      (auth.uid() is not null and not exists (select 1 from public.chat_equipe where usuario_id=auth.uid())) then
    return new;
  end if;
  update public.chat_contatos set cliente_id=new.id
    where cliente_id is null and not desvinculado and telefone_crm in (telefone,telefone_consultado);
  return new;
end $$;
revoke all on function chat_privado.vincular_cliente_novo() from public, anon, authenticated;
create trigger chat_novo_cliente after insert or update of telefone on public.clientes
  for each row execute function chat_privado.vincular_cliente_novo();
