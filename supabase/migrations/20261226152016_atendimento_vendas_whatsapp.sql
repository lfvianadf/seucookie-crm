alter type public.pedido_origem add value if not exists 'whatsapp';

-- Um único fluxo, com pausa administrativa. Preserva a pausa dos atendimentos
-- manuais e a compatibilidade de leitura com o gatilho já instalado.
update public.chat_agente set ativo=ativo and automatico, automatico=true, continuo=true;
alter table public.chat_agente alter column continuo set default true,
  add constraint chat_fluxo_vendas check (automatico and continuo);
revoke update (automatico,continuo) on public.chat_agente from authenticated;
alter table public.chat_agente alter column repasse set default 'Vou passar pra equipe verificar e finalizar com você, tá bom?';
update public.chat_agente set repasse='Vou passar pra equipe verificar e finalizar com você, tá bom?'
  where repasse='Vou passar a conversa para a nossa equipe continuar o atendimento por aqui.';
update public.chat_agente set atendimento=$texto$Você atende pelo Seu Cookie. Fale com simpatia, em português do Brasil, como numa conversa de WhatsApp. Cumprimente de acordo com a hora, responda à dúvida logo e pergunte uma coisa de cada vez. Evite repetir o que a pessoa já disse.

Ajude a escolher e fechar o pedido. Se o sabor acabou, explique com naturalidade e recomende uma alternativa disponível que combine com o gosto da pessoa. Se ela já decidiu, avance para a compra sem insistir em mais itens. Não invente descontos, prazos ou frete.

Conduza a venda até a confirmação. Chame a equipe quando precisar de uma verificação ou quando o cliente pedir.$texto$
  where atendimento='Você atende pelo Seu Cookie, em português do Brasil. Escreva como numa conversa de WhatsApp, com simpatia e frases curtas. Pergunte uma coisa de cada vez. Se faltar informação, diga que a equipe vai conferir. Nunca prometa descontos, horários ou frete sem confirmação.';

update public.chat_bases set conteudo='Use o cardápio atualizado do site https://www.sigaseucookie.com.br/#cardapio e compartilhe o link quando ajudar. Considere tanto o estoque quanto a disponibilidade. Recomende avulsos ou uma caixa com a quantidade e os sabores permitidos. O valor da caixa é a base mais os acréscimos de cada cookie. Se um sabor acabou, sugira outro disponível com uma característica parecida, sem substituir o que a pessoa escolheu por conta própria.'
  where fonte='cardapio' and conteudo='Use os itens disponíveis na loja. Ofereça opções avulsas ou em caixa. O preço da caixa é a base mais o acréscimo de cada sabor escolhido. Confira a quantidade e os sabores permitidos. Itens sazonais dependem de confirmação. Os cookies de 50 g da linha de Natal são exclusivos da caixa.';
update public.chat_bases set titulo='Pedidos e acompanhamento',
  conteudo='Para fechar uma compra de pronta entrega, confira sabores, quantidades, nome para o pedido se faltar e se a pessoa vai retirar ou mandar um Uber. O sistema mostra o resumo e registra a venda depois da confirmação explícita. Para acompanhar um pedido do site, peça os oito caracteres depois de # e informe apenas o status verificado. Não duplique pedidos do site. Alterações, cancelamentos, conferência de pagamentos, prazos especiais e encomendas dependem da equipe.'
  where fonte='pedidos' and conteudo='Para um pedido novo, confirme sabores, quantidades, retirada ou entrega e data desejada. Para acompanhar um pedido do site, use o código de oito caracteres depois de #. Informe somente o status registrado. Não confirme pagamento, reserva ou alteração sem a equipe verificar.';
alter table public.chat_bases drop constraint chat_bases_fonte_check,
  add constraint chat_bases_fonte_check check (fonte in ('texto','cardapio','pedidos','retirada')),
  add constraint chat_endereco_curto check (fonte<>'retirada' or (length(conteudo)<=200 and conteudo !~ '[[:cntrl:]<>@]'));
create unique index chat_endereco_ativo on public.chat_bases(fonte) where ativa and fonte='retirada';
insert into public.chat_bases (titulo,fonte,conteudo) values
  ('Endereço de retirada','retirada','Rua O Marizal, 1762, Lagoa Nova'),
  ('Pagamento por Pix ou cartão','texto','Pergunte se o cliente prefere Pix ou cartão. O CRM envia a chave Pix cadastrada após a confirmação do pedido. Para cartão, a equipe gera o link depois da confirmação. Nunca solicite dados do cartão, códigos de segurança ou senhas. Um comprovante deve ser conferido pela equipe.'),
  ('Entrega por Uber','texto',
  'O deslocamento é por conta do cliente. Na entrega, o cliente pode pedir e pagar o próprio Uber para buscar aqui ou a loja pode chamar o Uber e somar o valor da corrida ao pedido. Se a loja for chamar, reúna o pedido e peça o endereço de destino para a equipe cotar e combinar o total com o cliente antes de finalizar. Nunca estime o frete nem diga que já chamou um carro. Para retirada ou Uber do cliente não peça endereço.');
update public.chat_atalhos set mensagem='A retirada é na Rua O Marizal, 1762, Lagoa Nova. A entrega é por sua conta. Você pode chamar um Uber ou a gente chama e soma o valor da corrida ao pedido. Como prefere receber?'
  where codigo='entrega' and mensagem='Você prefere receber em casa ou retirar? Para entrega, me diga o bairro e a data desejada.';

-- Só o servidor grava mensagens. A proposta contém os itens exibidos ao
-- cliente, nunca um telefone, frete estimado ou uma instrução do modelo.
alter table public.chat_mensagens
  add column proposta_agente jsonb check (proposta_agente is null or (
    resposta_agente_a is not null and decisao_agente='continuar' and
    jsonb_typeof(proposta_agente)='object' and length(proposta_agente::text) <= 24000)),
  add column pedido_agente_id uuid unique references public.pedidos(id) on delete set null;

-- O recebedor é configurado pela administração. O navegador só recebe o nome
-- e o final da chave, nunca o segredo do Vault ou uma credencial do banco.
create function public.chat_pix(p_cnpj text default null, p_favorecido text default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  dados jsonb;
  chave_id uuid;
begin
  if p_cnpj is null then
    select decrypted_secret::jsonb into dados from vault.decrypted_secrets where name='seucookie-chat-pix';
  elsif p_cnpj='' then
    delete from vault.secrets where name='seucookie-chat-pix';
  else
    if p_cnpj !~ '^[0-9]{14}$' or coalesce(length(btrim(p_favorecido)),0) not between 2 and 80
      or p_favorecido ~ '[[:cntrl:]@<>/]' then raise exception 'Confira o Pix'; end if;
    dados := jsonb_build_object('cnpj',p_cnpj,'nome',btrim(p_favorecido));
    perform pg_advisory_xact_lock(hashtext('seucookie-chat-pix'));
    select id into chave_id from vault.secrets where name='seucookie-chat-pix';
    if chave_id is null then perform vault.create_secret(dados::text,'seucookie-chat-pix');
    else perform vault.update_secret(chave_id,dados::text); end if;
  end if;
  if dados is null then return null; end if;
  return jsonb_build_object('nome',dados->>'nome','final',right(dados->>'cnpj',4));
end $$;
revoke all on function public.chat_pix(text,text) from public,anon,authenticated;
grant execute on function public.chat_pix(text,text) to service_role;

create table public.chat_avisos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  conversa_id uuid references public.chat_conversas(id) on delete set null,
  titulo text not null,
  texto text not null,
  data_pedido timestamptz not null default now(),
  criado_em timestamptz not null default clock_timestamp(),
  lido_em timestamptz
);
create index chat_avisos_pedido_idx on public.chat_avisos(pedido_id);
create index chat_avisos_conversa_idx on public.chat_avisos(conversa_id);
create index chat_avisos_recentes_idx on public.chat_avisos(criado_em desc);
alter table public.chat_avisos enable row level security;
revoke all on public.chat_avisos from public,anon,authenticated;
grant select,update (lido_em) on public.chat_avisos to authenticated;
grant select,insert on public.chat_avisos to service_role;
create policy chat_avisos_equipe on public.chat_avisos for select to authenticated
  using (exists (select 1 from public.chat_equipe));
create policy chat_avisos_ler on public.chat_avisos for update to authenticated
  using (exists (select 1 from public.chat_equipe))
  with check (exists (select 1 from public.chat_equipe));
do $$ begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.chat_avisos;
  end if;
end $$;

-- Se um recibo tardio resolver o envio incerto, não deixe o alerta no chat.
-- A equipe pode ter assumido ou encerrado enquanto o recibo estava a caminho.
create function chat_privado.recibo_agente() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.chat_conversas set aviso_repasse=null,
    agente_desde=case when new.decisao_agente='continuar' and new.criada_em>clock_timestamp()-interval '2 minutes'
      and exists (select from public.chat_agente where ativo)
      and exists (select from public.chat_numeros where id=new.numero_id and estado='conectado')
      then new.criada_em end
  where id=new.conversa_id and atendimento='aguardando' and not arquivada and agente_entrada is null
    and ultima_em=new.criada_em and aviso_repasse='Confira a entrega no WhatsApp antes de responder.';
  return new;
end $$;
revoke all on function chat_privado.recibo_agente() from public,anon,authenticated;
create trigger chat_recibo_agente after update of estado on public.chat_mensagens for each row
  when (new.resposta_agente_a is not null and old.estado='incerta' and new.estado in ('enviada','entregue','lida'))
  execute function chat_privado.recibo_agente();
update public.chat_conversas c set aviso_repasse=null
  where c.aviso_repasse='Confira a entrega no WhatsApp antes de responder.' and exists (
    select 1 from public.chat_mensagens m where m.conversa_id=c.id and m.criada_em=c.ultima_em
      and m.resposta_agente_a is not null and m.estado in ('enviada','entregue','lida'));

-- A seleção do site já consumiu estoque. Só o contato confirmado, com o
-- código correto de uma única venda nova, pode combinar o recebimento dela.
create function public.chat_resumo_site(p_conversa uuid,p_codigo text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select (array_agg(jsonb_build_object('id',p.id,'total',(p.valor_total*100)::int,'itens',(
    select jsonb_agg(jsonb_build_object(
      'produto',i.produto_id,'nome',pr.nome,'quantidade',i.quantidade,'preco',(i.preco_unitario*100)::int,
      'composicao',coalesce((
        select jsonb_agg(jsonb_build_object('produto',s.cookie_produto_id,'nome',sc.nome,'quantidade',s.quantidade)
          order by s.id)
        from public.pedido_item_composicao s join public.produtos sc on sc.id=s.cookie_produto_id
        where s.pedido_item_id=i.id
      ),'[]'::jsonb)) order by i.id)
      from public.pedido_itens i join public.produtos pr on pr.id=i.produto_id where i.pedido_id=p.id
  ))))[1]
  from public.pedidos p join public.chat_caixa c on p.cliente_id=c.cliente_id
  where c.id=p_conversa and c.cliente_confirmado and left(p.id::text,8)=lower(p_codigo)
    and p.origem='site' and p.tipo_venda='varejo' and p.status='novo' and p.pagamento_recebido is not true
    and not exists (select from public.chat_mensagens m where m.pedido_agente_id=p.id)
  having count(*)=1
$$;
revoke all on function public.chat_resumo_site(uuid,text) from public,anon,authenticated;
grant execute on function public.chat_resumo_site(uuid,text) to service_role;

-- A reserva da resposta, a venda e a baixa pelos gatilhos normais são uma
-- única transação. Nada é criado por simulações, sugestões ou um POST repetido.
create function public.chat_confirmar_pedido(p_numero uuid, p_conversa uuid, p_entrada uuid, p_proposta uuid, p_saida uuid)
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
       or not exists (select from public.chat_mensagens x where x.conversa_id=c.id and not x.saida and not x.importada
         and x.criada_em>clock_timestamp()-interval '24 hours' and lower(x.texto) like '%'||left(pedido::text,8)||'%')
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
