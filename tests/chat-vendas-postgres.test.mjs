import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite");

test("WhatsApp exige aceite real e reserva atual, revalida o preço e grava a venda uma única vez", async () => {
  const db = new PGlite();
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create function auth.role() returns text language sql as $$ select current_user::text $$;
      grant usage on schema auth to anon, authenticated;`);
    await db.exec((await readFile("supabase/schema.sql", "utf8")).replace('create extension if not exists "pgcrypto";', ""));
    const migrar = async (nome) => db.exec(await readFile("supabase/migrations/" + nome + ".sql", "utf8"));
    for (const nome of [
      "2026-07-13_qtd_estoque_produtos", "2026-07-13_estoque_pedido_itens_update_delete",
      "2026-07-13_buscar_cliente_por_telefone", "2026-07-14_tipo_produto_box",
      "2026-07-14_pedido_item_composicao", "2026-08-04_preco_variavel_box",
      "2026-08-06_perdas", "2026-08-29_telefone_digitos", "2026-08-31_tipo_venda_e_canal",
      "2026-08-11_fidelidade", "2026-08-31b_fidelidade_exclui_encomenda",
      "2026-08-31c_encomenda_acerto", "2026-09-07_pedido_ifood", "2026-09-07b_pedido_ifood_valor_liquido",
      "20261105221328_crm_mcp_atomic_writes",
    ]) await migrar(nome);
    await db.exec("grant select, insert on all tables in schema public to anon, authenticated; set role anon");
    await assert.rejects(db.query("insert into clientes(nome,telefone) values ('Teste','84900000000') returning id"), /row-level security/);
    await db.exec("reset role");
    await migrar("20261215165030_checkout_site");
    await migrar("20261215165632_uuid_pedido_site");
    await migrar("20261215170522_catalogo_natal_site");
    await migrar("20261215174755_estorno_cookies_cancelamento");
    await db.exec("grant update, delete on pedidos, pedido_itens, pedido_item_composicao, produtos to authenticated");


    await db.exec(`
      create role service_role bypassrls;
      create table public.chat_destinos_internos(id uuid default gen_random_uuid(),telefone text);
      grant select on public.chat_destinos_internos to authenticated;
      create table auth.users (id uuid primary key, created_at timestamptz default now(), email_confirmed_at timestamptz, is_anonymous boolean default false, deleted_at timestamptz);
      insert into auth.users (id,email_confirmed_at) values (gen_random_uuid(),now());
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit int);
      create table storage.objects(bucket_id text);
      create schema chat_privado;
      create schema vault;
      create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
      create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets;
      create function vault.create_secret(valor text,chave text) returns void language sql security definer as $$insert into vault.secrets(name,secret) values(chave,valor)$$;
      create function vault.update_secret(chave_id uuid,valor text) returns void language sql security definer as $$update vault.secrets set secret=valor where id=chave_id$$;
      grant usage on schema vault to service_role;
      grant select on all tables in schema vault to service_role;
      grant delete on vault.secrets to service_role;
      alter table pedidos add column pagamento_recebido boolean default false;
      grant update on clientes to authenticated;
      grant usage on schema auth to service_role;
      grant all on all tables in schema public to service_role;`);
    for (const nome of [
      "20261226013812_chat_whatsapp", "20261226015520_vinculo_cliente_chat",
      "20261226023418_resposta_e_repasse_chat", "20261226023429_atalhos_e_cadastro_chat",
      "20261226033806_vinculo_nono_digito_chat", "20261226040336_alternancia_agente_equipe_chat",
      "20261226152016_atendimento_vendas_whatsapp",
      "20261226152223_identificar_pedidos_pelo_historico",
      "20261226164242_mensagens_e_perfis_whatsapp",
      "20261226194738_atendimento_pedidos_e_indicadores",
      "20261226200703_remarketing_manual",
      "20261226203311_criterios_remarketing",
    ]) await migrar(nome);
    const membro = await scalar("select usuario_id from chat_equipe");
    await db.exec(`create or replace function auth.uid() returns uuid language sql as $uid$
      select nullif(current_setting('teste.usuario',true),'')::uuid $uid$;
      set role anon;`);
    const indicadores = () => scalar("select chat_indicadores_agente(7)");
    const pendencias = () => scalar("select count(*)::int from chat_pendencias");
    await assert.rejects(indicadores(), /permission denied/);
    await assert.rejects(pendencias(), /permission denied/);
    await db.exec("set role authenticated");
    await assert.rejects(indicadores(), /Acesso restrito/);
    await assert.rejects(scalar("select chat_criar_pedido(null,null,null,null,null)"),/Acesso restrito/);
    assert.equal(await pendencias(),0);
    await db.exec(`set teste.usuario='${membro}'`);
    await assert.rejects(scalar("select chat_indicadores_agente(91)"),/Período inválido/);
    assert.equal((await indicadores()).conversas,0);
    await db.exec("reset role; set teste.usuario=''");
    const cookie = await scalar("insert into produtos(nome,preco,acrescimo_box,qtd_estoque) values ('Nutella',10.90,1.99,12) returning id");
    const caixa = await scalar("insert into produtos(nome,preco,tipo_produto,qtd_cookies_box) values ('Combo',20,'box',2) returning id");
    await db.query("insert into produto_box_itens values ($1,$2)",[caixa,cookie]);
    const conta = await scalar("insert into chat_numeros(nome,servidor,instancia,estado) values ('Loja','servidor','a','conectado') returning id");
    const consulta = "select chat_confirmar_pedido($1,$2,$3,$4,$5)";
    const revisao = "select chat_revisar_mensagem($1,$2,$3,$4,$5,$6,$7,clock_timestamp())";
    const args = () => [conta, ...Array.from({length:4}, () => crypto.randomUUID())];
    for (const papel of ["anon","authenticated"]) {
      await db.exec("set role " + papel);
      await assert.rejects(scalar("select chat_pix()"),/permission denied/);
      await assert.rejects(scalar(consulta,args()),/permission denied/);
      await assert.rejects(scalar(revisao,[conta,"id",true,null,crypto.randomUUID(),true,null]),/permission denied/);
      await assert.rejects(db.query("update chat_contatos set foto_whatsapp=null"),/permission denied/);
      await assert.rejects(db.query("update chat_mensagens set apagada_em=now()"),/permission denied/);
      await assert.rejects(db.query("update chat_agente set continuo=false"),/permission denied/);
      await assert.rejects(db.query("update chat_mensagens set proposta_agente='{}'"),/permission denied/);
    }
    await db.exec("set role service_role");
    assert.equal(await scalar("select ativo and automatico and continuo from chat_agente"),true);
    assert.equal(await scalar("select count(*)::int from chat_bases where ativa and conteudo like '%Rua O Marizal, 1762%'"),1);
    assert.equal(await scalar("select chat_pix()"), null);
    await scalar("select chat_pix('00000000000022','Loja Antiga')");
    assert.deepEqual(await scalar("select chat_pix('00000000000012','Loja Teste')"),{nome:"Loja Teste",final:"0012"});
    const produto = { produto:cookie,nome:"Nutella",quantidade:2 };
    const proposta = { endereco:"Rua O Marizal, 1762, Lagoa Nova", pagamento:"pix", nome:"Clara", cliente:null, recebimento:"retirada", total:6976, itens:[
      {...produto,preco:1090,composicao:[]},
      {produto:caixa,nome:"Combo",preco:2398,quantidade:2,composicao:[produto]},
    ]};
    const conversa = await scalar("select chat_abrir($1,'558498765432')",[conta]);
    const receber = texto => scalar("insert into chat_mensagens(numero_id,conversa_id,saida,estado,texto,criada_em) select $1,$2,false,'recebida',$3,greatest(clock_timestamp(),ultima_em+interval '1 microsecond') from chat_conversas where id=$2 returning id",[conta,conversa,texto]);
    const resumir = async (dados=proposta,estado="enviada") => {
      const entrada=await receber("Quero dois avulsos e duas caixas. Vou retirar. Sou Clara.");
      return scalar(`insert into chat_mensagens(numero_id,conversa_id,saida,estado,texto,resposta_agente_a,decisao_agente,proposta_agente,criada_em)
        select $1,$2,true,$3,'Confira o resumo',$4,'continuar',$5,greatest(clock_timestamp(),ultima_em+interval '1 microsecond') from chat_conversas where id=$2 returning id`,[conta,conversa,estado,entrada,JSON.stringify(dados)]);
    };
    const vender = (aceite,resumo) => scalar(consulta,[conta,conversa,aceite,resumo,crypto.randomUUID()]);
    const estoque = () => scalar("select qtd_estoque from produtos where id=$1",[cookie]);
    const contagem = () => scalar("select count(*)::int from pedidos");
    let resumo = await resumir();
    await assert.rejects(vender(await receber("Confirmo, mas mude para um"),resumo),/confirmação/);
    await assert.rejects(vender(await receber("Confirmo"),resumo),/confirmação/);
    resumo = await resumir();
    await db.query("update chat_mensagens set criada_em=now()-interval '21 minutes' where id=$1",[resumo]);
    await assert.rejects(vender(await receber("Confirmo"),resumo),/confirmação/);
    resumo = await resumir();
    await db.query("update produtos set preco=11.9 where id=$1",[cookie]);
    await assert.rejects(vender(await receber("Confirmo"),resumo),/preço/);
    await db.query("update produtos set preco=10.9,qtd_estoque=5 where id=$1",[cookie]);
    resumo = await resumir();
    await assert.rejects(vender(await receber("Sim!"),resumo),/disponibilidade|sabores/);
    assert.equal(await estoque(),5);
    await db.query("update produtos set qtd_estoque=12 where id=$1",[cookie]);
    resumo = await resumir({...proposta,recebimento:"uber_loja"});
    await assert.rejects(vender(await receber("Confirmo"),resumo),/confirmação/);
    resumo = await resumir({...proposta,total:500});
    await assert.rejects(vender(await receber("Confirmo"),resumo),/total/);
    assert.equal(await contagem(),0);
    assert.equal(await scalar("select count(*)::int from clientes"),0);
    assert.equal(await estoque(),12);
    resumo = await resumir();
    const aceite = await receber("Sim, confirmo!");
    const codigo = await vender(aceite,resumo);
    assert.match(codigo,/Pedido #[a-f0-9]{8} registrado! Retirada pelo cliente. Total de R\$ 69,76/);
    assert.match(codigo,/00000000000012/);
    assert.equal(await scalar("select count(*)::int from chat_avisos"),1);
    assert.match(await scalar("select texto from chat_avisos"),/2× Combo.*2× Nutella/);
    assert.doesNotMatch(await scalar("select texto from chat_mensagens where resposta_agente_a=$1",[aceite]),/00000000000012/);
    await assert.rejects(vender(aceite,resumo));
    await assert.rejects(vender(await receber("Confirmo"),resumo));
    assert.equal(await contagem(),1);
    assert.equal(await estoque(),6);
    assert.equal(await scalar("select quantidade from pedido_item_composicao"),4);
    const pedido = (await db.query("select * from pedidos")).rows[0];
    assert.equal(pedido.status,"novo");
    assert.equal(pedido.origem,"whatsapp");
    assert.equal(pedido.pagamento_recebido,false);
    assert.equal(Number(pedido.valor_total),69.76);
    assert.equal(await scalar("select cliente_id from chat_caixa where cliente_confirmado"),pedido.cliente_id);
    assert.equal(await scalar("select telefone from clientes"),"84998765432");
    assert.equal(await scalar("select pedido_agente_id from chat_mensagens where resposta_agente_a=$1",[aceite]),pedido.id);
    resumo=await resumir({...proposta,recebimento:"uber_cliente",cliente:pedido.cliente_id,nome:""});
    await db.query("update chat_numeros set estado='desconectado' where id=$1",[conta]);
    await assert.rejects(vender(await receber("Confirmo"),resumo));
    assert.equal(await contagem(),1);
    await db.exec("update pedidos set status='cancelado'");
    assert.equal(await estoque(),12);
    await db.exec("update chat_numeros set estado='conectado'; update chat_conversas set atendimento='novo'");
    resumo=await resumir({...proposta,recebimento:"uber_cliente",cliente:pedido.cliente_id,nome:""});
    assert.match(await vender(await receber("Pode fechar o pedido"),resumo),/Uber solicitado e pago pelo cliente/);
    assert.equal(await scalar("select count(*)::int from clientes"),1);
    assert.equal(await contagem(),2);
    resumo=await resumir({...proposta,pagamento:"cartao",cliente:pedido.cliente_id,nome:""});
    await assert.rejects(vender(await receber("Confirmo"),resumo),/pedido em aberto/);
    await db.exec("update pedidos set status='entregue' where status='novo'");
    resumo=await resumir({...proposta,pagamento:"cartao",cliente:pedido.cliente_id,nome:""});
    const cartao = await receber("Confirmo");
    const link=await vender(cartao,resumo);
    assert.match(link,/gerar o link/);
    assert.doesNotMatch(link,/00000000000012/);
    assert.equal(await scalar("select atendimento from chat_caixa"),"aguardando");
    assert.equal(await scalar("select count(*)::int from chat_avisos where texto like '%link de pagamento%'"),1);
    await db.exec("update chat_conversas set atendimento='novo'");
    const id = await resumir();
    await db.query("update chat_mensagens set estado='incerta' where id=$1",[id]);
    assert.equal(await scalar("select atendimento from chat_caixa"),"aguardando");
    await db.query("update chat_mensagens set estado='entregue' where id=$1",[id]);
    assert.equal(await scalar("select atendimento from chat_caixa"),"agente");
    assert.equal(await scalar("select aviso_repasse from chat_caixa"),null);
    // O próprio checkout do site grava e baixa antes de abrir o WhatsApp.
    await db.exec("reset role; update produtos set qtd_estoque=2, disponivel=true where nome='Nutella'; set role anon");
    const site = await scalar("select criar_pedido_site($1,'Clara','84998765432',$2)",[crypto.randomUUID(),
      JSON.stringify([{produto:cookie,quantidade:2,preco_unitario:10.90}])]);
    const codigoSite=site.slice(0,8);
    await assert.rejects(scalar("select chat_resumo_site($1,$2)",[conversa,codigoSite]),/permission denied/);
    await db.exec("set role service_role");
    assert.equal(await estoque(),0);
    const vendas=await contagem();
    const semCodigo=await resumir({...proposta,cliente:pedido.cliente_id});
    await assert.rejects(vender(await receber("Confirmo"),semCodigo),/pedido em aberto/);
    const outro = await scalar("select chat_abrir($1,'5584999991201')",[conta]);
    const dadosSite = (c) => scalar("select chat_resumo_site($1,$2)",[c,codigoSite]);
    assert.equal(await dadosSite(outro),null);
    const dados = await dadosSite(conversa);
    assert.equal(dados.id,site);
    assert.equal(dados.total,2180);
    assert.equal(dados.itens[0].nome,"Nutella");
    const existente={...proposta,cliente:pedido.cliente_id,nome:"",itens:dados.itens,total:dados.total,pedido_site:site};
    await receber("Oi, o que eu fiz no site vai ser retirada com Pix.");
    const adulterado = await resumir({...existente,itens:[{...dados.itens[0],quantidade:9}]});
    await assert.rejects(vender(await receber("Confirmo"),adulterado),/pedido do site/);
    const ajuste = await resumir(existente);
    const completou=await vender(await receber("Confirmo"),ajuste);
    assert.match(completou,new RegExp("#"+codigoSite+" do site atualizado"));
    assert.equal(await contagem(),vendas);
    assert.equal(await estoque(),0);
    assert.equal(await scalar("select count(*)::int from pedido_itens where pedido_id=$1",[site]),1);
    assert.equal(await scalar("select origem from pedidos where id=$1",[site]),"site");
    assert.match(await scalar("select observacoes from pedidos where id=$1",[site]),/Retirada.*Pix/);
    assert.equal(await dadosSite(conversa),null);
    const repeticao=await resumir(existente);
    await assert.rejects(vender(await receber("Confirmo"),repeticao),/pedido do site/);
    assert.equal(await contagem(),vendas);
    assert.equal(await scalar("select count(*)::int from chat_avisos where pedido_id=$1",[site]),1);
    // A correção fica na mensagem original e não modifica a venda ou o estoque.
    const foto = "https://pps.whatsapp.net/v/t61/perfil.jpg?oh=teste";
    const evento = { telefone:"5584999991201",externo_id:"msg-perfil",nome:"Clara Lima",foto,
      saida:false,tipo:"texto",estado:"recebida",texto:"Bom dia",criada_em:new Date().toISOString() };
    const importar = () => scalar("select count(*)::int from chat_receber($1,$2,false)",[conta,JSON.stringify([evento])]);
    assert.equal(await importar(),1);
    const ficha = async () => (await db.query("select * from chat_caixa where id=$1",[outro])).rows[0];
    const inicio = await ficha();
    assert.equal(inicio.foto_whatsapp,foto);
    assert.equal(inicio.nome_whatsapp,"Clara Lima");
    await assert.rejects(db.query("update chat_contatos set foto_whatsapp='https://pps.whatsapp.net.evil.test/img'"),/violates check/);
    const mudar = (texto,telefone=evento.telefone) => scalar(revisao,[conta,evento.externo_id,false,telefone,null,texto===null,texto]);
    assert.equal(await mudar("troca","558498765432"),null);
    assert.equal(await scalar(revisao,[conta,evento.externo_id,true,null,outro,true,null]),null);
    const rev = await mudar("Bom dia, tudo bem?");
    assert.ok(rev.editada_em);
    assert.equal((await ficha()).previa,"Bom dia, tudo bem?");
    assert.equal((await ficha()).nao_lidas,inicio.nao_lidas);
    assert.deepEqual((await ficha()).ultima_em,inicio.ultima_em);
    assert.ok((await mudar(null)).apagada_em);
    assert.equal((await ficha()).agente_respondendo,false);
    assert.equal((await ficha()).previa,"Mensagem apagada");
    assert.equal((await mudar("tentativa antiga")).texto,"Mensagem apagada");
    assert.equal(await importar(),0);
    const anexo = crypto.randomUUID(), arquivo = outro+"/"+anexo;
    await db.query(`insert into chat_mensagens(id,numero_id,conversa_id,saida,estado,externo_id,tipo,arquivo,arquivo_nome,mime)
      values($1,$2,$3,true,'lida','foto','imagem',$4,'bolo.png','image/png')`,[anexo,conta,outro,arquivo]);
    assert.equal(await scalar(revisao,[conta,"foto",true,null,conversa,true,null]),null);
    const exclusao = await scalar(revisao,[conta,"foto",true,null,outro,true,null]);
    assert.equal(exclusao.anexo,arquivo);
    assert.equal(await scalar("select arquivo is null and arquivo_nome is null and mime is null from chat_mensagens where id=$1",[anexo]),true);
    assert.equal((await ficha()).previa,"Você: Mensagem apagada");
    assert.equal(await estoque(),0);
    assert.equal(await contagem(),vendas);

    // A mesma conversa gerou mais de uma venda, houve cancelamento e um checkout já existente.
    await db.exec("update chat_mensagens set estado='entregue' where pedido_agente_id is not null; set role authenticated");
    await db.exec(`set teste.usuario='${membro}'`);
    const relatorio = await indicadores();
    assert.equal(relatorio.conversas,1);
    assert.equal(relatorio.convertidas,1);
    assert.equal(relatorio.repasses,1);
    assert.equal(relatorio.pedidos,2);
    assert.equal(relatorio.site,1);
    assert.equal(relatorio.valor,139.52);
    assert.equal(relatorio.recebido,0);
    const idLink = await scalar("select pedido_id from chat_pendencias where pagamento='cartao'");
    assert.ok(idLink);
    assert.equal(await scalar("select conversa_id from chat_pendencias where pedido_id=$1",[site]),conversa);
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pagamento='pix'"),2);
    await db.query("update pedidos set link_cartao_enviado_em=now(),status='pronto' where id=$1",[idLink]);
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pedido_id=$1 and logistica and pagamento='pagamento'",[idLink]),1);
    await db.query("update pedidos set valor_total=72 where id=$1",[idLink]);
    assert.equal(await scalar("select pagamento from chat_pendencias where pedido_id=$1",[idLink]),"cartao");
    await db.query("update pedidos set valor_total=69.76 where id=$1",[idLink]);
    await db.query("update pedidos set pagamento_recebido=true where id=$1",[idLink]);
    assert.equal(await scalar("select logistica and pagamento is null from chat_pendencias where pedido_id=$1",[idLink]),true);
    assert.equal((await indicadores()).recebido,0);
    await db.query("update pedidos set status='entregue' where id=$1",[idLink]);
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pedido_id=$1",[idLink]),0);
    assert.equal((await indicadores()).recebido,69.76);
    await db.exec("update pedidos set pagamento_recebido=null where not pagamento_recebido and status='entregue'");
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pagamento='pix'"),1);
    const manual = (abertos=[]) => scalar("select chat_criar_pedido($1,$2,'[]','WhatsApp · Retirada pelo cliente · Pix',$3)",
      [pedido.cliente_id,JSON.stringify([{produto_id:cookie,quantidade:1,preco_unitario:10.90}]),abertos]);
    await assert.rejects(manual(), /pedido em andamento/);
    await assert.rejects(manual([null]), /pedido em andamento/);
    await db.query("update produtos set qtd_estoque=5 where id=$1",[cookie]);
    const vendaChat=await manual([site]);
    assert.equal(await estoque(),4);
    await assert.rejects(manual([site]),/pedido em andamento/);
    assert.equal(await scalar("select origem from pedidos where id=$1",[vendaChat]),"whatsapp");
    assert.equal((await indicadores()).pedidos,2);
    await db.query("update pedidos set observacoes='WhatsApp · Entrega a combinar com a equipe · Pix', pagamento_recebido=true where id=$1",[vendaChat]);
    assert.equal(await scalar("select logistica and pagamento is null from chat_pendencias where pedido_id=$1",[vendaChat]),true);
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pedido_id=$1",[vendaChat]),1);
    await db.exec("set role service_role; update chat_conversas set atendimento='equipe',nao_lidas=0");
    await receber("Alguém pode conferir?");
    await db.exec("set role authenticated; update chat_conversas set nao_lidas=0");
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pedido_id is null and conversa_id=$1",[conversa]),1);
    await db.exec("update chat_conversas set arquivada=true");
    assert.equal(await scalar("select count(*)::int from chat_pendencias where pedido_id is null"),0);
    await db.exec("set teste.usuario=''");
    assert.equal(await pendencias(),0);

    // Remarketing só sugere. Nem a consulta nem o registro do clique cria mensagens.
    const sugestoes = () => scalar("select count(*)::int from chat_oportunidades");
    const reservar = (chave, ref, chat) => scalar("select chat_registrar_abordagem($1,$2,'interesse',$3,$4,$5,null,null)",
      [chave,ref,chat,conta,crypto.randomUUID()]);
    await assert.rejects(reservar("5584985000100",cookie,conversa),/Acesso restrito/);
    await db.exec("set role anon");
    await assert.rejects(sugestoes(),/permission denied/);
    const regras = () => scalar("select count(*)::int from chat_remarketing_regras");
    await assert.rejects(regras(),/permission denied/);
    await assert.rejects(scalar("select count(*) from chat_remarketing_historico"),/permission denied/);
    await db.exec("set role service_role");
    const abrirChat = telefone => scalar("select chat_abrir($1,$2)",[conta,telefone]);
    const sinal = (chat,mensagem,horas=4) => scalar(`insert into chat_mensagens(numero_id,conversa_id,saida,estado,texto,criada_em)
      values ($1,$2,false,'recebida',$3,now()-$4*interval '1 hour') returning id`,[conta,chat,mensagem,horas]);
    const lead = await abrirChat("558498500100");
    const chave = "5584998500100";
    const ref = await sinal(lead,"Oi! Qual o valor?");
    await sinal(await abrirChat("5584998500101"),"Tem cookies?",1);
    await sinal(await abrirChat("5584998500102"),"Tem cookies?",800);
    const recusou = await abrirChat("5584998500103");
    await sinal(recusou,"Quero pedir");
    await sinal(recusou,"Parar!",3);
    const interno = await abrirChat("5584998500104");
    await sinal(interno,"Cardápio");
    await db.exec("insert into chat_destinos_internos(telefone) values ('558498500104')");
    const abandonou = await abrirChat("5584998500105");
    const pergunta = await sinal(abandonou,"Quero pedir",6);
    await db.query("update chat_conversas set agente_entrada=$1,agente_inicio=now() where id=$2",[pergunta,abandonou]);
    await db.query(`insert into chat_mensagens(numero_id,conversa_id,saida,estado,texto,resposta_agente_a,decisao_agente,proposta_agente,criada_em)
       values($1,$2,true,'lida','Resumo',$3,'continuar',$4,now()-interval '5 hours')`,[conta,abandonou,pergunta,JSON.stringify(proposta)]);
    const intencao = await abrirChat("5584998500107");
    await sinal(intencao,"Quero 2 de Nutella");
    const comprou = await scalar("insert into clientes(nome,telefone) values('Compra site','84998500108') returning id");
    await sinal(await abrirChat("558498500108"),"Quero 2 de Nutella");
    await db.query("insert into pedidos(cliente_id,status,origem) values($1,'entregue','site')",[comprou]);
    const fiel = await scalar("insert into clientes(nome,telefone) values('Cliente','84998500106') returning id");
    const compra = await scalar("insert into pedidos(cliente_id,status,data_pedido) values($1,'entregue',now()-interval '2 days') returning id",[fiel]);
    await db.query("update produtos set qtd_estoque=15 where id=$1",[cookie]);
    await db.query("insert into pedido_itens(pedido_id,produto_id,quantidade,preco_unitario) values($1,$2,9,10.9)",[compra,cookie]);
    await db.exec("set role authenticated");
    assert.equal(await sugestoes(),0);
    assert.equal(await regras(),0);
    assert.equal((await db.query("update chat_remarketing_regras set ativa=false returning motivo")).rows.length,0);
    await assert.rejects(db.query("insert into chat_remarketing(telefone,pausado) values($1,true)",[chave]),/row-level security/);
    await db.exec(`set teste.usuario='${membro}'`);
    const motivos = () => db.query("select motivo,faltam from chat_oportunidades where chave like '55849985001%' order by motivo");
    assert.deepEqual((await motivos()).rows,[
      {motivo:"compra",faltam:null},{motivo:"compra",faltam:null},{motivo:"fidelidade",faltam:1},{motivo:"interesse",faltam:null},
    ]);
    assert.equal(await regras(),3);
    await assert.rejects(db.query("delete from chat_remarketing_regras"),/permission denied/);
    await assert.rejects(db.query("insert into chat_remarketing_regras(motivo) values ('teste')"),/permission denied/);
    await assert.rejects(db.query("update chat_remarketing_regras set motivo='outro'"),/permission denied/);
    for (const dado of ["horas_inativas=0","dias_historico=1,horas_inativas=24","dias_recontato=0",
      "usar_agente=false,usar_cliente=false","termos=array[null]::varchar[]","max_faltam=2","mensagem='Oi {{faltam}}'","mensagem='{{telefone}}'"]) {
      await assert.rejects(db.query("update chat_remarketing_regras set "+dado+" where motivo='compra'"),/check constraint/);
    }
    // Varia cada tipo sem gravar envios e retorna às condições iniciais.
    await db.exec("begin; set role service_role");
    const especial = await abrirChat("5584998500109");
    await sinal(especial,"Tem pistaCHE + 50%?",36);
    const expresso = await abrirChat("5584998500110");
    await sinal(expresso,"Vou querer 2 cookies");
    await db.exec("set role authenticated");
    const motivoDe = async id => (await db.query("select motivo from chat_oportunidades where conversa_id=$1",[id])).rows[0]?.motivo;
    assert.equal(await motivoDe(expresso),"compra");
    assert.equal(await motivoDe(especial),undefined);
    await db.exec("update chat_remarketing_regras set ativa=false where motivo='compra'");
    assert.equal(await motivoDe(intencao),undefined);
    assert.equal(await motivoDe(expresso),undefined);
    await db.exec("update chat_remarketing_regras set ativa=true,usar_cliente=false where motivo='compra'");
    assert.equal(await motivoDe(intencao),undefined);
    assert.equal(await motivoDe(abandonou),"compra");
    await db.exec("update chat_remarketing_regras set usar_cliente=true,usar_agente=false where motivo='compra'");
    assert.equal(await motivoDe(intencao),"compra");
    assert.equal(await motivoDe(abandonou),"interesse");
    await db.exec("update chat_remarketing_regras set usar_cliente=false,usar_agente=false,termos=array['pistache + 50%','parar'],revisao=gen_random_uuid(),mensagem='Oi, {{nome}}! {{cardapio}}' where motivo='interesse'");
    assert.equal(await motivoDe(recusou),undefined);
    assert.equal(await motivoDe(lead),undefined);
    assert.equal(await motivoDe(especial),"interesse");
    assert.equal(await scalar("select o.revisao=r.revisao from chat_oportunidades o join chat_remarketing_regras r using(motivo) where o.conversa_id=$1",[especial]),true);
    await db.exec("update chat_remarketing_regras set horas_inativas=48 where motivo='interesse'");
    assert.equal(await motivoDe(especial),undefined);
    await db.exec("update chat_remarketing_regras set horas_inativas=2,dias_historico=1 where motivo='interesse'");
    assert.equal(await motivoDe(especial),undefined);
    await db.query("update pedido_itens set quantidade=7 where pedido_id=$1",[compra]);
    const faltam = async () => (await db.query("select faltam from chat_oportunidades where cliente_id=$1",[fiel])).rows[0]?.faltam;
    assert.equal(await faltam(),undefined);
    await db.exec("update chat_remarketing_regras set max_faltam=3,mensagem='Oi, {{nome}}! {{progresso}}' where motivo='fidelidade'");
    assert.equal(await faltam(),3);
    await db.exec("update chat_remarketing_regras set dias_historico=1 where motivo='fidelidade'");
    assert.equal(await faltam(),undefined);
    await db.exec("rollback; set role service_role");
    await sinal(intencao,"Não quero receber mais mensagens",3);
    await db.exec("set role authenticated");
    await db.query("insert into chat_remarketing(telefone,pausado) values ($1,true)",[chave]);
    assert.equal(await reservar(chave,ref,lead),false);
    assert.equal(await scalar("select pausado from chat_remarketing_historico where chave=$1",[chave]),true);
    await db.query("update chat_remarketing set pausado=false where telefone=$1",[chave]);
    assert.equal(await reservar(chave,ref,abandonou),false);
    assert.equal(await reservar(chave,pergunta,lead),false);
    const mensagens = () => scalar("select count(*)::int from chat_mensagens");
    const antes = await mensagens();
    assert.equal(await reservar(chave,ref,lead),true);
    assert.equal(await reservar(chave,ref,lead),false);
    assert.equal(await mensagens(),antes);
    assert.equal(await scalar("select motivo from chat_remarketing_historico where chave=$1",[chave]),"interesse");
    const contatoFiel = await scalar("select chat_telefone_br(telefone) from clientes where id=$1",[fiel]);
    await db.exec("set role service_role");
    const conversaFiel = await abrirChat(contatoFiel);
    await db.exec("set role authenticated");
    const registrarFiel = falta => scalar("select chat_registrar_abordagem($1,$2,'fidelidade',$3,$4,$5,$6,$7)",
      [contatoFiel,compra,conversaFiel,conta,crypto.randomUUID(),fiel,falta]);
    assert.equal(await registrarFiel(2),false);
    await db.query("insert into pedidos(cliente_id) values($1)",[fiel]);
    assert.equal(await registrarFiel(1),false);
    assert.deepEqual((await motivos()).rows,[{motivo:"compra",faltam:null}]);
    await db.exec("set role service_role");
    await sinal(abandonou,"Desisti",3);
    await db.exec("set role authenticated");
    assert.deepEqual((await motivos()).rows,[]);
    // Um contato recente ou a mesma referência nunca libera uma segunda abordagem.
    await db.query("update chat_remarketing set abordado_em=now()-interval '8 days' where telefone=$1",[chave]);
    assert.deepEqual((await motivos()).rows,[]);
    await db.query("update chat_remarketing set abordado_em=now()-interval '3 days' where telefone=$1",[chave]);
    await db.exec("set role service_role");
    await sinal(lead,"Me mostra o cardápio?",3);
    await db.exec("set role authenticated");
    assert.deepEqual((await motivos()).rows,[]);
    await db.exec("update chat_remarketing_regras set dias_recontato=2 where motivo='interesse'");
    assert.deepEqual((await motivos()).rows,[{motivo:"interesse",faltam:null}]);
    await db.exec("update chat_remarketing_regras set dias_recontato=7 where motivo='interesse'");
    await db.query("update chat_remarketing set abordado_em=now()-interval '8 days' where telefone=$1",[chave]);
    assert.deepEqual((await motivos()).rows,[{motivo:"interesse",faltam:null}]);
    await db.exec("set teste.usuario=''");
    assert.equal(await scalar("select count(*)::int from chat_remarketing_historico"),0);
  } finally {
    await db.close();
  }
});
