import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { atender } from "../supabase/functions/chat-whatsapp/integracao.ts";
import { conexao, mensagemWhatsApp, mesmoDestino, servidorValido, tipoArquivo } from "../supabase/functions/chat-whatsapp/whatsapp.ts";
import { cardapio, respostaOpenAI } from "../supabase/functions/chat-whatsapp/agente.ts";
import { comandoChat, filtrarAtalhos, personalizarAtalho } from "../src/lib/atalhos-chat.ts";

const url = "https://teste.invalid";
const servidor = "https://loja.uazapi.com";
const id = () => crypto.randomUUID();
const linha = { id: id(), estado: "conectado", servidor, instancia:"loja", telefone: "5584992334455" };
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
function ambiente(t, tabelas = {}, provedor = () => ({}), status = conectado) {
  const registros = [], chamadas = [], tarefas = [];
  const dados = {
    chat_equipe: [{ usuario_id: id(), gerencia_integracoes: true }], chat_numeros: [linha], chat_caixa: [conversa],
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
      if (tabela === "chat_openai_configurada") return Response.json(Boolean(credenciais.get("openai")));
      if (tabela === "chat_segredo") {
        if (body.p_valor !== undefined) credenciais.set(body.p_chave,body.p_valor);
        return Response.json(credenciais.get(body.p_chave) || null);
      }
      if (tabela === "chat_abrir") return Response.json(conversa.id);
      if (tabela === "chat_passar_agente") {
        const fila = dados.chat_conversas?.find(c => c.id === body.p_conversa && c.numero_id === body.p_numero);
        const ultima = dados.chat_mensagens.find(m => m.conversa_id === fila?.id);
        if (!fila || fila.atendimento !== body.p_atendimento || fila.agente_desde || ultima?.id !== body.p_mensagem)
          return Response.json({code:"P0001"},{status:400});
        const entrada = ultima.saida || ultima.importada ? null : ultima.id;
        Object.assign(fila, { atendimento: "aguardando", agente_desde: ultima.criada_em,
          agente_entrada: entrada, agente_inicio: entrada ? new Date().toISOString() : null });
        return Response.json(entrada);
      }
      if (tabela === "chat_criar_convite") return Response.json("12345678-aaaa-4444-8fff-222222222222");
      if (tabela === "chat_cadastrar") return Response.json(body.p_token === "12345678-aaaa-4444-8fff-222222222222");
      if (tabela === "chat_receber") {
        const novas = body.p_mensagens.filter(m => !dados.chat_mensagens.some(r => r.externo_id === m.externo_id))
          .map(m => ({...m, id:id(), conversa_id:conversa.id, importada: body.p_historico}));
        dados.chat_mensagens.unshift(...novas);
        const fila = dados.chat_conversas?.[0];
        if (fila?.atendimento === "novo" && novas.length) Object.assign(fila, {
          atendimento:"aguardando", agente_entrada:novas[0].id, agente_inicio:novas[0].criada_em,
        });
        return Response.json(novas);
      }
      let rows = dados[tabela]?.filter((row) => Array.from(u.searchParams).every(([k, v]) =>
        v === "is.null" ? row[k] == null : v === "not.is.null" ? row[k] != null :
        !v.startsWith("eq.") || String(row[k]) === v.slice(3))) ?? [];
      if (req.method === "POST" && tabela === "chat_mensagens") {
        if (rows.some(m => m.id === body.id)) return Response.json({ code:"23505" }, {status:409});
        if (body.resposta_agente_a && dados.chat_conversas[0].agente_entrada !== body.resposta_agente_a)
          return Response.json({ code:"P0001" }, {status:400});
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
    const retorno = path === "/instance/status" ? status : await provedor(path,body);
    return retorno instanceof Response ? retorno : Response.json(retorno);
  });
  async function enviar(body, caminho = "", sessao = true, origem) {
    const req = new Request(url + "/functions/v1/chat-whatsapp" + caminho, {
      method: "POST", headers: { ...(sessao && {authorization: "Bearer usuario"}), ...(origem && {origin:origem}) },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
    const r = await atender(req,db,{url,servidor:"",admin:"",openai:""}, p => tarefas.push(p));
    await Promise.all(tarefas);
    return { status:r.status, ...await r.json() };
  }
  return { enviar, dados, chamadas, registros, credenciais, db };
}

test("normaliza os eventos de conversas individuais sem confundir grupo, LID e telefone", () => {
  const ler = (m) => mensagemWhatsApp({...pergunta, message:{...pergunta.message,...m}});
  for (const chatid of ["123@g.us","status@broadcast","987@newsletter","123456789012@lid",linha.telefone]) {
    assert.equal(ler({chatid}), null);
  }
  assert.equal(ler({isGroup:true}),null);
  for (const messageType of ["ProtocolMessage","ReactionMessage","reaction","editedMessage","senderKeyDistributionMessage"])
    assert.equal(ler({messageType}),null);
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
  assert.equal((await enviar({acao:"listarInstancias",servidor,token},"",false)).status,401);
  assert.equal((await enviar({acao:"listarInstancias",servidor,token})).status,403);
  assert.equal((await enviar({acao:"adicionar",servidor, token})).status,403);
  assert.equal(registros.some(r=>r.tabela==="chat_segredo"),false);
  assert.equal(chamadas.length,0);
});

test("a tela não lê o segredo e o atendente sem gestão não configura chaves nem pareia números", async (t) => {
  const { enviar, registros, chamadas, credenciais } = ambiente(t,{chat_equipe:[{usuario_id:id(),gerencia_integracoes:false}]});
  const chave = "sk-exemplo-privado-apenas-para-teste";
  credenciais.set("openai",chave);
  const config = await enviar({acao:"configuracao"});
  assert.deepEqual(config,{status:200,openai:true,ambiente:false,criacaoDireta:false,gerencia:false});
  for (const acao of ["chave","listarInstancias","adicionar","conectar","desconectar","removerAcesso","status","sincronizar"]) {
    const res = await enviar({acao,numeroId:linha.id,chave,token,servidor,remover:true,gerencia:true});
    assert.deepEqual(res,{status:403});
  }
  assert.equal(credenciais.get("openai"),chave);
  assert.equal(registros.some(r=>r.tabela==="chat_segredo"),false);
  assert.equal(chamadas.length,0);
});

test("configuração rejeita outras origens, não permite cache nem compartilha chaves entre provedores", async (t) => {
  const { db, enviar, chamadas, registros } = ambiente(t);
  const origem = "https://admin.sigaseucookie.com.br";
  const chave = "sk-exemplo-privado-apenas-para-teste";
  for (const outra of ["null","http://admin.sigaseucookie.com.br",origem+".teste.invalid","https://outro.invalid"]) {
    assert.deepEqual(await enviar({acao:"chave",chave},"",true,outra),{status:403});
  }
  assert.equal(registros.length,0);
  const r = await atender(new Request(url,{method:"OPTIONS",headers:{origin:origem}}),db,{url},()=>{});
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),origem);
  assert.equal(r.headers.get("Cache-Control"),"no-store");
  const res = await enviar({acao:"adicionar",origem:"instancia",nome:"Vendas",servidor,token:chave},"",true,origem);
  assert.ok(res.erro);
  assert.ok(!JSON.stringify(res).includes(chave));
  assert.equal(chamadas.length,0);
  assert.deepEqual(await enviar({acao:"chave",chave},"",true,origem),{status:200,ok:true});
  assert.ok((await enviar({acao:"configuracao"})).openai);
  const usos=registros.filter(r=>JSON.stringify(r.body)?.includes(chave));
  assert.equal(usos.length,1);
  assert.equal(usos[0].tabela,"chat_segredo");
  assert.equal(usos[0].metodo,"POST");
  assert.equal(registros.filter(r=>r.tabela==="chat_segredo").length,1);
});

test("guarda a chave no cofre, adiciona o webhook da loja e preserva os já configurados", async (t) => {
  const { enviar, credenciais, chamadas } = ambiente(t,{},(path) => {
    if (path === "/instance/create") return { token };
    if (path === "/webhook") return [{id:"outro",url:"https://outro.invalid"}];
  });
  assert.deepEqual(await enviar({acao:"configuracao"}),{status:200,openai:false,ambiente:false,criacaoDireta:false,gerencia:true});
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

test("a instância UAZAPI já conectada usa apenas o token da linha e atualiza só seu webhook", async (t) => {
  const destino = url + "/functions/v1/chat-whatsapp/webhook/" + linha.id;
  const { enviar, credenciais, chamadas } = ambiente(t,{},path => {
    if (path === "/webhook") return [{id:"outro", url:"https://outro.invalid"}, {id:"do-crm",url:destino}];
    throw new Error("Requisição inesperada " + path);
  });
  const novaCredencial = "token-da-instancia-rotacionado";
  const conta = await enviar({acao:"adicionar", origem:"instancia", nome:"Vendas", servidor:servidor+"/", token:`token: "${novaCredencial}"`});
  assert.equal(conta.estado,"conectado");
  assert.equal(conta.telefone,linha.telefone);
  assert.equal(conta.qrcode,null);
  assert.equal(credenciais.get(linha.id),novaCredencial);
  assert.ok(!JSON.stringify(conta).includes(novaCredencial));
  assert.ok(chamadas.every(c=>c.headers.get("token")===novaCredencial && !c.headers.has("admintoken")));
  const alteracoes = chamadas.filter(c=>c.body);
  assert.equal(alteracoes.length,1);
  assert.equal(alteracoes[0].path,"/webhook");
  assert.equal(alteracoes[0].body.action,"update");
  assert.equal(alteracoes[0].body.id,"do-crm");
  assert.equal(alteracoes[0].body.url,destino);
});

test("a busca administrativa lista apenas dados de identificação e guarda só o token da linha confirmada", async t => {
  const admin = "admin-ficticio";
  const lista = [
    {id:"outro",name:"Ateliê",token:"outra-credencial",status:"disconnected",profileName:"privado"},
    {...conectado.instance,name:"Loja",token:"token-escolhido",qrcode:"codigo",openai_apikey:"sk-privado"},
  ];
  const {enviar, chamadas, registros, credenciais} = ambiente(t,{},path => path === "/instance/all" ? lista : []);
  const acesso = {servidor:servidor+"/",token:"admintoken: "+admin};
  const busca = await enviar({acao:"listarInstancias", ...acesso});
  assert.deepEqual(busca,{status:200, instancias:[
    {id:"outro",nome:"Ateliê",estado:"desconectado",final:null},
    {id:"loja",nome:"Loja",estado:"conectado",final:linha.telefone.slice(-4)},
  ]});
  assert.deepEqual(chamadas.map(c=>c.path),["/instance/all"]);
  assert.ok(registros.every(r=>r.metodo==="GET"));
  const conta = await enviar({acao:"adicionar",origem:"buscar",instanciaId:"loja",final:busca.instancias[1].final,nome:"Principal",...acesso});
  assert.equal(conta.estado,"conectado");
  assert.equal(credenciais.get(linha.id),"token-escolhido");
  assert.equal(chamadas.filter(c=>c.path==="/instance/all").length,2);
  assert.ok(chamadas.every(c=>c.path==="/instance/all"
    ? c.headers.get("admintoken")===admin && !c.headers.has("token") && !c.body
    : c.headers.get("token")==="token-escolhido" && !c.headers.has("admintoken")));
  assert.ok(chamadas.every(c=>c.url===servidor+c.path && c.path!=="/instance/create"));
  assert.deepEqual(chamadas.filter(c=>c.body).map(c=>c.path),["/webhook"]);
  assert.equal(registros.some(r=>JSON.stringify(r).includes(admin)),false);
  assert.deepEqual(registros.filter(r=>JSON.stringify(r).includes("token-escolhido")).map(r=>r.tabela),["chat_segredo"]);
  assert.ok(!JSON.stringify(conta).includes("token"));
});

test("uma credencial recusada indica qual token revisar sem reaproveitá-lo nem expor o erro do provedor", async t => {
  const recusa = status => Response.json({error:"proibido "+token},{status});
  const {enviar, chamadas, registros} = ambiente(t,{},()=>recusa(403),recusa(401));
  const acesso = {servidor,token};
  const linha = await enviar({acao:"adicionar",origem:"instancia",nome:"Vendas",...acesso});
  const lista = await enviar({acao:"listarInstancias",...acesso});
  assert.match(linha.erro,/token da instância/);
  assert.match(lista.erro,/admin token/);
  assert.ok(!JSON.stringify([linha,lista]).includes(token));
  assert.deepEqual(chamadas.map(c=>c.path),["/instance/status","/instance/all"]);
  assert.ok(registros.every(r=>r.metodo==="GET"));
});

test("confirmação exige seleção explícita e uma instância inequívoca com o mesmo ID na UAZAPI", async t => {
  const acesso = {servidor,token:"admin-ficticio"};
  let lista = [{id:"trocada",token}];
  const {enviar,chamadas,registros} = ambiente(t,{},()=>lista);
  const conectar = instanciaId => enviar({acao:"adicionar",origem:"buscar",nome:"Loja",instanciaId,...acesso});
  for (const dados of [{token:"'sk-exemplo'"},{token:"token: credencial"},{servidor:"http://loja.uazapi.com"},
    {servidor:servidor+".invalid"}, {servidor:servidor+"/instance/all"}, {token:""}])
    assert.ok((await enviar({acao:"listarInstancias",...acesso,...dados})).erro);
  assert.ok((await conectar("")).erro);
  assert.ok((await enviar({acao:"adicionar",origem:"instancia",nome:"Vendas",servidor,token:"admintoken: teste"})).erro);
  assert.equal(chamadas.length,0);
  assert.ok((await conectar("ausente")).erro);
  assert.ok((await conectar("trocada")).erro);
  lista = [lista[0],lista[0]];
  assert.ok((await conectar("trocada")).erro);
  lista = [{...conectado.instance,token}];
  assert.ok((await conectar("loja")).erro);
  for (const valor of [[],null,{},[{id:"loja",token:acesso.token}],[{id:"loja"}],[{id:"loja",name:token,token}]]) {
    lista = valor;
    const res = await enviar({acao:"listarInstancias",...acesso});
    assert.ok(res.erro && !JSON.stringify(res).includes(token));
  }
  assert.equal(chamadas.filter(c=>c.path==="/instance/status").length,1);
  assert.ok(chamadas.every(c=>!c.body));
  assert.ok(registros.every(r=>r.metodo==="GET"));
});

test("troca de telefone ou de instância preserva o histórico, a credencial e o webhook anteriores", async t => {
  const {enviar, chamadas, registros, credenciais, dados} = ambiente(t, {chat_numeros:[{...linha,telefone:"5584991112233"}]});
  const adicionar = () => enviar({acao:"adicionar",origem:"instancia",nome:"Principal",servidor,token:"novo-token-teste"});
  assert.match((await adicionar()).erro,/outro telefone/);
  dados.chat_numeros = [{...linha,instancia:"anterior"}];
  assert.match((await adicionar()).erro,/outra instância/);
  assert.equal(credenciais.get(linha.id),token);
  assert.deepEqual(chamadas.map(c=>c.path),["/instance/status","/instance/status"]);
  assert.ok(registros.every(r=>r.metodo==="GET"));
});

test("remover o acesso limpa o token mesmo sem o provedor e nunca encerra a sessão do WhatsApp", async (t) => {
  const destino = url + "/functions/v1/chat-whatsapp/webhook/" + linha.id;
  let offline = false;
  const { enviar, chamadas, credenciais } = ambiente(t,{},() => offline ? new Response(null,{status:503}) :
    [{id:"outra",url:"https://outro.invalid"}, {id:"crm",url:destino}]);
  const remover = () => enviar({acao:"removerAcesso",numeroId:linha.id});
  assert.equal((await remover()).webhookRemovido,true);
  assert.equal(credenciais.get(linha.id),"");
  assert.deepEqual(chamadas.filter(c=>c.body).map(c=>c.body),[{action:"delete",id:"crm"}]);
  credenciais.set(linha.id,token);
  offline = true;
  assert.equal((await remover()).webhookRemovido,false);
  assert.equal(credenciais.get(linha.id),"");
  assert.ok(chamadas.every(c=>c.path==="/webhook"));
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
  assert.equal(corpo.delay,0);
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

test("fila rastreia o envio sem confundir aceite com entrega, sem reenviar em caso de dúvida", async t => {
  const original = globalThis.setTimeout;
  t.mock.method(globalThis,"setTimeout",(fn,ms,...args)=>original(fn,[12000,35000].includes(ms)?0:ms,...args));
  const mensagem = {fromMe:true,track_source:"seucookie",chatid:conversa.telefone+"@s.whatsapp.net"};
  let resultado = "Delivered";
  const {enviar,chamadas,dados} = ambiente(t,{},(path,body)=>{
    if (path==="/message/find") return {messages:[{...mensagem,track_id:body.track_id,messageid:"wa-"+body.track_id,status:resultado}]};
    return {status:"Queued",messageid:"wa-"+body.track_id};
  });
  const acao = {acao:"enviar",numeroId:linha.id,conversaId:conversa.id,id:id(),texto:"Oi!",fila:"sim"};
  assert.equal((await enviar(acao)).estado,"enviando");
  assert.equal(dados.chat_mensagens[0].estado,"entregue");
  assert.equal(chamadas.find(c=>c.path==="/send/text").body.async,true);
  assert.equal(chamadas.find(c=>c.path==="/message/find").body.track_id,acao.id);
  assert.equal((await enviar(acao)).estado,"entregue");
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,1);
  resultado="Failed";
  await enviar({...acao,id:id()});
  assert.equal(dados.chat_mensagens[1].estado,"falhou");
  resultado="Sent";
  mensagem.chatid="5584998897766@s.whatsapp.net";
  const pendente = {...acao,id:id()};
  await enviar(pendente);
  assert.equal(dados.chat_mensagens[2].estado,"incerta");
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,3);
  await enviar({...pergunta,message:{...mensagem,chatid:conversa.telefone+"@s.whatsapp.net",track_id:pendente.id,status:"Sent",
    messageid:"wa-"+pendente.id}},"/webhook/"+linha.id,false);
  assert.equal(dados.chat_mensagens[2].estado,"enviada");
  assert.equal(dados.chat_mensagens.length,3);
});

test("o modo sugestão respeita fontes ativas, minimiza dados e não usa pedidos de outro telefone", async (t) => {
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

test("a barra procura ações e mensagens com acentos sem alterar URLs ou perder o rascunho", () => {
  const opcoes = [{codigo:"cartao",titulo:"Cartão fidelidade"},{codigo:"oi",titulo:"Saudação"}];
  assert.equal(comandoChat("https://www.sigaseucookie.com.br/"),null);
  assert.equal(comandoChat("dia 10/10"),null);
  assert.deepEqual(comandoChat("Até já! /Cartão"),{antes:"Até já! ",busca:"cartao"});
  assert.equal(filtrarAtalhos(opcoes,comandoChat("/sauda").busca)[0].codigo,"oi");
  assert.equal(filtrarAtalhos(opcoes,comandoChat("/").busca).length,2);
  assert.equal(personalizarAtalho("Oi, {{nome}}!", "Ana Clara"),"Oi, Ana!");
  assert.equal(personalizarAtalho("Oi, {{nome}}!", null),"Oi!");
});

test("o primeiro texto recebe uma resposta com repasse, só o status autorizado e os atalhos liberados", async (t) => {
  const fila = {id:conversa.id, numero_id:linha.id, arquivada:false, atendimento:"novo"};
  const pedido = { id:"abcde123-aaaa-4444-8fff-222222222222",status:"pronto",cliente_id:conversa.cliente_id,
    tipo_venda:"varejo",valor_total:300,observacoes:"interno" };
  const repasse = "A equipe segue por aqui.";
  const {enviar,credenciais,chamadas,dados,registros} = ambiente(t,{
    chat_agente:[{...agente,automatico:true,repasse,modelo:"gpt-6-luna"}],chat_conversas:[fila],
    chat_bases:[{titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Consultar status."}],
    chat_atalhos:[{agente:true,titulo:"Menu",mensagem:"https://www.sigaseucookie.com.br/"},
      {agente:false,titulo:"Interno",mensagem:"Não compartilhar"}],
    pedidos:[pedido,{...pedido,id:id(),status:"cancelado"}],
  },path => path==="/v1/responses" ? {status:"completed",output:[{content:[{type:"output_text",text:"Seu pedido está pronto."}]}]} :
    {messageid:"WA-ENVIO",status:"Sent"});
  credenciais.set("openai","credencial-teste");
  const hook = (messageid, extras={}) => enviar({...pergunta,message:{...pergunta.message,messageid,
    text:"Pedido #ABCDE123",messageTimestamp: Date.now(),...extras}},"/webhook/"+linha.id,false);
  assert.equal((await hook("WA-ENTRADA")).status,200);
  const [openai,,whatsapp] = chamadas;
  assert.equal(openai.body.model,"gpt-6-luna");
  assert.equal(openai.body.reasoning.effort,"low");
  assert.doesNotMatch(openai.body.input,/Não compartilhar|cancelado|interno|valor_total/);
  assert.deepEqual(JSON.parse(openai.body.input).pedidosRecentes,[{codigo:"#abcde123",status:"pronto"}]);
  assert.equal(JSON.parse(openai.body.input).respostasDaLoja.length,1);
  assert.match(openai.body.instructions,/única resposta automática/);
  assert.equal(whatsapp.path,"/send/text");
  assert.equal(whatsapp.body.text,"Seu pedido está pronto.\n\n"+repasse);
  assert.equal(whatsapp.body.number,conversa.telefone);
  assert.equal(dados.chat_mensagens[1].resposta_agente_a,dados.chat_mensagens[0].id);
  assert.equal(dados.chat_mensagens[1].estado,"enviada");
  assert.equal(registros.find(r=>r.tabela==="chat_mensagens" && r.metodo==="GET").params.get("importada"),"eq.false");
  await hook("WA-ENTRADA");
  await hook("WA-ECO",{fromMe:true,wasSentByApi:true});
  await hook("WA-TELEFONE",{fromMe:true});
  await hook("WA-RETORNO");
  assert.equal(chamadas.length,3);
});

test("falha da OpenAI e tomada humana durante a geração não disparam WhatsApp", async t => {
  const fila = {id:conversa.id, numero_id:linha.id, arquivada:false, atendimento:"novo"};
  let tomou = false;
  const {enviar,credenciais,chamadas} = ambiente(t,{
    chat_agente:[{...agente,automatico:true,repasse:"A equipe vai atender."}],chat_conversas:[fila],
  },path => {
    if (!tomou) return new Response(null,{status:429});
    if (path === "/v1/responses") Object.assign(fila,{atendimento:"equipe",agente_entrada:null});
    return {status:"completed",output:[{content:[{type:"output_text",text:"Oi!"}]}]};
  });
  credenciais.set("openai","credencial-teste");
  const entrada = () => enviar({...pergunta,message:{...pergunta.message,messageid:id(),messageTimestamp:Date.now()}},
    "/webhook/"+linha.id,false);
  await entrada();
  assert.equal(fila.atendimento,"aguardando");
  assert.match(fila.aviso_repasse,/Limite/);
  assert.equal(fila.agente_entrada,null);
  tomou=true;
  fila.atendimento="novo";
  await entrada();
  assert.equal(fila.atendimento,"equipe");
  assert.equal(chamadas.filter(r=>r.path.startsWith("/send")).length,0);
});

test("após configurar a chave, a equipe pode retomar apenas a entrada pendente e sem duplicar o envio", async t => {
  const ultima = {id:id(),conversa_id:conversa.id,numero_id:linha.id,estado:"recebida",texto:"Estão abertos?",
    criada_em:"2026-12-22T20:00:00Z",saida:false,importada:false,tipo:"texto"};
  const fila = {id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"aguardando",ultima_em:ultima.criada_em,
    agente_entrada:null,aviso_repasse:"Sem chave."};
  const {enviar,credenciais,chamadas,registros} = ambiente(t,{
    chat_agente:[{...agente,automatico:true,repasse:"A equipe vai atender."}],
    chat_conversas:[fila],chat_mensagens:[ultima],
  },path=>path==="/v1/responses"?{status:"completed",output:[{content:[{type:"output_text",text:"Vou conferir!"}]}]}:
    {messageid:"WA-REPOSTA",status:"Sent"});
  const acao = {acao:"retomarAgente",numeroId:linha.id,conversaId:conversa.id,mensagemId:ultima.id};
  assert.equal((await enviar(acao,"",false)).status,401);
  assert.ok((await enviar({...acao,mensagemId:id()})).erro);
  fila.atendimento="equipe";
  assert.ok((await enviar(acao)).erro);
  fila.atendimento="aguardando";
  assert.match((await enviar(acao)).erro,/chave/);
  credenciais.set("openai","credencial-teste");
  assert.equal((await enviar(acao)).ok,true);
  assert.ok((await enviar(acao)).erro);
  assert.equal(fila.aviso_repasse,null);
  assert.equal(chamadas.filter(r=>r.path==="/send/text").length,1);
  assert.equal(chamadas.at(-1).body.text,"Vou conferir!\n\nA equipe vai atender.");
  assert.ok(registros.some(r=>r.tabela==="chat_mensagens" && r.params.get("criada_em")==="gte."+ultima.criada_em));
  assert.ok(registros.some(r=>r.tabela==="chat_mensagens" && r.body?.resposta_agente_a===ultima.id));
});

const respostaModelo = (valor) => ({status:"completed",output:[{content:[{type:"output_text",text:JSON.stringify(valor)}]}]});
const nota = { interesse:"Caixa de presente", pedido:"6 cookies", valor:"R$ 54,90", pendencia:"Escolher os sabores" };

test("passar após a resposta da equipe espera a próxima entrada sem enviar nada", async t => {
  const fila = {id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"equipe"};
  const ultima = {id:id(),conversa_id:conversa.id,criada_em:new Date().toISOString(),saida:true,estado:"enviada"};
  const {enviar,credenciais,chamadas,dados} = ambiente(t,{chat_conversas:[fila],chat_mensagens:[ultima],
    chat_agente:[{...agente,ativo:false,automatico:false}]});
  const acao = {acao:"passarAgente",numeroId:linha.id,conversaId:fila.id,mensagemId:ultima.id,atendimento:"equipe"};
  assert.equal((await enviar(acao,"",false)).status,401);
  assert.match((await enviar(acao)).erro,/pausado/);
  dados.chat_agente[0].ativo = true;
  assert.match((await enviar(acao)).erro,/chave/);
  credenciais.set("openai","teste");
  assert.match((await enviar({...acao,mensagemId:id()})).erro,/mudou/);
  assert.equal((await enviar(acao)).respondeu,false);
  assert.equal(fila.agente_entrada,null);
  assert.ok(fila.agente_desde);
  assert.match((await enviar(acao)).erro,/mudou/);
  assert.equal(chamadas.length,0);
  await enviar({acao:"chave",remover:true});
  assert.equal(fila.agente_desde,null);
  assert.match(fila.aviso_repasse,/chave/);
});

test("a transferência explícita permite diálogo contínuo e mantém a nota fora do WhatsApp", async t => {
  const fila = {id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"equipe"};
  const ultima = {id:id(),numero_id:linha.id,conversa_id:conversa.id,criada_em:new Date().toISOString(),
    saida:false,via_kanban:false,importada:false,estado:"recebida",texto:"A caixa com 6 sai por R$ 54,90?"};
  const {enviar,credenciais,chamadas,dados,registros} = ambiente(t,{chat_conversas:[fila],chat_mensagens:[ultima],
    chat_agente:[{...agente,automatico:false,notas_internas:true,repasse:"Agora é com a equipe."}]},path =>
    path==="/v1/responses" ? respostaModelo({acao:"continuar",resposta:"Quais sabores prefere?",nota}) :
      {messageid:"WA-RESPOSTA",status:"Sent"});
  credenciais.set("openai","teste");
  const acao = {acao:"passarAgente",numeroId:linha.id,conversaId:fila.id,mensagemId:ultima.id,atendimento:"equipe"};
  assert.equal((await enviar(acao)).respondeu,true);
  const [modelo,,whatsapp] = chamadas;
  assert.equal(modelo.body.text.format.type,"json_schema");
  assert.equal(modelo.body.text.format.strict,true);
  assert.ok(modelo.body.text.format.schema.required.includes("nota"));
  assert.equal(modelo.body.store,false);
  assert.equal(whatsapp.body.text,"Quais sabores prefere?");
  assert.doesNotMatch(JSON.stringify(whatsapp.body),/Caixa de presente|Escolher os sabores|nota_agente|equipe/);
  const reserva = dados.chat_mensagens.at(-1);
  assert.deepEqual(reserva.nota_agente,nota);
  assert.equal(reserva.decisao_agente,"continuar");
  assert.equal(reserva.resposta_agente_a,ultima.id);
  assert.ok(registros.some(r=>r.tabela==="chat_mensagens" && r.params.get("via_kanban")==="eq.false"));
  assert.ok((await enviar(acao)).erro);
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,1);
});

test("simulação separa nota e resposta, limita valores e devolve assuntos sensíveis à equipe", async t => {
  const repasse = "Vou chamar a equipe.";
  let modelo = {acao:"conferir",resposta:"A equipe vai verificar o horário.",nota};
  const {enviar,credenciais,chamadas,dados} = ambiente(t,{chat_agente:[{...agente,automatico:true,notas_internas:true,repasse}]},
    () => respostaModelo(modelo));
  credenciais.set("openai","teste");
  const simular = teste => enviar({acao:"sugerir",simularContinuo:true,teste});
  assert.equal((await simular("quero um atendente")).decisao,"humano");
  assert.equal((await simular("Já paguei")).decisao,"pedido");
  assert.equal(chamadas.length,0);
  const r = await simular("Estão abertos?");
  assert.equal(r.decisao,"conferir");
  assert.equal(r.sugestao,modelo.resposta+"\n\n"+repasse);
  assert.equal(r.nota.valor,"");
  modelo = {acao:"continuar",resposta:"A caixa sai a partir de R$ 39,90.",nota:{...nota,valor:""}};
  assert.equal((await simular("Quanto custa?")).nota.valor,"A partir de R$ 39,90 (loja)");
  assert.equal((await simular("Meu orçamento é R$ 80,00.")).nota.valor,"R$ 80,00 (orçamento do cliente) · A partir de R$ 39,90 (loja)");
  modelo.resposta = "Temos opções de R$ 39,90 e R$ 59,90.";
  assert.equal((await simular("Quais as opções?")).nota.valor,"");
  modelo.resposta = "Pague R$ 9,90 em https://site-inventado.invalid";
  const bloqueada = await simular("Quanto custa?");
  assert.equal(bloqueada.nota.valor,"");
  assert.equal(bloqueada.sugestao,repasse);
  modelo = {resposta:"A caixa com quatro cookies tem preço inicial de R$ 39,90.",nota};
  const unica = await enviar({acao:"sugerir",teste:"Meu orçamento é R$ 80,00. Qual o preço inicial da caixa?"});
  assert.deepEqual(chamadas.at(-1).body.text.format.schema.required,["resposta","nota"]);
  assert.equal(unica.nota.valor,"R$ 80,00 (orçamento do cliente) · A partir de R$ 39,90 (loja)");
  assert.equal(unica.sugestao,modelo.resposta+"\n\n"+repasse);
  assert.notEqual(unica.decisao,"continuar");
  dados.chat_agente[0].notas_internas=false;
  modelo = {acao:"continuar",resposta:"Temos essa opção.",nota};
  const semNota = await simular("Quero uma caixa");
  assert.equal(semNota.decisao,"continuar");
  assert.equal(semNota.nota,undefined);
  assert.equal(chamadas.at(-1).body.text.format.schema.required.includes("nota"),false);
  modelo = {acao:"acao-invalida",resposta:"Não enviar",nota};
  assert.equal((await simular("oi")).sugestao,repasse);
  assert.ok(chamadas.every(c=>c.path==="/v1/responses"));
  assert.equal(dados.chat_mensagens.length,0);
});

test("resumo solicitado pela equipe é privado, independe do WhatsApp e respeita o controle das notas", async t => {
  const m = {id:id(),conversa_id:conversa.id,via_kanban:false,saida:false,estado:"recebida",
    texto:"Quero a caixa de R$ 54,90. Meu contato é 84999992222 e meu e-mail é exemplo@exemplo.com"};
  const {enviar,credenciais,chamadas,dados,registros} = ambiente(t,{
    chat_mensagens:[m],chat_agente:[{...agente,notas_internas:true}]},()=>respostaModelo(nota));
  credenciais.set("openai","teste");
  const acao = {acao:"gerarNota",conversaId:conversa.id,mensagemId:m.id};
  assert.equal((await enviar(acao,"",false)).status,401);
  assert.ok((await enviar({...acao,mensagemId:id()})).erro);
  assert.equal(chamadas.length,0);
  assert.ok((await enviar(acao)).ok);
  assert.deepEqual(m.nota_agente,nota);
  assert.equal(chamadas.length,1);
  assert.equal(chamadas[0].path,"/v1/responses");
  assert.doesNotMatch(chamadas[0].body.input,/exemplo|84999992222|cliente_id|nota_agente/);
  assert.ok(registros.filter(r=>r.metodo==="PATCH").every(r=>Object.keys(r.body).join()==="nota_agente"));
  dados.chat_agente[0].notas_internas=false;
  assert.match((await enviar(acao)).erro,/notas/);
  assert.equal(chamadas.length,1);
});

test("o cadastro público só valida convites individuais e o agente não recebe o link privado", async t => {
  const {enviar,credenciais,chamadas,registros,dados}=ambiente(t,{},() =>
    ({status:"completed",output:[{content:[{type:"output_text",text:"Tudo certo!"}]}]}));
  const pedido={acao:"convite",conversaId:conversa.id};
  assert.equal((await enviar(pedido,"",false)).status,401);
  const {convite}=await enviar(pedido);
  const publico = body=>enviar(body,"/cadastro",false);
  assert.equal((await publico({acao:"adicionar",convite})).ok,false);
  assert.equal(registros.some(r=>r.tabela==="chat_cadastrar"),false);
  assert.deepEqual(await publico({nome:"Ana Costa",telefone:"84999990001",convite}),{status:200,ok:true});
  const link = "https://admin.sigaseucookie.com.br/cadastro#"+convite;
  dados.chat_mensagens.push({conversa_id:conversa.id,saida:true,texto:link,tipo:"texto"});
  credenciais.set("openai","credencial-teste");
  await enviar({acao:"sugerir",conversaId:conversa.id});
  assert.ok(!chamadas[0].body.input.includes(convite));
  assert.match(chamadas[0].body.input,/link de cadastro/);
  dados.chat_agente=[{...agente,automatico:true,repasse:"A equipe segue por aqui."}];
  assert.equal((await enviar({acao:"sugerir",teste:"Quero um atendente"})).sugestao,"A equipe segue por aqui.");
  assert.equal(chamadas.length,1);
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
