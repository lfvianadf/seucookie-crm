import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { atender } from "../supabase/functions/chat-whatsapp/integracao.ts";
import { conexao, fotoWhatsApp, mensagemWhatsApp, mesmoDestino, nomeContato, servidorValido, tipoArquivo } from "../supabase/functions/chat-whatsapp/whatsapp.ts";
import { cardapio } from "../supabase/functions/chat-whatsapp/cardapio.ts";
import { prepararVenda } from "../supabase/functions/chat-whatsapp/venda.ts";
import { respostaOpenAI } from "../supabase/functions/chat-whatsapp/agente.ts";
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
  const temporizador = globalThis.setTimeout;
  if (!tabelas.testarSilencio) t.mock.method(globalThis,"setTimeout",(fn,ms,...args) =>
    temporizador(fn,ms===10000 ? 1 : ms,...args));
  const dados = {
    chat_equipe: [{ usuario_id: id(), gerencia_integracoes: true }], chat_numeros: [linha], chat_caixa: [conversa],
    chat_agente: [agente], chat_bases: [], chat_mensagens: [], ...tabelas,
  };
  for (const m of dados.chat_mensagens) m.via_kanban ??= false;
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
      if (tabela === "chat_resumo_site") return Response.json(dados.site || null);
      if (tabela === "chat_pix") return Response.json({nome:"Recebedor",final:"1234"});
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
      if (tabela === "chat_confirmar_pedido") {
        if (dados.recusarPedido) return Response.json({ code: "P0202" }, { status: 400 });
        return Response.json("Pedido #abcdef12 registrado!");
      }
      if (tabela === "chat_criar_convite") return Response.json("12345678-aaaa-4444-8fff-222222222222");
      if (tabela === "chat_cadastrar") return Response.json(body.p_token === "12345678-aaaa-4444-8fff-222222222222");
      if (tabela === "chat_revisar_mensagem") {
        const m = dados.chat_mensagens.find(m => m.externo_id===body.p_externo && m.numero_id===body.p_numero &&
          m.saida===body.p_saida && (!body.p_conversa || body.p_conversa===m.conversa_id));
        if (!m) return Response.json(null);
        if (!m.apagada_em) Object.assign(m,body.p_apagar ? {apagada_em:body.p_instante, texto:"Mensagem apagada"} :
          {editada_em:body.p_instante, texto:body.p_texto});
        return Response.json({...m,anexo:m.apagada_em?m.arquivo:null});
      }
      if (tabela === "chat_receber") {
        const novas = body.p_mensagens.filter(m => !dados.chat_mensagens.some(r => r.externo_id === m.externo_id))
          .map(m => ({...m, id:id(), conversa_id:conversa.id, via_kanban:false, importada: body.p_historico}));
        dados.chat_mensagens.unshift(...novas);
        if (novas[0]?.saida && dados.chat_conversas?.[0]) Object.assign(dados.chat_conversas[0],{atendimento:"equipe",agente_desde:null,agente_entrada:null});
        const fila = dados.chat_conversas?.[0];
        if (fila && (fila.atendimento === "novo" || fila.agente_desde) && novas.length && !novas[0].saida && !body.p_historico) Object.assign(fila, {
          atendimento:"aguardando", agente_entrada:novas[0].id, agente_inicio:novas[0].criada_em, agente_desde:fila.agente_desde || novas[0].criada_em,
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
        if (body.resposta_agente_a) Object.assign(dados.chat_conversas[0], {
          agente_entrada:null, agente_inicio:null, aviso_repasse:null,
          ...(body.decisao_agente !== "continuar" && { agente_desde:null }),
        });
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
  assert.equal((await enviar({acao:"configuracao",comPix:true})).pix,undefined);
  for (const acao of ["chave","pix","listarInstancias","adicionar","conectar","desconectar","removerAcesso","status","sincronizar"]) {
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

test("o rascunho da equipe respeita fontes ativas, minimiza dados e não usa pedidos de outro telefone", async (t) => {
  const produtos = [
    {id:"a",nome:"Chocolate",tipo_produto:"cookie",preco:12,acrescimo_box:2,qtd_estoque:3,disponivel:true},
    {id:"b",nome:"Caixa",tipo_produto:"box",preco:60,qtd_cookies_box:6,disponivel:true},
    {id:"c",nome:"Cookie especial",preco:7,codigo_natal:"natal-cookie-50",disponivel:true},
  ];
  const produto_box_itens = [{box_id:"b",cookie_id:"a"}];
  const menu = cardapio(produtos,produto_box_itens);
  assert.equal(menu.length,2);
  assert.equal(menu[0].adicional,2);
  assert.equal(menu[1].disponivel,false);
  assert.deepEqual(menu[1].sabores,["Chocolate"]);
  const pedido = {id:id(),status:"pronto",cliente_id:conversa.cliente_id,tipo_venda:"varejo",
    pedido_itens:[{quantidade:1,produtos:{nome:"Cookie"},pedido_item_composicao:[]}],observacoes:"Privado"};
  const contato = {...conversa};
  const { enviar, chamadas, registros, dados, credenciais } = ambiente(t,{
    produtos:[...produtos.map(p => ({...p,arquivado:false})), {...produtos[0],id:"d",nome:"Fora do cardápio",arquivado:true}],
    produto_box_itens,pedidos:[pedido], chat_agente:[{...agente}], chat_caixa:[contato],
    chat_mensagens:[{conversa_id:conversa.id,saida:false,tipo:"texto",texto:"Meu contato 84999998888 e teste@example.com"}],
    chat_bases:[{titulo:"Menu",fonte:"cardapio",ativa:true,conteudo:"Consulte os sabores."},
      {titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Use os últimos pedidos."},
      {titulo:"Ignorar",fonte:"texto",ativa:false,conteudo:"Pausada"}],
  },(_,body)=>body.text ? respostaModelo({acao:"continuar",resposta:"Olá!"}) : ({status:"completed",output:[{content:[{type:"output_text",text:"Olá!"}]}]}));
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
  const vitrine = JSON.parse(body.input).cardapio;
  assert.equal(vitrine.length,2);
  assert.equal(vitrine[0].nome,"Chocolate");
  assert.equal(vitrine[1].disponivel,false);
  assert.equal(vitrine[0].id,undefined);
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

test("o primeiro texto recebe uma resposta sem repasse, só o status autorizado e os atalhos liberados", async (t) => {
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
  },path => path==="/v1/responses" ? respostaModelo({acao:"continuar",resposta:"Seu pedido está pronto."}) :
    {messageid:"WA-ENVIO",status:"Sent"});
  credenciais.set("openai","credencial-teste");
  const hook = (messageid, extras={}) => enviar({...pergunta,message:{...pergunta.message,messageid,
    text:"Pedido #ABCDE123",messageTimestamp: Date.now(),...extras}},"/webhook/"+linha.id,false);
  assert.equal((await hook("WA-ENTRADA")).status,200);
  const [openai,,whatsapp] = chamadas;
  assert.equal(openai.body.model,"gpt-6-luna");
  assert.equal(openai.body.reasoning.effort,"low");
  assert.doesNotMatch(openai.body.input,/Não compartilhar|cancelado|interno|valor_total/);
  assert.deepEqual(JSON.parse(openai.body.input).pedidosRecentes,[{codigo:"#abcde123",status:"pronto",total:300,itens:[]}]);
  assert.equal(JSON.parse(openai.body.input).respostasDaLoja.length,1);
  assert.match(openai.body.instructions,/fecha pedidos/);
  assert.equal(whatsapp.path,"/send/text");
  assert.equal(whatsapp.body.text,"Seu pedido está pronto.");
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

test("falha da OpenAI encaminha à equipe uma vez e a tomada humana impede a resposta", async t => {
  const fila = {id:conversa.id, numero_id:linha.id, arquivada:false, atendimento:"novo"};
  let tomou = false;
  const {enviar,credenciais,chamadas} = ambiente(t,{
    chat_agente:[{...agente,automatico:true,repasse:"A equipe vai atender."}],chat_conversas:[fila],
  },path => {
    if (path === "/send/text") return {messageid:"WA-REPASSE",status:"Sent"};
    if (!tomou) return new Response(null,{status:429});
    if (path === "/v1/responses") Object.assign(fila,{atendimento:"equipe",agente_entrada:null});
    return {status:"completed",output:[{content:[{type:"output_text",text:"Oi!"}]}]};
  });
  credenciais.set("openai","credencial-teste");
  const entrada = () => enviar({...pergunta,message:{...pergunta.message,messageid:id(),messageTimestamp:Date.now()}},
    "/webhook/"+linha.id,false);
  await entrada();
  assert.equal(fila.atendimento,"aguardando");
  assert.equal(chamadas.at(-1).body.text,"A equipe vai atender.");
  assert.equal(fila.agente_entrada,null);
  tomou=true;
  fila.atendimento="novo";
  await entrada();
  assert.equal(fila.atendimento,"equipe");
  assert.equal(chamadas.filter(r=>r.path.startsWith("/send")).length,1);
});

test("após configurar a chave, a equipe pode retomar apenas a entrada pendente e sem duplicar o envio", async t => {
  const ultima = {id:id(),conversa_id:conversa.id,numero_id:linha.id,estado:"recebida",texto:"Estão abertos?",
    criada_em:"2026-12-22T20:00:00Z",saida:false,importada:false,tipo:"texto"};
  const fila = {id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"aguardando",ultima_em:ultima.criada_em,
    agente_entrada:null,aviso_repasse:"Sem chave."};
  const {enviar,credenciais,chamadas,registros} = ambiente(t,{
    chat_agente:[{...agente,automatico:true,repasse:"A equipe vai atender."}],
    chat_conversas:[fila],chat_mensagens:[ultima],
  },path=>path==="/v1/responses"?respostaModelo({acao:"continuar",resposta:"Vou conferir!"}):
    {messageid:"WA-REPOSTA",status:"Sent"});
  const acao = {acao:"passarAgente",numeroId:linha.id,conversaId:conversa.id,mensagemId:ultima.id,atendimento:"aguardando"};
  assert.equal((await enviar(acao,"",false)).status,401);
  assert.ok((await enviar({...acao,mensagemId:id()})).erro);
  fila.atendimento="equipe";
  assert.ok((await enviar(acao)).erro);
  fila.atendimento="aguardando";
  assert.match((await enviar(acao)).erro,/chave/);
  credenciais.set("openai","credencial-teste");
  assert.equal((await enviar(acao)).respondeu,true);
  assert.ok((await enviar(acao)).erro);
  assert.equal(fila.aviso_repasse,null);
  assert.equal(chamadas.filter(r=>r.path==="/send/text").length,1);
  assert.equal(chamadas.at(-1).body.text,"Vou conferir!");
  assert.ok(registros.some(r=>r.tabela==="chat_mensagens" && r.params.get("criada_em")?.startsWith("gte.") && r.params.get("saida")===null));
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
  const simular = teste => enviar({acao:"sugerir",teste});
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
  modelo = {acao:"continuar",resposta:"A caixa com quatro cookies tem preço inicial de R$ 39,90.",nota};
  const unica = await enviar({acao:"sugerir",teste:"Meu orçamento é R$ 80,00. Qual o preço inicial da caixa?"});
  assert.deepEqual(chamadas.at(-1).body.text.format.schema.required,["resposta","acao","carrinho","nota"]);
  assert.equal(unica.nota.valor,"R$ 80,00 (orçamento do cliente) · A partir de R$ 39,90 (loja)");
  assert.equal(unica.sugestao,modelo.resposta);
  assert.equal(unica.decisao,"continuar");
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
  dados.chat_mensagens.push({conversa_id:conversa.id,saida:true,via_kanban:false,texto:link,tipo:"texto"});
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

const linhaVenda = { id:id(), nome:"Nutella", arquivado:false,disponivel:true,preco:10.9,acrescimo_box:0,qtd_estoque:5,tipo_produto:"cookie",canal:"varejo" };
const montarPedido = {pagamento:"pix",nome:"Marina",recebimento:"retirada",itens:[{nome:"Nutella",quantidade:2,sabores:[]}]};

test("resumo calcula grupos de caixas, soma avulsos, exige nome e nunca usa preço do modelo", () => {
  const caixa = {id:id(),nome:"Combo",tipo_produto:"box",preco:20,qtd_cookies_box:2,disponivel:true};
  const menu = cardapio([{...linhaVenda,acrescimo_box:1.99},caixa,{...linhaVenda,id:id(),nome:"Oreo",qtd_estoque:0}],
    [{box_id:caixa.id,cookie_id:linhaVenda.id}]);
  const conferir = (alteracoes={}) => prepararVenda({...montarPedido,...alteracoes},menu,null,"Sou Marina","Rua O Marizal, 1762, Lagoa Nova");
  assert.equal(conferir({itens:[{...montarPedido.itens[0],preco:1}]}).proposta.total,2180);
  assert.match(conferir({nome:"inventado"}).pergunta,/Rua O Marizal.*nome/);
  assert.ok(conferir({recebimento:"uber_loja"}).pendencia);
  assert.match(conferir({recebimento:"indefinido"}).pergunta,/Uber/);
  const combo={nome:"Combo",quantidade:2,sabores:[{nome:"Nutella",quantidade:2}]};
  assert.match(conferir({itens:[{...combo,sabores:[]}]}).pergunta,/2 cookies/);
  assert.match(conferir({itens:[{nome:"Oreo",quantidade:1}]}).pergunta,/indisponível.*Nutella/);
  assert.equal(conferir({itens:[combo]}).proposta.total,4796);
  assert.equal(conferir({itens:[combo,...montarPedido.itens]}).proposta,undefined);
});

test("simulação conversa até o aceite sem venda e a IA não pode declarar uma venda sozinha",async t=>{
  let resposta={acao:"continuar",resposta:"",carrinho:montarPedido};
  const {enviar,registros,chamadas,credenciais,dados}=ambiente(t,{
    chat_agente:[{...agente,repasse:"Vou chamar a equipe.",notas_internas:true}],
    produtos:[linhaVenda],chat_bases:[{fonte:"retirada",ativa:true,conteudo:"Rua O Marizal, 1762, Lagoa Nova"},{titulo:"Menu",conteudo:"Preços",fonte:"cardapio",ativa:true}],
  },()=>respostaModelo(resposta));
  credenciais.set("openai","chave-teste");
  const simular=(teste,historicoTeste=[])=>enviar({acao:"sugerir",teste,historicoTeste});
  const historico=[{autor:"cliente",texto:"Sou Marina, vou retirar os dois de Nutella e pagar via Pix"}];
  const r=await simular("Quero fechar o pedido",historico);
  assert.match(r.sugestao,/2× Nutella.*21,80/);
  assert.match(r.sugestao,/confirmo/);
  assert.equal(r.decisao,"continuar");
  assert.equal(r.proposta,undefined);
  assert.equal(r.nota.valor,"R$ 21,80");
  const pix=await simular("Confirmo",[...historico,{autor:"loja",texto:r.sugestao}]);
  assert.equal(pix.simulouPedido,true);
  assert.equal(pix.decisao,"continuar");
  assert.match(pix.sugestao,/chave Pix.*preparo.*extrato/);
  assert.equal(chamadas.length,1);
  assert.equal(JSON.parse(chamadas[0].body.input).historico.length,2);
  assert.ok(!JSON.stringify(chamadas).includes(linhaVenda.id));
  resposta={acao:"continuar",resposta:"",carrinho:{...montarPedido,pagamento:"cartao"}};
  const resumo=await simular("Vou retirar em nome de Marina e pagar com cartão");
  const link=await simular("Confirmo",[{autor:"loja",texto:resumo.sugestao}]);
  assert.equal(link.simulouPedido,true);
  assert.equal(link.decisao,"pedido");
  assert.match(link.sugestao,/preparo.*link do cartão/);
  assert.ok(!registros.some(r=>r.tabela==="chat_pix"));
  assert.equal(chamadas.length,2);
  resposta={acao:"continuar",resposta:"Seu pedido foi confirmado!"};
  assert.equal((await simular("Já registrou?")).sugestao,"Vou chamar a equipe.");
  resposta={acao:"continuar",resposta:"O cardápio está em https://www.sigaseucookie.com.br/#cardapio"};
  assert.match((await simular("Me manda o link?")).sugestao,/https:/);
  assert.equal((await simular("Tenho alergia a leite")).decisao,"conferir");
  assert.equal(dados.chat_mensagens.length,0);
  assert.ok(!registros.some(r=>["chat_confirmar_pedido","pedidos","clientes"].includes(r.tabela)));
});

test("só o webhook após um resumo do agente pode reservar a venda e enviar o código retornado pelo banco",async t=>{
  const proposta={id:id(),conversa_id:conversa.id,saida:true,estado:"entregue",proposta_agente:{},tipo:"texto",
    texto:"Confira a compra",criada_em:new Date(Date.now()-6000).toISOString(),importada:false};
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"novo",agente_desde:proposta.criada_em};
  const {enviar,registros,chamadas,credenciais,dados}=ambiente(t,{
    chat_agente:[{...agente,repasse:"Vou chamar a equipe."}],chat_mensagens:[proposta],chat_conversas:[fila],
    chat_bases:[{titulo:"Menu",conteudo:"Preços",fonte:"cardapio",ativa:true}],
  },path=>path==="/send/text"?{messageid:id(),status:"Sent"}:respostaModelo({acao:"continuar",resposta:"Vamos escolher?"}));
  credenciais.set("openai","chave-teste");
  const receber=()=>enviar({...pergunta,message:{...pergunta.message,messageid:id(),text:"Confirmo",messageTimestamp:Date.now()}},
    "/webhook/"+linha.id,false);
  await receber();
  const rpc=registros.find(r=>r.tabela==="chat_confirmar_pedido");
  assert.equal(rpc.body.p_proposta,proposta.id);
  assert.equal(chamadas.at(-1).body.text,"Pedido #abcdef12 registrado!");
  assert.equal(chamadas.some(c=>c.path==="/v1/responses"),false);
  dados.recusarPedido=true;
  dados.chat_mensagens=[proposta];
  fila.atendimento="novo";
  await receber();
  assert.match(chamadas.at(-1).body.text,/disponibilidade mudou.*[\s\S]+Vou chamar a equipe/);
  assert.equal(dados.chat_mensagens.at(-1).decisao_agente,"pedido");
});

test("quatro mensagens em sequência reiniciam os dez segundos, preservam o histórico e geram uma resposta",async t=>{
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"novo"};
  const contexto={id:id(),conversa_id:conversa.id,saida:true,estado:"enviada",tipo:"texto",criada_em:new Date(Date.now()-90000).toISOString(),importada:false,texto:"Quais sabores?"};
  const {enviar,chamadas,credenciais} = ambiente(t,{testarSilencio:true,chat_conversas:[fila],chat_mensagens:[contexto],
    chat_agente:[{...agente,repasse:"Vou passar para a equipe."}],
  },path=>path==="/send/text"?{messageid:id(),status:"Sent"}:respostaModelo({acao:"continuar",resposta:"São dois de Nutella, certo?"}));
  credenciais.set("openai","teste");
  const aguardando=[];
  const real = globalThis.setTimeout;
  t.mock.method(globalThis,"setTimeout",(fn,ms,...args)=>{
    if (ms===10_000) return aguardando.push(fn);
    return real(fn,ms,...args);
  });
  const proximas=[];
  const falas=["Oi!","Quero 2 de Nutella","retirada","Pix"];
  for (const text of falas) {
    proximas.push(enviar({...pergunta,message:{...pergunta.message,messageid:id(),text,messageTimestamp:Date.now()}},
      "/webhook/"+linha.id,false));
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(aguardando.length,4);
  for (let i=0;i<3;i++) aguardando[i]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(chamadas.length,0);
  aguardando[3]();
  await Promise.all(proximas);
  assert.equal(chamadas.filter(c=>c.path==="/v1/responses").length,1);
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,1);
  const h=JSON.parse(chamadas[0].body.input).historico;
  assert.deepEqual(h.map(x=>x.texto),[contexto.texto,...falas]);
});
test("o resumo reaproveita um pedido conferido do site sem consultar o preço ou a quantidade do carrinho da IA",()=>{
  const site={id:id(),total:2180,itens:[{nome:"Nutella",produto:id(),quantidade:2,preco:1090,composicao:[]}]};
  const r=prepararVenda({...montarPedido,itens:[{nome:"Outro",quantidade:90}]},[],id(),"retirada e Pix","Rua O Marizal, 1762, Lagoa Nova",site);
  assert.equal(r.proposta.pedido_site,site.id);
  assert.match(r.resumo,/Pedido do site #/);
  assert.match(r.resumo,/2× Nutella.*21,80/);
  assert.match(r.resumo,/Rua O Marizal, 1762, Lagoa Nova/);
  assert.doesNotMatch(r.resumo,/Outro/);
});

test("o agente recupera os dois de Nutella após um repasse e informa o endereço ao escolher retirada",async t=>{
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"aguardando"};
  const mensagens=["Quero 2 de Nutella", "Você prefere entrega ou retirada?", "retirada"].map((texto,i)=>({
    id:id(),conversa_id:conversa.id,saida:i===1,estado:i===1?"entregue":"recebida",texto,tipo:"texto",importada:false,
    criada_em:new Date(Date.now()-(5-i)*60000).toISOString(),
  })).reverse();
  const {enviar,credenciais,chamadas,registros}=ambiente(t,{
    chat_agente:[{...agente,repasse:"Vou chamar a equipe."}],chat_mensagens:mensagens,chat_conversas:[fila],
    produtos:[linhaVenda],chat_bases:[{fonte:"retirada",ativa:true,conteudo:"Rua O Marizal, 1762, Lagoa Nova"},{titulo:"Menu",conteudo:"Preços",fonte:"cardapio",ativa:true}],
  },p=>p==="/v1/responses"?respostaModelo({acao:"continuar",resposta:"",carrinho:{...montarPedido,pagamento:"indefinido"}}):
    {messageid:id(),status:"Sent"});
  credenciais.set("openai","chave-teste");
  const r=await enviar({acao:"passarAgente",numeroId:linha.id,conversaId:conversa.id,mensagemId:mensagens[0].id,atendimento:"aguardando"});
  assert.equal(r.respondeu,true);
  assert.deepEqual(JSON.parse(chamadas[0].body.input).historico.map(m=>m.texto),["Quero 2 de Nutella","Você prefere entrega ou retirada?","retirada"]);
  assert.match(chamadas.at(-1).body.text,/Rua O Marizal, 1762, Lagoa Nova.*Pix ou cartão/);
  assert.ok(registros.every(r=>r.tabela!=="chat_confirmar_pedido"));
});

test("distingue consulta sobre o site de compra existente e não revela a venda a outro número",async t=>{
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"novo"};
  const pedido={id:"afede001-aaaa-4444-8fff-222222222222",tipo_venda:"varejo",cliente_id:conversa.cliente_id,origem:"site",status:"novo"};
  const {enviar,credenciais,chamadas,dados,registros}=ambiente(t,{
    chat_conversas:[fila],chat_agente:[{...agente,repasse:"Vou chamar a equipe."}],
    pedidos:[pedido],site:{id:pedido.id,total:2180,itens:[{nome:"Nutella",produto:linhaVenda.id,quantidade:2,preco:1090,composicao:[]}]},
    chat_bases:[{fonte:"retirada",ativa:true,conteudo:"Rua O Marizal, 1762, Lagoa Nova"},
      {titulo:"Menu",conteudo:"Preços",fonte:"cardapio",ativa:true},{titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Use os últimos pedidos."}],
  },(p,b)=>p==="/v1/responses"?respostaModelo({acao:"continuar",resposta:"Confira o cardápio.",carrinho:JSON.parse(b.input).pedidoDoSite?{...montarPedido,itens:[]}:null}):
    {messageid:id(),status:"Sent"});
  credenciais.set("openai","chave-teste");
  async function receber(text) {
    dados.chat_mensagens=[];
    Object.assign(fila,{atendimento:"novo",agente_entrada:null});
    await enviar({...pergunta,message:{...pergunta.message,messageid:id(),text,messageTimestamp:Date.now()}},"/webhook/"+linha.id,false);
    return chamadas.at(-1).body.text;
  }
  assert.equal(await receber("Como faço um pedido no site?"),"Confira o cardápio.");
  assert.match(await receber("Eu fiz um pedido pelo site"),/2× Nutella.*21,80/);
  assert.equal(await receber("Fiz um pedido pelo site e quero um atendente"),"Vou chamar a equipe.");
  const texto="Oi! Fiz o pedido #afede001 pelo site e queria combinar o pagamento e a entrega ou retirada. Vou retirar e pagar por Pix.";
  assert.match(await receber(texto),/Pedido do site #afede001[\s\S]*2× Nutella.*21,80/);
  assert.equal(dados.chat_mensagens.at(-1).proposta_agente.pedido_site,pedido.id);
  dados.chat_caixa=[{...conversa,cliente_confirmado:false}];
  assert.equal(await receber(texto),"Vou chamar a equipe.");
  assert.equal(await receber("Queria combinar a retirada ou entrega do meu pedido"),"Vou chamar a equipe.");
  assert.equal(registros.filter(r=>r.tabela==="chat_resumo_site").length,3);
  assert.equal(registros.filter(r=>r.tabela==="chat_confirmar_pedido").length,0);
  assert.ok(registros.filter(r=>r.tabela==="pedidos").every(r=>r.params.get("limit")==="5" && r.params.get("cliente_id")==="eq."+conversa.cliente_id));
});

test("identifica a compra pelos sabores ou pelo valor entre pedidos recentes, sem pedir código",async t=>{
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"novo"};
  const venda=(nome,total)=>({id:id(),cliente_id:conversa.cliente_id,tipo_venda:"varejo",origem:"site",status:"novo",
    valor_total:total,pedido_itens:[{quantidade:2,produtos:{nome},pedido_item_composicao:[]}]});
  const pedidos=[venda("Pistache",26),venda("Nutella",21.80)];
  const {enviar,credenciais,chamadas,dados,registros}=ambiente(t,{
    chat_conversas:[fila],chat_agente:[{...agente,repasse:"Vou chamar a equipe."}],pedidos,
    site:{id:pedidos[1].id,total:2180,itens:[{nome:"Nutella",produto:linhaVenda.id,quantidade:2,preco:1090,composicao:[]}]},
    chat_bases:[{fonte:"retirada",ativa:true,conteudo:"Rua O Marizal, 1762, Lagoa Nova"},
      {titulo:"Menu",conteudo:"Preços",fonte:"cardapio",ativa:true},{titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Use o histórico."}],
  },(p,b)=>p==="/v1/responses"?respostaModelo({acao:"continuar",resposta:"Qual é o código do pedido?",carrinho:JSON.parse(b.input).pedidoDoSite?{...montarPedido,itens:[]}:null}):
    {messageid:id(),status:"Sent"});
  credenciais.set("openai","chave-teste");
  async function receber(text,anteriores=[]) {
    dados.chat_mensagens=anteriores.map(m=>({...m,via_kanban:false,importada:false}));
    Object.assign(fila,{atendimento:"novo",agente_entrada:null});
    await enviar({...pergunta,message:{...pergunta.message,messageid:id(),text,messageTimestamp:Date.now()}},"/webhook/"+linha.id,false);
    const resposta = chamadas.at(-1).body.text;
    assert.doesNotMatch(resposta,/código/i);
    return resposta;
  }
  const opcoes=await receber("Eu fiz o pedido no site");
  assert.match(opcoes,/Pistache[\s\S]*Nutella/);
  assert.doesNotMatch(opcoes,/#/);
  assert.match(await receber("O segundo",dados.chat_mensagens.reverse()),/2× Nutella.*21,80/);
  assert.match(await receber("Quero retirar meu pedido de Nutella"),/2× Nutella.*21,80/);
  assert.match(await receber("Meu pedido do site, o de R$ 21,80"),/2× Nutella.*21,80/);
  assert.match(await receber("Como está meu último pedido?"),/recebido[.][\s\S]*Pistache/);
  assert.equal(await receber("Como eu compro?"),"Vou chamar a equipe.");
  const contexto=JSON.parse(chamadas.filter(c=>c.path==="/v1/responses").at(-1).body.input);
  assert.equal(contexto.pedidosRecentes.length,2);
  assert.deepEqual(contexto.pedidosRecentes.map(p=>p.total),[26,21.80]);
  assert.equal(registros.filter(r=>r.tabela==="chat_confirmar_pedido").length,0);
});

test("mantém a escolha do quinto pedido até o Pix e não associa a posição se a lista mudar",async t=>{
  const fila={id:conversa.id,numero_id:linha.id,arquivada:false,atendimento:"novo"};
  const pedidos=["Kinder","Pistache","Churros","Baunilha","Nutella"].map((nome,i)=>({
    id:id(),cliente_id:conversa.cliente_id,tipo_venda:"varejo",origem:"site",status:"novo",
    data_pedido:new Date(Date.now()-i*600000).toISOString(),valor_total:21.8,
    pedido_itens:[{quantidade:2,produtos:{nome},pedido_item_composicao:[]}],
  }));
  const quinto=pedidos[4];
  const {enviar,credenciais,chamadas,dados,registros}=ambiente(t,{
    chat_conversas:[fila],chat_agente:[{...agente,repasse:"Vou chamar a equipe."}],pedidos,
    site:{id:quinto.id,total:2180,itens:[{nome:"Nutella",produto:linhaVenda.id,quantidade:2,preco:1090,composicao:[]}]},
    chat_bases:[{fonte:"retirada",ativa:true,conteudo:"Rua O Marizal, 1762, Lagoa Nova"},
      {titulo:"Cardápio",fonte:"cardapio",ativa:true,conteudo:"Consulte o estoque."},
      {titulo:"Pedidos",fonte:"pedidos",ativa:true,conteudo:"Use o histórico."}],
  },(p,b)=>{
    if (p!=="/v1/responses") return {messageid:id(),status:"Sent"};
    const entrada=JSON.parse(b.input);
    return respostaModelo({acao:"continuar",resposta:"Qual o número do seu pedido?",
      carrinho:entrada.pedidoDoSite ? {...montarPedido,itens:[],pagamento:/pix/i.test(entrada.historico.at(-1).texto)?"pix":"indefinido"} : null});
  });
  credenciais.set("openai","chave-teste");
  async function receber(text,anteriores=[]) {
    dados.chat_mensagens=anteriores.map(m=>({...m,via_kanban:false,importada:false}));
    Object.assign(fila,{atendimento:"novo",agente_entrada:null});
    await enviar({...pergunta,message:{...pergunta.message,messageid:id(),text,messageTimestamp:Date.now()}},"/webhook/"+linha.id,false);
    const resposta=chamadas.at(-1).body.text;
    assert.doesNotMatch(resposta,/número|código|identificador|print/i);
    return resposta;
  }
  const opcoes=await receber("Quero retirar meu pedido do site");
  assert.match(opcoes,/1\. .*Kinder[\s\S]*5\. .*Nutella/);
  const inicial=dados.chat_mensagens.toReversed();
  assert.match(await receber("O quinto",inicial),/Pix ou cartão/);
  // O banco devolve a resposta mais recente antes das entradas.
  const [escolha,,,loja]=dados.chat_mensagens;
  assert.match(await receber("Pix, por favor",[loja,escolha,...inicial]),/2× Nutella.*21,80/);
  assert.equal(dados.chat_mensagens.at(-1).proposta_agente.pedido_site,quinto.id);
  assert.match(await receber("5",inicial),/Pix ou cartão/);
  assert.match(await receber("O de Nutella que deu R$ 21,80",inicial),/Pix ou cartão/);
  const leituras=registros.filter(r=>r.tabela==="chat_resumo_site");
  assert.equal(leituras.length,4);
  assert.ok(leituras.every(r=>r.body.p_codigo===quinto.id.slice(0,8)));
  pedidos.reverse();
  assert.equal(await receber("O quinto",inicial),"Vou chamar a equipe.");
  assert.equal(registros.filter(r=>r.tabela==="chat_resumo_site").length,4);
  assert.equal(registros.filter(r=>r.tabela==="chat_confirmar_pedido").length,0);
  const anterior={id:id(),conversa_id:conversa.id,saida:false,tipo:"texto",texto:"Fiz o pedido #aaaa1111 pelo site",estado:"recebida"};
  const fechado={...anterior,saida:true,estado:"entregue",texto:"Pedido registrado!",pedido_agente_id:id()};
  assert.match(await receber("Vou retirar meu pedido de Nutella e pagar no Pix",[fechado,anterior]),/2× Nutella.*21,80/);
  assert.equal(JSON.parse(chamadas.filter(c=>c.path==="/v1/responses").at(-1).body.input).pedidosRecentes.length,5);
});

test("WhatsApp interno só usa o contato autorizado, mesmo que o cliente tenha um cartão",async t=>{
  const equipe={id:id(),telefone:"5584993005678"};
  const regra={id:id(),ativa:true,mensagem:"Olá!",cartao:true,etapa:"novo",ao_criar:true,numero_id:linha.id,
    destino_id:equipe.id,mensagem_interna:"Preparar {{pedido}}."};
  const venda={id:id(),tipo_venda:"varejo",origem:"site",valor_total:12,status:"pronto",cliente_id:conversa.cliente_id};
  const job={id:id(),chave:id(),pedido_id:venda.id,cliente_id:venda.cliente_id,numero_id:linha.id,automacao_id:regra.id,
    telefone:equipe.telefone,estado:"pendente",etapa:"pronto",mensagem:regra.mensagem_interna,cartao:false,destino:"equipe",ao_criar:true};
  const cliente={cliente_id:job.cliente_id,nome:"Clara",telefone:conversa.telefone.slice(2),cookies_no_cartao:9};
  const {enviar,chamadas,dados}=ambiente(t,{
    chat_caixa:[{...conversa,telefone:equipe.telefone,cliente_id:null}],chat_destinos_internos:[equipe],
    chat_disparos:[job],chat_automacoes:[regra],pedidos:[venda],fidelidade_clientes:[cliente],
  },path=>path==="/chat/check"?[{isInWhatsapp:true,jid:equipe.telefone+"@s.whatsapp.net"}]:{messageid:id(),status:"Sent"});
  const chamar=(acao)=>enviar({acao,id:job.id,chave:job.chave,telefone:cliente.telefone,texto:"Preparar o pedido."},"/automacao",false);
  const previa=await chamar("preparar");
  assert.equal(previa.cartao,false);
  assert.equal(previa.mensagem,regra.mensagem_interna);
  assert.equal(previa.saldo,0);
  assert.equal((await chamar("disparar")).estado,"enviado");
  assert.equal(chamadas.at(-1).body.number,equipe.telefone);
  job.estado="pendente";dados.chat_destinos_internos=[];
  assert.equal((await chamar("disparar")).estado,"ignorado");
  job.estado="pendente";dados.chat_destinos_internos=[equipe];cliente.telefone=equipe.telefone.slice(2);
  assert.equal((await chamar("disparar")).estado,"ignorado");
  assert.equal(chamadas.filter(c=>c.path==="/send/text").length,1);
});

test("perfil prioriza nomes reais, evita LID, nome do atendente e origens de imagem estranhas", () => {
  assert.equal(nomeContato("   ","desconhecido","5584981234567@lid","(84) 99876-5432"," Ana  Luiza "),"Ana Luiza");
  assert.equal(nomeContato("Contato","undefined","null","Sem nome","5584999999000@s.whatsapp.net"),null);
  assert.equal(nomeContato("Flor da loja","Clara","Ana"),"Flor da loja");
  const foto="https://pps.whatsapp.net/perfil.jpg?oe=teste";
  for(const valor of ["data:image/svg+xml,abc","https://pps.whatsapp.net.evil.test/f","https://pps.whatsapp.net@evil.test/a","http://pps.whatsapp.net/f"])
    assert.equal(fotoWhatsApp(valor),null);
  const chat={wa_chatid:pergunta.message.chatid,wa_name:"Rafa",imagePreview:foto};
  const recebido=mensagemWhatsApp({...pergunta,chat,message:{...pergunta.message,senderName:"  ",pushName:"Unknown"}});
  assert.equal(recebido.nome,"Rafa");
  assert.equal(recebido.foto,foto);
  assert.equal(mensagemWhatsApp({...pergunta,chat,message:{...pergunta.message,fromMe:true,senderName:"Loja"}}).nome,"Rafa");
  assert.equal(mensagemWhatsApp({...pergunta,chat:{...chat,wa_chatid:"5584989988866"}}).foto,null);
});

test("perfis consultam só conversas da linha e respeitam a foto, o nome cadastrado e a validade",async t=>{
  const foto="https://pps.whatsapp.net/v/1.jpg";
  const contato={id:id(),nome:"Nome da loja",telefone:conversa.telefone};
  const caixa={...conversa,contato_id:contato.id};
  const perfil={wa_chatid:"5584999999100@s.whatsapp.net",wa_name:"Marta",imagePreview:foto};
  const {enviar,chamadas}=ambiente(t,{chat_caixa:[caixa],chat_contatos:[contato]},()=>perfil);
  const req={acao:"perfis",numeroId:linha.id,conversas:[conversa.id],telefone:"5584000000000"};
  assert.equal((await enviar(req,"",false)).status,401);
  assert.equal((await enviar(req)).atualizados,0);
  assert.equal(contato.foto_whatsapp,undefined);
  perfil.wa_chatid=pergunta.message.chatid;
  assert.equal((await enviar(req)).atualizados,1);
  assert.equal(contato.nome,"Nome da loja");
  assert.equal(contato.nome_whatsapp,"Marta");
  assert.equal(contato.foto_whatsapp,foto);
  assert.deepEqual(chamadas.at(-1).body,{number:conversa.telefone,preview:true});
  caixa.perfil_whatsapp_em=contato.perfil_whatsapp_em;
  assert.equal((await enviar(req)).atualizados,0);
  assert.equal(chamadas.filter(c=>c.path==="/chat/details").length,2);
});

test("edita e apaga para todos pelo ID do servidor, recusa outra conversa, falha, prazo e recebidas",async t=>{
  const m={id:id(),numero_id:linha.id,conversa_id:conversa.id,externo_id:"MSG123",saida:true,tipo:"texto",texto:"Errada",estado:"lida",criada_em:new Date().toISOString()};
  let sucesso=false;
  const {enviar,chamadas,registros}=ambiente(t,{chat_mensagens:[m]},(path,body)=>sucesso ?
    {id:body.id,content:body.text,timestamp:new Date().toISOString()} : new Response(null,{status:400}));
  const req={acao:"editar",id:m.id,numeroId:linha.id,conversaId:conversa.id,externo_id:"OUTRA",texto:"Correta"};
  assert.equal((await enviar(req,"",false)).status,401);
  assert.match((await enviar({...req,conversaId:id()})).erro,/linha/);
  m.saida=false;
  assert.match((await enviar({...req,acao:"apagar"})).erro,/linha/);
  m.saida=true;m.tipo="imagem";
  assert.match((await enviar(req)).erro,/texto/);
  m.tipo="texto";m.criada_em=new Date(Date.now()-901000).toISOString();
  assert.match((await enviar(req)).erro,/15 minutos/);
  assert.equal(chamadas.filter(c=>c.path.startsWith("/message/")).length,0);
  m.criada_em=new Date().toISOString();
  assert.match((await enviar(req)).erro,/recusou/);
  assert.equal(m.texto,"Errada");
  assert.equal(registros.some(r=>r.tabela==="chat_revisar_mensagem"),false);
  sucesso=true;
  const r=await enviar(req);
  assert.ok(r.editada_em);
  assert.deepEqual(chamadas.at(-1).body,{id:"MSG123",text:"Correta"});
  assert.equal(chamadas.at(-1).path,"/message/edit");
  assert.equal(m.texto,"Correta");
  assert.match((await enviar({...req,acao:"apagar"})).erro,/mudou/);
  const apagada=await enviar({...req,acao:"apagar",editadaEm:r.editada_em});
  assert.ok(apagada.apagada_em);
  assert.equal(chamadas.at(-1).path,"/message/delete");
  assert.deepEqual(chamadas.at(-1).body,{id:"MSG123"});
  assert.equal(m.texto,"Mensagem apagada");
  assert.match((await enviar(req)).erro,/apagada/);
  assert.ok(!JSON.stringify(apagada).includes(token));
});

test("ecos, edições do celular e exclusões alteram o original sem outra entrada ou resposta",async t=>{
  const m={id:id(),numero_id:linha.id,conversa_id:conversa.id,externo_id:"orig",saida:true,texto:"Mensagem original"};
  const {enviar,registros,dados,chamadas}=ambiente(t,{chat_mensagens:[m]});
  const hook=e=>enviar({...pergunta,...e},"/webhook/"+linha.id,false);
  const message={...pergunta.message,fromMe:true,wasSentByApi:true,edited:linha.telefone+":orig",text:"Corrigida"};
  await hook({message:{...message,isGroup:true}});
  await hook({message:{...message,edited:"5584981111111:orig"}});
  assert.equal(m.texto,"Mensagem original");
  await hook({message});
  assert.equal(m.texto,"Corrigida");
  assert.equal(registros.at(-1).body.p_telefone,conversa.telefone);
  const apagou={EventType:"messages_update",type:"DeletedMessage",state:"Deleted",
    event:{MessageIDs:["orig"],IsFromMe:true,IsGroup:false,chatid:pergunta.message.chatid}};
  await hook(apagou);
  assert.ok(m.apagada_em);
  await hook({message});
  assert.equal(m.texto,"Mensagem apagada");
  assert.equal(dados.chat_mensagens.length,1);
  assert.equal(registros.some(r=>r.tabela==="chat_receber"),false);
  assert.equal(chamadas.length,0);
});
