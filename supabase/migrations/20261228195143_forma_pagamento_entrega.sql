-- Não deduzir recebimentos do combinado no WhatsApp nem alterar o caixa histórico.
alter table public.pedidos
  add column forma_pagamento text
    check (forma_pagamento in ('pix','dinheiro','credito','debito','link_cartao','transferencia','ifood')),
  add column desconto numeric(10,2) not null default 0 check (desconto >= 0 and desconto < 'NaN'::numeric),
  add constraint pedidos_repasse_ifood check (forma_pagamento <> 'ifood' or origem = 'ifood');

-- Inclui a forma na mesma validação de equipe e de valor que protege o caixa.
create or replace trigger caixa_validar_pedido
  before insert or update of status, pagamento_recebido, forma_pagamento, desconto, valor_total, valor_liquido_recebido, tipo_venda
  on public.pedidos for each row execute function caixa_interno.validar_pedido();

create function caixa_interno.validar_recebimento() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  diferenca numeric;
begin
  -- caixa_validar_pedido já desmarca o recebimento em caso de cancelamento.
  if new.pagamento_recebido is not true then
    new.forma_pagamento := null;
    new.desconto := 0;
    if old.pagamento_recebido and new.status = 'entregue' then
      raise exception 'Reabra o pedido antes de desfazer o recebimento.';
    end if;
  elsif old.pagamento_recebido and (new.desconto <> old.desconto or
      (old.forma_pagamento is not null and new.forma_pagamento is distinct from old.forma_pagamento)) then
    raise exception 'Desfaça o recebimento antes de mudar a forma de pagamento ou o desconto.';
  elsif new.forma_pagamento is null and old.pagamento_recebido is not true then
    raise exception 'Informe a forma de pagamento para confirmar o recebimento.';
  end if;

  -- O desconto extra reduz a venda e o repasse uma vez, preservando a taxa e os preços dos itens.
  -- Desfazer o recebimento ou cancelar restaura os valores originais.
  diferenca := new.desconto - coalesce(old.desconto, 0);
  if diferenca <> 0 then
    if diferenca >= least(new.valor_total, new.valor_liquido_recebido) then
      raise exception 'O desconto precisa ser menor que o valor a receber.';
    end if;
    new.valor_total := new.valor_total - diferenca;
    new.valor_liquido_recebido := new.valor_liquido_recebido - diferenca;
    new.link_cartao_enviado_em := null;
  end if;

  -- Pedidos entregues antes desta regra continuam consultáveis e editáveis.
  if new.tipo_venda = 'varejo' and new.status = 'entregue'
    and coalesce(new.valor_liquido_recebido, new.valor_total) > 0
    and (old.status is distinct from 'entregue' or old.tipo_venda is distinct from 'varejo'
      or coalesce(old.valor_liquido_recebido, old.valor_total) <= 0)
    and (new.pagamento_recebido is not true or new.forma_pagamento is null) then
    raise exception 'Confirme o recebimento e a forma de pagamento antes de entregar o pedido.';
  end if;
  return new;
end $$;
revoke all on function caixa_interno.validar_recebimento() from public, anon, authenticated;
create trigger pedido_validar_recebimento
  before insert or update of status, pagamento_recebido, forma_pagamento, desconto, valor_total, valor_liquido_recebido, tipo_venda
  on public.pedidos for each row execute function caixa_interno.validar_recebimento();
