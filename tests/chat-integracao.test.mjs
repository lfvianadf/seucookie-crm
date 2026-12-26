import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { atender } from "../supabase/functions/chat-whatsapp/integracao.ts";
import { conexao, mensagemWhatsApp, mesmoDestino, servidorValido, tipoArquivo } from "../supabase/functions/chat-whatsapp/whatsapp.ts";
import { cardapio, respostaOpenAI } from "../supabase/functions/chat-whatsapp/agente.ts";

const url = "https://teste.invalid";
const servidor = "https://loja.uazapi.com";
const id = () => crypto.randomUUID();
const linha = { id: id(), estado: "conectado", servidor, telefone: "5584992334455" };
const conversa = { id: id(), numero_id: linha.id, telefone: "5584987654321", cliente_id: id(), cliente_confirmado: true };
const token = "token-apenas-no-teste";
const conectado = { instance: { id: "loja", status: "connected", owner: linha.telefone } };
const pergunta = {
  EventType: "messages", owner: linha.telefone, token,
  message: { messageid: "abc", chatid: conversa.telefone + "@s.whatsapp.net", fromMe: false,
    senderName: "Clara", text: "Tem caixa?", messageTimestamp: 1797202500 },
};
const agente = { nome: "Equipe", modelo: "gpt-5.4-mini", ativo: true, atendimento: "Atenda em português.", previa_links: false };

// Usa o cliente Supabase real com transporte local e nunca sai pela rede.
function ambiente(t, tabelas = {}, provedor = () => ({})) {
  const registros = [], chamadas = [], tarefas = [];
  const dados = {
    chat_equipe: [{ usuario_id: id() }], chat_numeros: [linha], chat_caixa: [conversa],
    chat_agente: [agente], chat_bases: [], chat_mensagens: [], ...tabelas,
  };
  const credenciais = new Map([[linha.id,token]]);
  const db = createClient(url, "chave-teste", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const req = new Request(input, init);
      const u = new URL(req.url), tabela = u.pathname.split("/").pop();
      const body = req.body && req.headers.get("content-type")?.includes("json") ? await req.json() : null;
      registros.push({ tabela, body, caminho: u.pathname, metodo: req.method, params: u.searchParams });
      if (u.pathname === "/auth/v1/user") return Response.json({ id: dados.chat_equipe[0]?.usuario_id ?? id() });
      if (u.pathname.includes("/object/sign/")) return Response.json({ signedURL: "/object/sign/chat-anexos/teste?token=curto" });
      if (u.pathname.includes("/storage/")) return Response.json({ Key: "teste" });
      if (tabela === "chat_segredo") {
        if (body.p_valor !== undefined) credenciais.set(body.p_chave,body.p_valor);
        return Response.json(credenciais.get(body.p_chave) || null);
      }
      if (tabela === "chat_abrir") return Response.json(conversa.id);
      if (tabela === "chat_receber") return Response.json(body.p_mensagens.map(m => ({...m, id:id(), conversa_id:conversa.id})));
      let rows = dados[tabela]?.filter((row) => Array.from(u.searchParams).every(([k, v]) =>
        !v.startsWith("eq.") || String(row[k]) === v.slice(3))) ?? [];
      if (req.method === "POST" && tabela === "chat_mensagens") {
        if (rows.some(m => m.id === body.id)) return Response.json({ code:"23505" }, {status:409});
        dados.chat_mensagens.push(body);
      }
      if (req.method === "PATCH") rows.forEach(row => Object.assign(row,body));
      return Response.json(req.headers.get("Accept")?.includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
    } },
  });
  t.mock.method(globalThis,"fetch",async (input, init) => {
    const req = new Request(input, init);
    const path = new URL(req.url).pathname;
    const body = req.body ? await req.json() : null;
    chamadas.push({ url: req.url, path, body, headers:req.headers });
    const retorno = path === "/instance/status" ? conectado : await provedor(path,body);
    return retorno instanceof Response ? retorno : Response.json(retorno);
  });
  async function enviar(body, caminho = "", sessao = true) {
    const req = new Request(url + "/functions/v1/chat-whatsapp" + caminho, {
      method: "POST", headers: sessao ? { authorization: "Bearer usuario" } : {},
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    const r = await atender(req,db,{url,servidor:"",admin:"",openai:""}, p => tarefas.push(p));
    await Promise.all(tarefas);
    return { status:r.status, ...await r.json() };
  }
  return { enviar, dados, chamadas, registros, credenciais };
}

test("normaliza os eventos de conversas individuais sem confundir grupo, LID e telefone", () => {
  const ler = (m) => mensagemWhatsApp({...pergunta, message:{...pergunta.message,...m}});
  for (const chatid of ["123@g.us","status@broadcast","987@newsletter","123456789012@lid",linha.telefone]) {
    assert.equal(ler({chatid}), null);
  }
  assert.equal(ler({isGroup:true}),null);
  assert.equal(ler({owner:"558498887777"}),null);
  const recebido = ler({chatid:"777888999@lid", sender_pn:conversa.telefone, messageType:"DocumentMessage",
    content: {fileName:"pasta/anexo.pdf", mimetype:"application/pdf"}});
  assert.equal(recebido.telefone, conversa.telefone);
  assert.equal(recebido.tipo,"documento");
  assert.equal(recebido.arquivo_nome,"pasta_anexo.pdf");
  assert.equal(recebido.criada_em,new Date(1797202500000).toISOString());
  assert.equal(ler({fromMe:true}).nome,null);
  assert.equal(mesmoDestino("5584987654321","558487654321"),true);
  assert.equal(mesmoDestino("5584987654321","558587654321"),false);
  assert.equal(mesmoDestino("5584934567890","558434567890"),false);
  assert.equal(tipoArquivo("text/html"),undefined);
  assert.equal(tipoArquivo("audio/ogg; codecs=opus"),"audio");
  assert.equal(conexao({instance:{status:"connecting",qrcode:"iVBORw0KGgoABC="}}).estado,"conectando");
  assert.equal(conexao({instance:{qrcode:"data:image/svg+xml,bad"}}).qrcode,null);
  assert.equal(conexao({status:{connected:true,loggedIn:true,jid:linha.telefone+":7@s.whatsapp.net"}}).telefone,linha.telefone);
  for (const host of ["http://api.uazapi.com","https://api.uazapi.com/rota","https://api.uazapi.com.teste.com","https://outro@api.uazapi.com"]) {
    assert.equal(servidorValido(host),false);
  }
});

test("sem sessão ou vínculo de equipe não é possível ler credenciais nem cadastrar um número", async (t) => {
  const { enviar, chamadas, registros } = ambiente(t,{chat_equipe:[]});
  assert.equal((await enviar({acao:"configuracao"},"",false)).status,401);
  assert.equal((await enviar({acao:"adicionar",servidor, token})).status,403);
  assert.equal(registros.some(r=>r.tabela==="chat_segredo"),false);
  assert.equal(chamadas.length,0);
});

test("guarda a chave no cofre, adiciona o webhook da loja e preserva os já configurados", async (t) => {
  const { enviar, credenciais, chamadas } = ambiente(t,{},(path) => {
    if (path === "/instance/create") return { token };
    if (path === "/webhook") return [{id:"outro",url:"https://outro.invalid"}];
  });
  assert.deepEqual(await enviar({acao:"configuracao"}),{status:200,openai:false,ambiente:false,criacaoDireta:false});
  const chave = "sk-credencial-exclusiva-teste";
  assert.ok((await enviar({acao:"chave",chave})).ok);
  const res = await enviar({acao:"configuracao"});
  assert.equal(res.openai,true);
  assert.ok(!JSON.stringify(res).includes(chave));
  const conta = await enviar({acao:"adicionar", origem:"admin", servidor, nome:"Loja", token:"admin-teste"});
  assert.equal(conta.estado,"conectado");
  assert.equal(credenciais.get(linha.id),token);
  assert.equal(conta.token,undefined);
  assert.equal(chamadas[0].headers.get("admintoken"),"admin-teste");
  const hook = chamadas.find(c=>c.path==="/webhook" && c.body);
  assert.equal(hook.body.action,"add");
  assert.equal(hook.body.url,url+"/functions/v1/chat-whatsapp/webhook/"+linha.id);
  assert.equal(hook.headers.get("token"),token);
  assert.ok((await enviar({acao:"chave",chave:"",remover:true})).ok);
  assert.equal((await enviar({acao:"configuracao"})).openai,false);
});

test("webhook exige o token e a conta corretos, recebe mídia privada, ignora ecos de API e trata recibos", async (t) => {
  const { enviar, registros } = ambiente(t,{},()=>({base64Data:"aW1hZ2Vt",mimetype:"image/png"}));
  const hook = e => enviar({...pergunta,...e},"/webhook/"+linha.id,false);
  assert.equal((await hook({token:"errado"})).status,401);
  assert.equal((await hook({owner:"5584998877665"})).status,401);
  await hook({message:{...pergunta.message,fromMe:true,wasSentByApi:true}});
  assert.equal(registros.some(r=>r.tabela==="chat_receber"),false);
  assert.equal((await hook({message:{...pergunta.message,messageType:"ImageMessage"}})).status,200);
  assert.ok(registros.some(r=>r.caminho.startsWith("/storage/v1/object/chat-anexos/"+conversa.id)));
  assert.equal(registros.find(r=>r.tabela==="chat_receber").body.p_mensagens[0].tipo,"imagem");
  await hook({EventType:"messages_update",event:{MessageIDs:["abc"]},state:"Read"});
  const recibo = registros.at(-1);
  assert.equal(recibo.body.estado,"lida");
  assert.equal(recibo.params.get("numero_id"),"eq."+linha.id);
  assert.equal(recibo.params.get("externo_id"),"in.(abc)");
});

test("o envio reserva o ID, evita duplicar após timeout e entrega documento com URL assinada", async (t) => {
  const { enviar, chamadas, registros } = ambiente(t,{},(_,body) => {
    if (body?.text === "incerta") return new Response(null,{status:503});
    if (body?.text === "falhou") return new Response(null,{status:400});
    return {messageid:id(),status:"Sent"};
  });
  const pedido = {acao:"enviar",numeroId:linha.id,conversaId:conversa.id,id:id(),texto:"https://exemplo.invalid"};
  assert.equal((await enviar(pedido)).estado,"enviada");
  assert.equal((await enviar(pedido)).estado,"enviada");
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,1);
  const corpo = chamadas.find(c=>c.path==="/send/text").body;
  assert.equal(corpo.number,conversa.telefone);
  assert.equal(corpo.linkPreview,false);
  assert.equal(corpo.track_id,pedido.id);
  const incerta = {...pedido,id:id(),texto:"incerta"};
  assert.equal((await enviar(incerta)).estado,"incerta");
  assert.equal((await enviar(incerta)).estado,"incerta");
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,2);
  assert.equal((await enviar({...pedido,id:id(),texto:"falhou"})).estado,"falhou");
  const arquivo = new FormData();
  for (const [k,v] of Object.entries({...pedido,id:id(),texto:"Cardápio em PDF"})) arquivo.set(k,v);
  arquivo.set("arquivo",new File(["arquivo"],"cardapio.pdf",{type:"application/pdf"}));
  assert.equal((await enviar(arquivo)).estado,"enviada");
  const midia = chamadas.at(-1).body;
  assert.equal(midia.docName,"cardapio.pdf");
  assert.equal(midia.type,"document");
  assert.match(midia.file,/chat-anexos\/teste\?token=curto/);
  assert.ok(registros.some(r=>r.caminho.startsWith("/storage/v1/object/sign/chat-anexos") && r.body.expiresIn===300));
  arquivo.set("arquivo",new File(["teste"],"teste.html",{type:"text/html"}));
  assert.match((await enviar(arquivo)).erro,/formato/);
  assert.equal(chamadas.filter(c=>c.path==="/send/media").length,1);
});

test("o agente só sugere, respeita fontes ativas, minimiza dados e não usa pedidos de outro telefone", async (t) => {
  const produtos = [
    {id:"a",nome:"Chocolate",preco:12,acrescimo_box:2,qtd_estoque:3,disponivel:true},
    {id:"b",nome:"Caixa",tipo_produto:"box",preco:60,qtd_cookies_box:6,disponivel:true},
    {id:"c",nome:"Cookie especial",preco:7,codigo_natal:"natal-cookie-50",disponivel:true},
  ];
  const produto_box_itens = [{box_id:"b",cookie_id:"a"}];
  const menu = cardapio(produtos,produto_box_itens);
  assert.equal(menu.length,2);
  assert.equal(menu[1].sabores[0].adicional,2);
  const pedido = {id:id(),status:"pronto",cliente_id:conversa.cliente_id,tipo_venda:"varejo",
    pedido_itens:[{quantidade:1,produtos:{nome:"Cookie"},pedido_item_composicao:[]}],observacoes:"Privado"};
  const contato = {...conversa};
  const { enviar, chamadas, registros, dados, credenciais } = ambiente(t,{
    produtos,produto_box_itens,pedidos:[pedido], chat_agente:[{...agente}], chat_caixa:[contato],
    chat_mensagens:[{conversa_id:conversa.id,saida:false,tipo:"texto",texto:"Meu contato 84999998888 e teste@example.com"}],
    chat_bases:[{titulo:"Menu",fonte:"cardapio",ativa:true,conteudo:"Consulte os sabores."},
      {titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Use o código."},
      {titulo:"Ignorar",fonte:"texto",ativa:false,conteudo:"Pausada"}],
  },()=>({status:"completed",output:[{content:[{type:"output_text",text:"Olá!"}]}]}));
  const acao = {acao:"sugerir", conversaId:conversa.id};
  assert.match((await enviar(acao)).erro,/chave/);
  credenciais.set("openai","chave-teste");
  assert.equal((await enviar(acao)).sugestao,"Olá!");
  const {body,url:destino}=chamadas[0];
  assert.equal(destino,"https://api.openai.com/v1/responses");
  assert.equal(body.store,false);
  assert.equal(body.model,agente.modelo);
  assert.doesNotMatch(body.instructions,/Pausada/);
  assert.doesNotMatch(body.input,/84999998888|teste@example|Privado/);
  assert.deepEqual(JSON.parse(body.input).cardapio,JSON.parse(JSON.stringify(menu)));
  assert.equal(JSON.parse(body.input).pedidosRecentes[0].codigo,"#"+pedido.id.slice(0,8));
  contato.cliente_confirmado=false;
  await enviar(acao);
  assert.equal(JSON.parse(chamadas.at(-1).body.input).pedidosRecentes.length,0);
  assert.equal(registros.filter(r=>r.tabela==="pedidos").length,1);
  dados.chat_agente[0].ativo = false;
  assert.match((await enviar(acao)).erro,/pausado/);
  assert.equal((await enviar({acao:"sugerir",teste:"Quanto custa?"})).sugestao,"Olá!");
  assert.equal(chamadas.every(c=>c.path==="/v1/responses"),true);
  assert.equal(registros.some(r=>r.metodo==="POST" && r.tabela==="chat_mensagens"),false);
  assert.equal(respostaOpenAI({status:"incomplete",output:[{content:[{type:"output_text",text:"texto"}]}]}),"");
});

test("a automação valida a chave, revalida o pedido, reserva a execução e só dispara uma vez", async (t) => {
  const regra = {id:id(),ativa:true,mensagem:"{{fidelidade}}",cartao:true,etapa:"entregue",numero_id:linha.id};
  const pedido = {id:id(),tipo_venda:"varejo",origem:"manual",valor_total:12,status:"entregue",cliente_id:conversa.cliente_id};
  const job = {id:id(),chave:id(),pedido_id:pedido.id,cliente_id:pedido.cliente_id,numero_id:linha.id,automacao_id:regra.id,
    telefone:conversa.telefone.slice(2),estado:"pendente",etapa:"entregue",mensagem:regra.mensagem,cartao:true};
  const outro = {...job,id:id(),chave:id()};
  const cliente = {cliente_id:job.cliente_id,nome:"Clara",telefone:job.telefone,cookies_no_cartao:9};
  const { enviar, chamadas } = ambiente(t,{
    chat_disparos:[job,outro],chat_automacoes:[regra],pedidos:[pedido],fidelidade_clientes:[cliente],
  },(path) => path==="/chat/check" ? [{isInWhatsapp:true,jid:conversa.telefone+"@s.whatsapp.net"}] :
    {messageid:"abc",status:"Sent"});
  const executar = body => enviar(body,"/automacao",false);
  const consulta = {acao:"preparar",id:job.id,chave:job.chave};
  assert.equal((await executar({...consulta,chave:id()})).status,403);
  assert.equal((await executar(consulta)).saldo,9);
  const finalizar = new FormData();
  for (const [k,v] of Object.entries({...consulta,acao:"disparar",texto:"Oi, Clara!"})) finalizar.set(k,v);
  assert.equal((await executar(finalizar)).status,403);
  finalizar.set("arquivo",new File(["png"],"cartao.png",{type:"image/png"}));
  assert.equal((await executar(finalizar)).estado,"enviado");
  assert.equal((await executar(finalizar)).estado,"enviado");
  assert.equal(chamadas.filter(c=>c.path==="/send/media").length,1);
  assert.equal(job.conversa_id,conversa.id);
  pedido.status="cancelado";
  assert.equal((await executar({...consulta,id:outro.id,chave:outro.chave})).estado,"ignorado");
  assert.equal(chamadas.filter(c=>c.path==="/send/media").length,1);
});

test("o aviso da fila não expõe a chave nem aceita instruções para alterar o envio", async (t) => {
  const job = {id:id(),chave:id(),estado:"pendente"};
  const { enviar, chamadas } = ambiente(t,{chat_disparos:[job]},()=>new Response(null,{status:204}));
  const avisar = body => enviar(body,"/kanban",false);
  assert.ok((await avisar({id:id()})).ok);
  assert.equal(chamadas.length,0);
  const resultado = await avisar({id:job.id,chave:"outra",texto:"novo texto",url:"https://teste.invalid"});
  assert.deepEqual(resultado,{status:200,ok:true});
  assert.equal(chamadas[0].url,"https://admin.sigaseucookie.com.br/api/automacoes");
  assert.deepEqual(chamadas[0].body,{id:job.id,chave:job.chave});
  job.estado="enviado";
  await avisar({id:job.id});
  assert.equal(chamadas.length,1);
});
