-- A conversa e o telefone confirmado são a referência. O cliente não precisa
-- lembrar de um identificador interno para combinar a retirada ou o pagamento.
update public.chat_bases set conteudo='Consulte os últimos pedidos do WhatsApp verificado. Identifique a compra pelo histórico da conversa, data, itens, valor e etapa. Nunca peça código, número do pedido ou print. Se houver dúvida entre compras, pergunte qual pelos sabores ou pelo valor. Se não conseguir identificar com segurança, chame a equipe. O pedido do site já está registrado, não repita a venda. Em um pedido novo, confira sabores, quantidades, nome se faltar, retirada ou Uber e Pix ou cartão. O sistema mostra o resumo e registra a venda após confirmação explícita.'
  where fonte='pedidos' and conteudo='Para fechar uma compra de pronta entrega, confira sabores, quantidades, nome para o pedido se faltar e se a pessoa vai retirar ou mandar um Uber. O sistema mostra o resumo e registra a venda depois da confirmação explícita. Para acompanhar um pedido do site, peça os oito caracteres depois de # e informe apenas o status verificado. Não duplique pedidos do site. Alterações, cancelamentos, conferência de pagamentos, prazos especiais e encomendas dependem da equipe.';

-- Aceita a compra identificada entre as cinco últimas do mesmo cliente.
-- O aceite ainda precisa seguir um resumo emitido nesta conversa. O banco
-- confere os itens, valor, vínculo, etapa e se a venda já foi atendida.
create or replace function public.chat_confirmar_pedido(p_numero uuid, p_conversa uuid, p_entrada uuid, p_proposta uuid, p_saida uuid)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  c public.chat_conversas%rowtype;
  contato public.chat_contatos%rowtype;
  cliente uuid;
  proposta jsonb;
  v_nome text;
  item record;
  sabor record;
  produto public.produtos%rowtype;
  cookie public.produtos%rowtype;
  pedido uuid;
  linha uuid;
  v_preco numeric;
  total numeric := 0;
  quantidade integer;
  entrega text;
  resposta text;
  nota jsonb;
  pix jsonb;
  forma text;
  pendencia text;
  detalhes text;
  decisao text;
  endereco text;
  instrucao text;
  data_original timestamptz := now();
begin
  select * into strict c from public.chat_conversas where id=p_conversa and numero_id=p_numero for no key update;
  if c.agente_entrada is distinct from p_entrada or c.agente_desde is null or c.arquivada
    or c.atendimento <> 'aguardando' or not exists (select from public.chat_agente where ativo)
    or not exists (select from public.chat_bases where ativa and fonte='cardapio') then
    raise exception 'Atendimento indisponível';
  end if;
  -- Nem o modelo nem o navegador escolhem o pedido a confirmar. Exigimos
  -- o aceite textual logo depois do último resumo enviado nesta sessão.
  select m.proposta_agente into proposta
    from public.chat_mensagens m join public.chat_mensagens e on e.conversa_id=m.conversa_id
    where m.conversa_id=c.id and m.id=p_proposta and m.saida and m.resposta_agente_a is not null
      and m.estado in ('enviada','entregue','lida') and m.decisao_agente='continuar'
      and m.criada_em >= greatest(c.agente_desde,clock_timestamp()-interval '20 minutes')
      and e.id=p_entrada and not e.saida and e.estado='recebida' and not e.importada and e.tipo='texto'
      and e.criada_em=c.ultima_em and e.criada_em>m.criada_em
      and lower(btrim(e.texto)) ~ '^(sim[, ]+)?(sim|confirmo( o pedido)?|pode (fechar|confirmar|finalizar)( o pedido)?)[.! ]*$'
      and not exists (select 1 from public.chat_mensagens x where x.conversa_id=c.id
        and (x.criada_em,x.id)>(m.criada_em,m.id) and x.id<>e.id)
    for share of m,e;
  if proposta is null or coalesce(proposta->>'recebimento','') not in ('retirada','uber_cliente')
    or jsonb_typeof(proposta->'itens') is distinct from 'array'
    or jsonb_array_length(proposta->'itens') not between 1 and 50 then
    raise exception 'Confira o resumo e a confirmação';
  end if;

  forma := proposta->>'pagamento';
  if forma is null or forma not in ('pix','cartao') then
    raise exception 'Confira o meio de pagamento' using errcode='P0201';
  end if;
  select btrim(conteudo) into endereco from public.chat_bases where ativa and fonte='retirada';
  if endereco is null or endereco is distinct from proposta->>'endereco' then
    raise exception 'Confira o endereço' using errcode='P0201';
  end if;
  if forma='pix' then
    select decrypted_secret::jsonb into pix from vault.decrypted_secrets where name='seucookie-chat-pix';
    if coalesce(pix->>'cnpj','') !~ '^[0-9]{14}$' or coalesce(length(pix->>'nome'),0)=0 then
      raise exception 'Confira o recebedor' using errcode='P0201';
    end if;
  end if;
  select * into strict contato from public.chat_contatos where id=c.contato_id for update;
  if contato.telefone !~ '^55[1-9][0-9]{9,10}$' or contato.desvinculado
    or contato.cliente_id is distinct from (proposta->>'cliente')::uuid then
    raise exception 'Confira o vínculo com o cliente' using errcode='P0201';
  end if;
  perform 1 from public.clientes where public.chat_telefone_br(telefone)=public.chat_telefone_br(contato.telefone) for no key update;
  cliente := public.chat_cliente_do_numero(contato.telefone);
  if cliente is null then
    v_nome := btrim(proposta->>'nome');
    if contato.cliente_id is not null or coalesce(length(v_nome),0) not between 2 and 80 or v_nome ~ '[[:cntrl:][:digit:]@<>/]'
      or exists (select from public.clientes where public.chat_telefone_br(telefone)=public.chat_telefone_br(contato.telefone)) then
      raise exception 'Confira o cadastro' using errcode='P0201';
    end if;
    insert into public.clientes(nome,telefone)
      values (v_nome,substr(public.chat_telefone_br(contato.telefone),3)) returning id into cliente;
  elsif cliente is distinct from contato.cliente_id then
    raise exception 'Confira a ficha vinculada' using errcode='P0201';
  end if;

  entrega := case proposta->>'recebimento' when 'retirada' then 'Retirada pelo cliente'
    else 'Uber solicitado e pago pelo cliente' end;
  instrucao := 'WhatsApp · '||entrega||case forma when 'cartao' then ' · Enviar link do cartão' else ' · Pix' end;
  if proposta->>'pedido_site' is not null then
    pedido := (proposta->>'pedido_site')::uuid;
    select data_pedido,valor_total into data_original,total from public.pedidos
      where id=pedido and cliente_id=cliente and origem='site' and tipo_venda='varejo' and status='novo'
        and pagamento_recebido is not true for update;
    if not found or not exists (select from public.chat_bases where ativa and fonte='pedidos')
       or pedido not in (select p.id from public.pedidos p where p.cliente_id=cliente
         and p.tipo_venda='varejo' order by p.data_pedido desc,p.id desc limit 5)
       or public.chat_resumo_site(c.id,left(pedido::text,8)) is distinct from
         jsonb_build_object('id',pedido,'total',(total*100)::int,'itens',proposta->'itens') then
      raise exception 'Confira o pedido do site' using errcode='P0203';
    end if;
    update public.pedidos set observacoes=concat_ws(E'\n',nullif(observacoes,''),instrucao) where id=pedido;
  else
    -- Última barreira contra mensagens sem código, conversas paralelas e
    -- uma compra que chegou pelo site entre o resumo e o aceite pelo chat.
    perform 1 from public.clientes where id=cliente for no key update;
    if exists (select 1 from public.pedidos p where p.cliente_id=cliente and p.tipo_venda='varejo'
      and p.status not in ('cancelado','entregue')
      and ((p.origem='site' and p.status='novo') or
        (p.valor_total*100=(proposta->>'total')::numeric and p.data_pedido>clock_timestamp()-interval '2 hours'))) then
      raise exception 'Confira o pedido em aberto' using errcode='P0203';
    end if;
    insert into public.pedidos(cliente_id,origem,tipo_venda,status,valor_total,observacoes,pagamento_recebido)
      values (cliente,'whatsapp','varejo','novo',(proposta->>'total')::numeric/100,instrucao,false)
      returning id into pedido;

    -- O total é em centavos. O preço de cada caixa inclui os sabores de uma unidade.
    -- A composição gravada no CRM soma todas as unidades, como no pedido manual.
    for item in select * from jsonb_to_recordset(proposta->'itens')
      as i(produto uuid,nome text,quantidade int,preco int,composicao jsonb) order by i.produto
    loop
      select * into produto from public.produtos where id=item.produto and nome=item.nome
        and disponivel and codigo_natal is null and canal in ('varejo','ambos') and preco>0 for update;
      if not found or coalesce(item.quantidade,0) not between 1 and 100
          or (produto.tipo_produto='cookie' and (produto.qtd_estoque<item.quantidade or item.composicao<>'[]'::jsonb)) then
        raise exception 'Confira a disponibilidade do produto' using errcode='P0202';
      end if;
      v_preco := produto.preco;
      insert into public.pedido_itens(pedido_id,produto_id,quantidade,preco_unitario)
        values (pedido,produto.id,item.quantidade,item.preco::numeric/100) returning id into linha;
      if produto.tipo_produto='box' then
        quantidade := 0;
        for sabor in select * from jsonb_to_recordset(item.composicao) as s(produto uuid,nome text,quantidade int) order by s.produto
        loop
          select p.* into cookie from public.produtos p join public.produto_box_itens b on b.cookie_id=p.id
            where b.box_id=produto.id and p.id=sabor.produto and p.nome=sabor.nome
              and p.disponivel and p.canal in ('varejo','ambos') and p.tipo_produto='cookie' and p.codigo_natal is null
              and p.qtd_estoque>=sabor.quantidade*item.quantidade for update of p,b;
          if not found or coalesce(sabor.quantidade,0) not between 1 and 100 then
            raise exception 'Confira os sabores da caixa' using errcode='P0202';
          end if;
          quantidade := quantidade + sabor.quantidade;
          v_preco := v_preco + cookie.acrescimo_box*sabor.quantidade;
          insert into public.pedido_item_composicao(pedido_item_id,cookie_produto_id,quantidade)
            values (linha,cookie.id,sabor.quantidade*item.quantidade);
        end loop;
        if quantidade is distinct from produto.qtd_cookies_box then
          raise exception 'Confira a quantidade da caixa' using errcode='P0202';
        end if;
      end if;
      if v_preco*100 is distinct from item.preco then
        raise exception 'O preço mudou' using errcode='P0202';
      end if;
      total := total + v_preco*item.quantidade;
    end loop;
  end if;
  if total<=0 or total*100 is distinct from (proposta->>'total')::numeric then
    raise exception 'Confira o total' using errcode='P0202';
  end if;
  select string_agg(i.quantidade||'× '||i.nome||coalesce(' ('||(
      select string_agg(s.quantidade||'× '||s.nome,', ') from jsonb_to_recordset(i.composicao) as s(quantidade int,nome text)
    )||case when i.quantidade>1 then ' por caixa' else '' end||')',''), E'\n')
    into detalhes from jsonb_to_recordset(proposta->'itens') as i(quantidade int,nome text,composicao jsonb);
  resposta := 'Pedido #'||left(pedido::text,8)||case when proposta->>'pedido_site' is null then ' registrado! '
    else ' do site atualizado! ' end||entrega||'. Total de R$ '||
    replace(round(total,2)::text,'.',',')||'.';
  if forma='pix' then
    decisao := 'continuar';
    pendencia := 'Conferir o Pix no extrato.';
    resposta := resposta||E'\n\nChave Pix (CNPJ) de '||(pix->>'nome')||E'\n'||(pix->>'cnpj')||
      E'\nConfira o destinatário no seu banco antes de pagar. Pode enviar o comprovante por aqui.';
  else
    decisao := 'pedido';
    pendencia := 'Gerar e enviar o link de pagamento por cartão.';
    resposta := resposta||E'\n\nVou passar pra equipe gerar o link de pagamento com cartão e enviar por aqui, tá bom?';
  end if;
  insert into public.chat_avisos(pedido_id,conversa_id,titulo,texto,data_pedido)
    values(pedido,c.id,'Preparar pedido #'||left(pedido::text,8),
      detalhes||E'\n'||entrega||' · R$ '||replace(round(total,2)::text,'.',',')||E'\n'||pendencia,data_original);
  if (select notas_internas from public.chat_agente) then
    nota := jsonb_build_object('interesse',entrega,'pedido','#'||left(pedido::text,8)||' · '||left(detalhes,200),
      'valor','R$ '||replace(round(total,2)::text,'.',','),'pendencia',pendencia);
  end if;
  -- O gatilho normal ainda exige linha conectada, reserva atual e agente ativo.
  insert into public.chat_mensagens(id,numero_id,conversa_id,saida,estado,texto,resposta_agente_a,decisao_agente,nota_agente,pedido_agente_id)
    values(p_saida,p_numero,c.id,true,'enviando',
      case when forma='pix' then replace(resposta,pix->>'cnpj','CNPJ com final '||right(pix->>'cnpj',4)) else resposta end,
      p_entrada,decisao,nota,pedido);
  return resposta;
end $$;
revoke all on function public.chat_confirmar_pedido(uuid,uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.chat_confirmar_pedido(uuid,uuid,uuid,uuid,uuid) to service_role;
