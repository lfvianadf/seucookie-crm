import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";
import { gerarNota, sugerir } from "./agente.ts";
import {
  CACHE_PERFIL, conexao, type Dados, envio, estadoEnvio, idExterno, MAX_ANEXO, mensagemWhatsApp,
  mesmoDestino, nomeArquivo, nomeContato, objeto, perfilWhatsApp, PRAZO_EDICAO, servidorValido, telefoneJid, texto, tipoArquivo,
} from "./whatsapp.ts";

type Config = { url: string; servidor: string; admin: string; openai: string };
type Numero = { id: string; servidor: string; estado: string; telefone: string | null; token: string };
type Anexo = { id: string; externo_id: string; tipo: string; conversa_id: string };
type Recebida = Anexo & { saida: boolean; criada_em: string };
class Falha extends Error {}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const bucket = "chat-anexos";
const origemCRM = "https://admin.sigaseucookie.com.br";
const acoesRestritas = new Set(["pix","listarInstancias","adicionar","chave","conectar","desconectar","removerAcesso","status","sincronizar"]);

function validarId(id: unknown) {
  if (!uuid.test(texto(id))) throw new Falha("Identificador inválido.");
  return texto(id);
}

async function uazapi(n: Pick<Numero, "servidor" | "token">, rota: string, corpo?: Dados) {
  if (!servidorValido(n.servidor)) throw new Falha("Confira o servidor HTTPS da UAZAPI.");
  const administrativa = rota === "/instance/create" || rota === "/instance/all";
  const resposta = await fetch(n.servidor + rota, {
    method: corpo ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(25000),
    headers: {
      [administrativa ? "admintoken" : "token"]: n.token,
      "Content-Type": "application/json",
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!resposta.ok) {
    if (resposta.status >= 500 || resposta.status === 408) throw new Error("Provedor indisponível");
    if (resposta.status === 401 || resposta.status === 403) {
      throw new Falha(administrativa
        ? "A UAZAPI recusou o acesso administrativo. Confira a URL do servidor e o admin token desse servidor."
        : "A UAZAPI recusou o acesso à instância. Confira se a URL e o token da instância vieram do mesmo servidor.");
    }
    throw new Falha(`A UAZAPI recusou a operação (${resposta.status}). Confira a instância e a conexão.`);
  }
  const dados = await resposta.json();
  if (dados?.error || dados?.response?.status === "error") throw new Falha("A UAZAPI não aceitou a operação.");
  return dados;
}

async function segredo(db: SupabaseClient, p_chave: string, p_valor?: string) {
  const { data } = await db.rpc("chat_segredo", { p_chave, p_valor }).throwOnError();
  return texto(data);
}

async function numero(db: SupabaseClient, id: unknown) {
  const chave = validarId(id);
  const [{ data }, token] = await Promise.all([
    db.from("chat_numeros").select("id,servidor,telefone,estado").eq("id", chave).maybeSingle().throwOnError(),
    segredo(db, chave),
  ]);
  if (!data || !token) throw new Falha("Número sem credencial. Adicione a instância novamente.");
  return { ...data, token } as Numero;
}

async function status(db: SupabaseClient, n: Numero, dados?: Dados) {
  const atual = conexao(dados ?? await uazapi(n, "/instance/status"));
  if (atual.estado === "conectado" && (!atual.telefone || (n.telefone && n.telefone !== atual.telefone))) {
    await db.from("chat_numeros").update({ estado: "desconectado" }).eq("id", n.id).throwOnError();
    throw new Falha("O número da conta não confere. Use a linha original ou adicione outra instância.");
  }
  if (n.estado !== atual.estado || (!n.telefone && atual.estado === "conectado")) {
    const { error } = await db.from("chat_numeros").update({
      estado: atual.estado, ...(atual.estado === "conectado" && { telefone: atual.telefone }),
    }).eq("id", n.id);
    if (error) throw new Falha("Não foi possível atualizar a linha. Confira se ela já está em uso.");
  }
  return { id: n.id, ...atual };
}

async function webhookDaLoja(n: Numero, url: string) {
  const destino = `${url}/functions/v1/chat-whatsapp/webhook/${n.id}`;
  const hooks = await uazapi(n, "/webhook");
  const lista = hooks === null ? [] : Array.isArray(hooks) ? hooks : hooks?.webhooks;
  if (!Array.isArray(lista)) throw new Falha("Não foi possível conferir os webhooks da instância.");
  return { destino, atual: lista.find((h: Dados) => h.url === destino) };
}

async function conectar(db: SupabaseClient, n: Numero, url: string) {
  const { destino, atual } = await webhookDaLoja(n, url);
  await db.from("chat_numeros").update({ aviso_url: `${url}/functions/v1/chat-whatsapp/kanban` })
    .eq("id", n.id).throwOnError();
  await uazapi(n, "/webhook", {
    ...(atual?.id ? { action: "update", id: atual.id } : { action: "add" }),
    enabled: true, url: destino, events: ["messages","messages_update","connection"],
    excludeMessages: ["isGroupYes"], addUrlEvents: false, addUrlTypesMessages: false,
  });
  const dados = await uazapi(n, "/instance/status");
  if (conexao(dados).estado !== "desconectado") return status(db, n, dados);
  return status(db, n, await uazapi(n, "/instance/connect", {}));
}

function tokenUazapiValido(token: string) {
  return /^[!-~]{1,512}$/.test(token) && !/^sk-/i.test(token) && !/['"]/.test(token);
}

function credencialUazapi(entrada: Dados, administrativa: boolean) {
  const servidor = texto(entrada.servidor).replace(/\/$/, "").toLowerCase();
  if (!servidorValido(servidor)) throw new Falha("Use a URL do servidor no formato https://seuservidor.uazapi.com.");
  const valor = texto(entrada.token);
  const rotulo = valor.match(/^(admintoken|token)\s*:\s*/i);
  if (rotulo && administrativa !== (rotulo[1].toLowerCase() === "admintoken"))
    throw new Falha(administrativa ? "Use o token de administração do servidor." : "Para usar a chave de administração, escolha “Buscar com admin token”.");
  const token = valor.slice(rotulo?.[0].length ?? 0).replace(/^(['"])(.+)\1$/, "$2").trim();
  if (!tokenUazapiValido(token)) throw new Falha("Cole apenas o token da UAZAPI.");
  return { servidor, token };
}

async function instanciasServidor(admin: { servidor: string; token: string }) {
  const lista: unknown = await uazapi(admin, "/instance/all");
  if (!Array.isArray(lista)) throw new Falha("A UAZAPI não retornou a lista de instâncias.");
  // A UAZAPI também devolve credenciais e QR Codes. Só os campos de "opcao" podem sair do servidor.
  const instancias = lista.map(objeto).flatMap(i => {
    const id = texto(i.id);
    const nome = texto(i.name) || id;
    const token = texto(i.token);
    if (!id || !tokenUazapiValido(token) || token === admin.token ||
        [admin.token, token].some(s => id.includes(s) || nome.includes(s))) return [];
    const telefone = telefoneJid(i.owner);
    const estado = i.status === "hibernated" ? "hibernando" : conexao({ instance: i }).estado;
    return [{ token, telefone, opcao: { id, nome, final: telefone?.slice(-4) ?? null, estado } }];
  });
  if (!instancias.length) throw new Falha("Nenhuma instância disponível. Confira o servidor ou use o token da instância.");
  return instancias;
}

async function adicionar(db: SupabaseClient, config: Config, entrada: Dados) {
  const nome = texto(entrada.nome);
  if (!nome || nome.length > 60) throw new Falha("Dê um nome à linha de atendimento.");
  const { origem } = entrada;
  if (origem !== "ambiente" && origem !== "admin" && origem !== "instancia" && origem !== "buscar")
    throw new Falha("Escolha como conectar a linha.");
  const acesso = credencialUazapi(origem === "ambiente" ? { servidor: config.servidor, token: config.admin } : entrada, origem !== "instancia");
  const { servidor } = acesso;
  let token = acesso.token;
  let telefoneEscolhido: string | null = null;
  if (origem === "buscar") {
    const id = texto(entrada.instanciaId);
    if (!id) throw new Falha("Escolha uma instância.");
    const opcoes = (await instanciasServidor(acesso)).filter(i => i.opcao.id === id);
    if (opcoes.length !== 1 || opcoes[0].opcao.final !== (texto(entrada.final) || null))
      throw new Falha("A instância selecionada mudou. Faça a busca novamente.");
    token = opcoes[0].token;
    telefoneEscolhido = opcoes[0].telefone;
  } else if (origem === "ambiente" || origem === "admin") {
    const criada = await uazapi(acesso, "/instance/create", {
      name: `seucookie-${crypto.randomUUID().slice(0, 12)}`, systemName: "Seu Cookie",
    });
    token = texto(criada.token || criada.instance?.token);
  }
  if (origem !== "instancia" && (!tokenUazapiValido(token) || token === acesso.token))
    throw new Falha("A UAZAPI não retornou um token para a instância.");
  const dados = await uazapi({ servidor, token }, "/instance/status");
  const instancia = texto(dados.instance?.id);
  if (!instancia || (origem === "buscar" && instancia !== entrada.instanciaId))
    throw new Falha("Não foi possível confirmar a identidade da instância. Confira os dados na UAZAPI.");
  if ([token, acesso.token].some(s => nome.includes(s) || instancia.includes(s)))
    throw new Falha("Use um nome e um identificador de instância sem credenciais.");
  const { estado, telefone } = conexao(dados);
  if (estado === "conectado") {
    if (!telefone || (telefoneEscolhido && telefoneEscolhido !== telefone))
      throw new Falha("Não foi possível confirmar o telefone. Confira a instância na UAZAPI.");
    // Valide os dois vínculos antes de substituir a credencial ou configurar o webhook.
    const [anterior, outra] = await Promise.all([
      db.from("chat_numeros").select("telefone").eq("servidor", servidor).eq("instancia", instancia).maybeSingle().throwOnError(),
      db.from("chat_numeros").select("servidor,instancia").eq("telefone", telefone).maybeSingle().throwOnError(),
    ]);
    if (anterior.data?.telefone && anterior.data.telefone !== telefone)
      throw new Falha("Esta instância já tem histórico com outro telefone. Use a linha original.");
    if (outra.data && (outra.data.servidor !== servidor || outra.data.instancia !== instancia))
      throw new Falha("Este telefone já está vinculado a outra instância no CRM. Confira a linha original.");
  }
  const { data } = await db.from("chat_numeros").upsert({ nome, servidor, instancia },
    { onConflict: "servidor,instancia" }).select("id,servidor,telefone,estado").single().throwOnError();
  await segredo(db, data.id, token);
  return conectar(db, { ...data, token }, config.url);
}

async function baixar(db: SupabaseClient, n: Numero, m: Anexo) {
  const midia = await uazapi(n, "/message/download", {
    id: m.externo_id, return_base64: true, return_link: false, generate_mp3: true,
  });
  const base64 = texto(midia.base64Data || midia.base64).replace(/^data:[^,]*,/, "");
  const mime = texto(midia.mimetype).split(";")[0].trim().toLowerCase();
  const tipo = tipoArquivo(mime);
  if (!tipo || !base64 || base64.length > Math.ceil(MAX_ANEXO / 3) * 4)
    throw new Falha("Anexo indisponível, formato incompatível ou maior que 10 MB.");
  const arquivo = `${m.conversa_id}/${m.id}`;
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > MAX_ANEXO) throw new Falha("Tamanho de arquivo inválido.");
  const { error } = await db.storage.from(bucket).upload(arquivo, bytes, { contentType: mime, upsert: true });
  if (error) throw new Falha("Não foi possível salvar o anexo.");
  const { data } = await db.from("chat_mensagens").update({ arquivo, mime, tipo: m.tipo === "documento" ? "documento" : tipo })
    .eq("id", m.id).is("apagada_em", null).select("id").maybeSingle().throwOnError();
  if (!data) {
    await db.storage.from(bucket).remove([arquivo]);
    throw new Falha("Mensagem indisponível.");
  }
  return { arquivo };
}

async function registrarAlteracao(db: SupabaseClient, n: Numero, externo: string, saida: boolean,
  destino: { conversa: string } | { telefone: string }, novoTexto: string | null, instante: string) {
  const { data } = await db.rpc("chat_revisar_mensagem", {
    p_numero: n.id, p_externo: externo, p_saida: saida,
    p_telefone: "telefone" in destino ? destino.telefone : null,
    p_conversa: "conversa" in destino ? destino.conversa : null,
    p_apagar: novoTexto === null, p_texto: novoTexto, p_instante: instante,
  }).throwOnError();
  if (data?.anexo) {
    const { error } = await db.storage.from(bucket).remove([data.anexo]);
    if (error) console.error("Não foi possível remover o arquivo privado da mensagem apagada.");
  }
  return data;
}

async function alterarMensagem(db: SupabaseClient, n: Numero, entrada: Dados) {
  const id = validarId(entrada.id);
  const conversa = validarId(entrada.conversaId);
  const editar = entrada.acao === "editar";
  const novo = editar ? texto(entrada.texto) : null;
  const { data: m } = await db.from("chat_mensagens")
    .select("externo_id,tipo,texto,estado,criada_em,editada_em,apagada_em,pedido_agente_id")
    .eq("id", id).eq("numero_id", n.id).eq("conversa_id", conversa).eq("saida", true)
    .maybeSingle().throwOnError();
  if (!m?.externo_id || !["enviada","entregue","lida"].includes(m.estado))
    throw new Falha("Escolha uma mensagem enviada por esta linha.");
  if (m.apagada_em) throw new Falha("Esta mensagem já foi apagada.");
  if ((m.editada_em ?? null) !== (entrada.editadaEm ?? null))
    throw new Falha("A mensagem mudou. Confira a versão mais recente.");
  if (editar && (m.tipo !== "texto" || m.pedido_agente_id))
    throw new Falha("Somente mensagens de texto fora da confirmação de um pedido podem ser editadas.");
  if (editar && (!novo || novo.length > 4096 || novo === m.texto))
    throw new Falha("Altere o texto e use até 4.096 caracteres.");
  if ((await status(db, n)).estado !== "conectado") throw new Falha("Reconecte o WhatsApp antes de continuar.");
  if (editar && Date.now() - Date.parse(m.criada_em) >= PRAZO_EDICAO)
    throw new Falha("O prazo de 15 minutos para editar esta mensagem terminou.");
  const instante = new Date().toISOString();
  let retorno;
  try {
    retorno = await uazapi(n, editar ? "/message/edit" : "/message/delete",
      { id: m.externo_id, ...(editar && { text: novo }) });
    if (!idExterno(retorno) || estadoEnvio(retorno.status) === "falhou" || retorno.success === false)
      throw new Error("Sem confirmação");
  } catch (e) {
    if (e instanceof Falha) throw new Falha(editar
      ? "O WhatsApp recusou a edição. Confira o prazo e a mensagem no celular."
      : "O WhatsApp recusou a exclusão. Confira se ainda é possível apagar para todos no celular.");
    throw new Falha("O WhatsApp não confirmou a alteração. Confira no celular antes de repetir.");
  }
  const atual = await registrarAlteracao(db, n, m.externo_id, true, { conversa }, novo, instante).catch(() => null);
  if (atual?.id !== id || (editar ? atual.texto !== novo || atual.apagada_em : !atual.apagada_em))
    throw new Falha("O WhatsApp aceitou a alteração. Atualize a conversa e confira o resultado.");
  return { texto: atual.texto, editada_em: atual.editada_em, apagada_em: atual.apagada_em };
}

function idOriginal(valor: unknown, n: Numero) {
  const id = texto(valor);
  const original = id.startsWith(n.telefone + ":") ? id.slice(id.indexOf(":") + 1) : id;
  return /^[^\s:]{1,256}$/.test(original) ? original : "";
}

// Uma edição tem um ID próprio. Reaplique-a à original antes de tratar ecos e novas entradas.
async function revisaoDoWhatsApp(db: SupabaseClient, n: Numero, evento: Dados) {
  const m = objeto(evento.message);
  const chat = objeto(evento.chat);
  const apagada = texto(m.status).toLowerCase() === "deleted";
  const externo = idOriginal(apagada ? idExterno(m) : m.edited, n);
  if (!externo || m.isGroup || chat.wa_isGroup || typeof m.fromMe !== "boolean" ||
      (m.owner && telefoneJid(m.owner) !== n.telefone)) return;
  const jid = texto(m.chatid || m.chatId);
  if (/@(?:g\.us|broadcast|newsletter)$/i.test(jid)) return;
  const telefone = telefoneJid(jid) ?? telefoneJid(chat.wa_chatid) ?? (!m.fromMe ? telefoneJid(m.sender_pn) : null);
  const c = objeto(m.content);
  const novo = texto(m.text) || texto(c.text) || texto(c.caption) || texto(m.content);
  if (!telefone || (!apagada && (!novo || novo.length > 16000))) return;
  const tempo = Number(m.messageTimestamp || m.timestamp);
  const ms = tempo < 1e12 ? tempo * 1000 : tempo;
  const instante = new Date(ms > 0 && ms <= Date.now() ? ms : Date.now()).toISOString();
  await registrarAlteracao(db, n, externo, m.fromMe, { telefone }, apagada ? null : novo, instante);
}

async function receber(db: SupabaseClient, n: Numero, eventos: Dados[], historico: boolean) {
  const mensagens = eventos.map(mensagemWhatsApp).filter(Boolean);
  if (!mensagens.length) return [];
  const { data } = await db.rpc("chat_receber", {
    p_numero_id: n.id, p_mensagens: mensagens, p_historico: historico,
  }).throwOnError();
  return data as Recebida[];
}

async function atenderMensagem(db: SupabaseClient, n: Numero, m: Pick<Recebida, "conversa_id" | "id">, chaveAmbiente: string, aguardar: (t: Promise<unknown>) => void) {
  let aviso = "O agente não conseguiu responder. Confira a conversa antes de enviar.";
  try {
    // A última mensagem de uma sequência curta inclui as anteriores na mesma resposta.
    // Cada webhook espera dez segundos. A reserva fica apenas com a entrada mais
    // recente, inclusive se uma mensagem chegar enquanto a IA estiver gerando.
    await new Promise(resolve => setTimeout(resolve, 10_000));
    const { data: pendente } = await db.from("chat_conversas").select("agente_inicio,agente_desde")
      .eq("id", m.conversa_id).eq("agente_entrada", m.id).eq("numero_id", n.id)
      .eq("atendimento", "aguardando").eq("arquivada", false).maybeSingle().throwOnError();
    if (!pendente?.agente_inicio) return { erro: "A conversa mudou. Confira a última mensagem." };
    const chave = chaveAmbiente || await segredo(db, "openai");
    if (!chave) throw new Falha("O agente está sem a chave da OpenAI.");
    const r = await sugerir(db, chave, m.conversa_id, "", { inicio: pendente.agente_inicio, desde: pendente.agente_desde });
    if ("erro" in r) throw new Falha(r.erro || "Confira a resposta do agente.");
    return await enviar(db, n, m.conversa_id, crypto.randomUUID(), r.sugestao, undefined, {
      resposta_agente_a: m.id, decisao_agente: r.decisao, nota_agente: r.nota,
      proposta_agente: r.proposta, confirmarProposta: r.confirmarProposta,
    }, aguardar);
  } catch (e) {
    if (e instanceof Falha) aviso = e.message;
  }
  // Não sobrescreva uma nova entrada, um envio já reservado ou a tomada pela equipe.
  const { error } = await db.from("chat_conversas").update({
    agente_entrada: null, agente_inicio: null, agente_desde: null, aviso_repasse: aviso,
  }).eq("id", m.conversa_id).eq("agente_entrada", m.id);
  if (error) console.error("Falha ao registrar o repasse do agente.");
  return { erro: aviso };
}

async function passarAgente(db: SupabaseClient, n: Numero, entrada: Dados, config: Config, aguardar: (t: Promise<unknown>) => void) {
  const conversa = validarId(entrada.conversaId);
  const mensagem = entrada.mensagemId === null ? null : validarId(entrada.mensagemId);
  if (n.estado !== "conectado") throw new Falha("Reconecte o número de WhatsApp.");
  const { data: agente } = await db.from("chat_agente").select("ativo").single().throwOnError();
  if (!agente?.ativo) throw new Falha("O agente está pausado. Ative-o nas configurações antes de passar a conversa.");
  if (!config.openai && !(await db.rpc("chat_openai_configurada").throwOnError()).data)
    throw new Falha("Configure a chave da OpenAI antes de passar a conversa.");
  const { data: id, error } = await db.rpc("chat_passar_agente", {
    p_numero: n.id, p_conversa: conversa, p_mensagem: mensagem, p_atendimento: texto(entrada.atendimento),
  });
  if (error) throw new Falha("A conversa mudou. Confira a última mensagem e quem está atendendo.");
  if (id) {
    const r = await atenderMensagem(db, n, { id, conversa_id: conversa }, config.openai, aguardar);
    if (r.erro) throw new Falha(r.erro);
  }
  return { respondeu: Boolean(id) };
}

async function webhook(db: SupabaseClient, id: string, evento: Dados, aguardar: (tarefa: Promise<unknown>) => void, chaveAmbiente: string) {
  const recebido = Buffer.from(texto(evento.token));
  if (!recebido.length || recebido.length > 512) return false;
  const n = await numero(db, id);
  const esperado = Buffer.from(n.token);
  if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) return false;
  if (evento.EventType === "connection") {
    await status(db, n);
    return true;
  }
  const titular = telefoneJid(evento.owner);
  if (!titular || (n.telefone && titular !== n.telefone)) return false;
  if (!n.telefone || n.estado !== "conectado") {
    const atual = await status(db, n);
    if (atual.estado !== "conectado" || atual.telefone !== titular) return false;
  }
  if (evento.EventType === "messages_update") {
    const recibo = objeto(evento.event);
    const ids = recibo.MessageIDs;
    if (evento.type === "DeletedMessage" || texto(evento.state).toLowerCase() === "deleted") {
      const telefone = telefoneJid(recibo.chatid || recibo.Chat) ?? (recibo.IsFromMe === false ? telefoneJid(recibo.sender_pn) : null);
      if (!recibo.IsGroup && telefone && typeof recibo.IsFromMe === "boolean" && Array.isArray(ids)) {
        for (const valor of ids.slice(0, 50)) {
          const externo = idOriginal(valor, n);
          if (externo) await registrarAlteracao(db, n, externo, recibo.IsFromMe, { telefone }, null, new Date().toISOString());
        }
      }
      return true;
    }
    const estado = estadoEnvio(evento.state || recibo.Type);
    if (!recibo.IsGroup && Array.isArray(ids) && (estado === "lida" || estado === "entregue" || estado === "falhou" ||
        texto(evento.state || recibo.Type).toLowerCase() === "sent")) {
      await db.from("chat_mensagens").update({ estado }).eq("numero_id", n.id).eq("saida", true)
        .in("externo_id", ids.filter((v) => typeof v === "string").slice(0, 500))
        .in("estado", estado === "lida" ? ["enviando","enviada","entregue","incerta"] : ["enviando","enviada","incerta"]).throwOnError();
    }
  } else if (evento.EventType === "messages") {
    const m = objeto(evento.message);
    if (texto(m.edited) || texto(m.status).toLowerCase() === "deleted") {
      await revisaoDoWhatsApp(db, n, evento);
      return true;
    }
    if (m.fromMe === true && m.track_source === "seucookie" && uuid.test(texto(m.track_id)) && idExterno(m)) {
      await db.from("chat_mensagens").update({ externo_id: idExterno(m), estado: estadoEnvio(m.status) })
        .eq("id", m.track_id).eq("numero_id", n.id).eq("saida", true)
        .in("estado", ["enviando","incerta"]).throwOnError();
      return true;
    }
    // Sem rastreio, o eco do envio pode chegar antes da resposta do POST.
    if (m.fromMe === true && m.wasSentByApi === true) return true;
    const [nova] = await receber(db, n, [evento], false);
    if (nova && !nova.saida && Date.parse(nova.criada_em) >= Date.now() - 60000) {
      aguardar(atenderMensagem(db, n, nova, chaveAmbiente, aguardar));
    }
    if (nova && nova.tipo !== "texto") {
      // O registro já está salvo. Se o download falhar, o operador pode tentar de novo.
      aguardar(baixar(db, n, nova).catch(() => undefined));
    }
  }
  return true;
}

// O navegador informa somente conversas. O telefone vem do vínculo verificado desta linha.
async function atualizarPerfis(db: SupabaseClient, n: Numero, ids: unknown) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 5) throw new Falha("Escolha até cinco conversas.");
  if (n.estado !== "conectado") return { atualizados: 0 };
  const { data } = await db.from("chat_caixa").select("contato_id,telefone,perfil_whatsapp_em")
    .eq("numero_id", n.id).in("id", ids.map(validarId)).throwOnError();
  const contatos = data.filter(c => !c.perfil_whatsapp_em || Date.parse(c.perfil_whatsapp_em) < Date.now() - CACHE_PERFIL);
  if (!contatos.length || (await status(db, n)).estado !== "conectado") return { atualizados: 0 };
  const resultados = await Promise.allSettled(contatos.map(async c => {
    const chat = objeto(await uazapi(n, "/chat/details", { number: c.telefone, preview: true }));
    const telefone = telefoneJid(chat.wa_chatid) ?? telefoneJid(texto(chat.phone).replace(/[ ().-]/g, ""));
    if (chat.wa_isGroup || !telefone || !mesmoDestino(c.telefone, telefone)) return false;
    const { nome, foto } = perfilWhatsApp(chat);
    const contato = db.from("chat_contatos").update({
      ...(nome && { nome_whatsapp: nome }),
      ...((foto || chat.image === "" || chat.imagePreview === "") && { foto_whatsapp: foto }),
      perfil_whatsapp_em: new Date().toISOString(),
    }).eq("id", c.contato_id).eq("telefone", c.telefone);
    await (c.perfil_whatsapp_em ? contato.eq("perfil_whatsapp_em", c.perfil_whatsapp_em) :
      contato.is("perfil_whatsapp_em", null)).throwOnError();
    return true;
  }));
  return { atualizados: resultados.filter(r => r.status === "fulfilled" && r.value).length };
}

async function abrir(db: SupabaseClient, n: Numero, telefone: string) {
  if (!/^55[1-9]\d{9,10}$/.test(telefone)) throw new Falha("Informe um número brasileiro com DDD.");
  const verificados = await uazapi(n, "/chat/check", { numbers: [telefone] });
  const contato = verificados?.[0];
  const destino = telefoneJid(contato?.jid);
  if (contato?.isInWhatsapp !== true || !destino || !mesmoDestino(telefone, destino) ||
      (n.telefone && mesmoDestino(n.telefone, destino))) throw new Falha("Confira o WhatsApp do destinatário.");
  const { data: id } = await db.rpc("chat_abrir", {
    p_numero_id: n.id, p_telefone: destino, p_nome_whatsapp: nomeContato(contato.verifiedName), p_consulta: telefone,
  }).throwOnError();
  return { id, telefone: destino };
}

// O webhook costuma chegar primeiro. Se faltar o recibo, consulte o rastreamento
// sem repetir o POST de envio nem transformar aceite da fila em entrega.
async function acompanharEnvio(db: SupabaseClient, n: Numero, id: string, telefone: string) {
  for (const espera of [12000, 35000]) {
    await new Promise(resolve => setTimeout(resolve, espera));
    const { data, error } = await db.from("chat_mensagens").select("estado").eq("numero_id",n.id).eq("id",id).maybeSingle();
    if (error) continue;
    if (data?.estado !== "enviando") return;
    try {
      const r = await uazapi(n, "/message/find", { track_source: "seucookie", track_id: id, limit: 2 });
      const m = Array.isArray(r.messages) && r.messages.length === 1 && r.messages[0];
      const destino = telefoneJid(m?.chatid ?? m?.chatId);
      if (!destino || !mesmoDestino(destino,telefone) || m.track_id !== id || m.track_source !== "seucookie"
          || !m.fromMe || !/^(sent|delivered|delivery|read|played|failed|cancelled|canceled)$/i.test(texto(m.status))) continue;
      const externo_id = idExterno(m);
      const estado = estadoEnvio(m.status);
      if (!externo_id && estado !== "falhou") continue;
      await db.from("chat_mensagens").update({ estado, ...(externo_id && { externo_id }) })
        .eq("numero_id",n.id).eq("id",id).eq("estado","enviando").throwOnError();
      return;
    } catch { /* O recibo ainda pode chegar pelo webhook. */ }
  }
  await db.from("chat_mensagens").update({ estado: "incerta" }).eq("numero_id",n.id).eq("id",id).eq("estado","enviando");
}

async function enviar(db: SupabaseClient, n: Numero, conversaId: string, id: string, mensagem: string, file?: File,
  origem?: { resposta_agente_a: string; decisao_agente?: string; nota_agente?: object; proposta_agente?: object; confirmarProposta?: string } | { via_kanban: true },
  fila?: (tarefa: Promise<unknown>) => void) {
  const tipo = file && tipoArquivo(file.type);
  if (file && (!tipo || file.size < 1 || file.size > MAX_ANEXO)) throw new Falha("Confira o formato e o tamanho do anexo (até 10 MB).");
  if ((!file && !mensagem) || mensagem.length > (file ? 1024 : 4096)) throw new Falha("Confira o tamanho da mensagem.");
  const comLink = !file && /https?:\/\//i.test(mensagem) && !mensagem.includes("/cadastro#");
  // A titularidade da linha continua sendo validada a cada envio. As leituras independentes
  // acontecem enquanto a UAZAPI confirma o número, antes de reservar a mensagem.
  const [atual, { data: conversa }, preferencias] = await Promise.all([
    status(db, n),
    db.from("chat_caixa").select("telefone").eq("id", conversaId).eq("numero_id", n.id).single().throwOnError(),
    comLink ? db.from("chat_agente").select("previa_links").single().throwOnError() : null,
  ]);
  if (atual.estado !== "conectado") throw new Falha("Reconecte o número de WhatsApp antes de enviar.");

  // A reserva vem antes do efeito externo. Repetir o mesmo POST não reenvia o WhatsApp.
  let reservada = false;
  if (origem && "resposta_agente_a" in origem && origem.confirmarProposta) {
    const { data, error } = await db.rpc("chat_confirmar_pedido", {
      p_numero: n.id, p_conversa: conversaId, p_entrada: origem.resposta_agente_a,
      p_proposta: origem.confirmarProposta, p_saida: id,
    });
    if (error) {
      // Somente falhas de negócio com rollback conhecido permitem enviar um
      // aviso. Um timeout ou perda da reserva nunca repete o fechamento.
      if (!["P0201","P0202","P0203"].includes(error.code)) throw error;
      if (error.code === "P0203") mensagem = "Preciso conferir um pedido que já está no sistema para evitar uma duplicação.\n\n" + mensagem;
      if (error.code === "P0202") mensagem = "O preço ou a disponibilidade mudou e não consegui fechar com o resumo anterior.\n\n" + mensagem;
      origem = { resposta_agente_a: origem.resposta_agente_a, decisao_agente: "pedido" };
    } else {
      if (typeof data !== "string" || !data) throw new Falha("Confira o resultado do pedido antes de responder.");
      mensagem = data;
      reservada = true;
    }
  }
  const { error } = reservada ? { error: null } : await db.from("chat_mensagens").insert({
    id, numero_id: n.id, conversa_id: conversaId, saida: true, estado: "enviando", texto: mensagem, ...origem,
    tipo: tipo ?? "texto", mime: file?.type || null, arquivo_nome: file ? nomeArquivo(file.name) : null,
  });
  if (error?.code === "23505") {
    const { data } = await db.from("chat_mensagens").select("estado")
      .eq("id", id).eq("conversa_id", conversaId).eq("saida", true).single().throwOnError();
    return { id, estado: data.estado as string };
  }
  if (error) throw error;
  let tentou = false;
  try {
    let anexo;
    if (file && tipo) {
      const caminho = `${conversaId}/${id}`;
      const storage = db.storage.from(bucket);
      const { error: falha } = await storage.upload(caminho, file, { contentType: file.type });
      if (falha) throw new Falha("Não foi possível guardar o arquivo.");
      await db.from("chat_mensagens").update({ arquivo: caminho }).eq("id", id).throwOnError();
      const { data } = await storage.createSignedUrl(caminho, 300);
      if (!data) throw new Falha("Não foi possível preparar o anexo.");
      anexo = { tipo, url: data.signedUrl, mime: file.type, nome: nomeArquivo(file.name) };
    }
    const { rota, corpo } = envio(conversa.telefone, id, mensagem, anexo);
    if ("linkPreview" in corpo) corpo.linkPreview = preferencias?.data.previa_links === true;
    corpo.async = !!fila;
    tentou = true;
    const retorno = await uazapi(n, rota, corpo);
    const externo_id = idExterno(retorno);
    const estado = estadoEnvio(retorno.status);
    if (estado === "falhou") throw new Falha("O WhatsApp recusou a mensagem.");
    if (fila && (!externo_id || !/^(sent|delivered|delivery|read|played)$/i.test(texto(retorno.status)))) {
      if (externo_id) await db.from("chat_mensagens").update({ externo_id }).eq("id",id).eq("estado","enviando").throwOnError();
      fila(acompanharEnvio(db, n, id, conversa.telefone));
      return { id, estado: "enviando" };
    }
    if (!externo_id || estado === "enviando") throw new Error("Sem confirmação");
    await db.from("chat_mensagens").update({ externo_id, estado }).eq("id", id)
      .eq("estado", "enviando").throwOnError();
    return { id, estado };
  } catch (error) {
    const incerta = tentou && !(error instanceof Falha);
    if (incerta && fila && origem && "resposta_agente_a" in origem) {
      // A UAZAPI pode entregar o recibo depois de o POST expirar. Mantém a
      // reserva até consultar o rastreio, sem repetir a mensagem nem a venda.
      fila(acompanharEnvio(db, n, id, conversa.telefone));
      return { id, estado: "enviando" };
    }
    const estado = incerta ? "incerta" : "falhou";
    await db.from("chat_mensagens").update({ estado }).eq("id", id).eq("estado", "enviando");
    return { id, estado, erro: incerta ? "Envio sem confirmação. Confira no WhatsApp antes de repetir." :
      error instanceof Falha ? error.message : "Não foi possível preparar a mensagem." };
  }
}

async function automacao(db: SupabaseClient, entrada: Dados, manual: boolean) {
  const id = validarId(entrada.id);
  const { data: job } = await db.from("chat_disparos").select("*").eq("id", id).maybeSingle().throwOnError();
  if (!job || (!manual && (!entrada.chave || entrada.chave !== job.chave))) throw new Falha("Disparo inválido.");
  if (job.estado !== "pendente" && !(manual && job.estado === "falhou")) return { estado: job.estado };
  const [{ data: regra }, { data: pedido }, { data: cliente }] = await Promise.all([
    db.from("chat_automacoes").select("*").eq("id", job.automacao_id).maybeSingle().throwOnError(),
    db.from("pedidos").select("cliente_id,valor_total,status,tipo_venda,origem").eq("id", job.pedido_id).maybeSingle().throwOnError(),
    db.from("fidelidade_clientes").select("nome,telefone,cookies_no_cartao").eq("cliente_id", job.cliente_id).maybeSingle().throwOnError(),
  ]);
  const interno = job.destino === "equipe";
  const autorizado = interno && regra?.destino_id ? (await db.from("chat_destinos_internos")
    .select("telefone").eq("id",regra.destino_id).maybeSingle().throwOnError()).data : null;
  const comprador = "55" + texto(cliente?.telefone).replace(/^55(?=\d{10,11}$)/, "");
  const contatoValido = interno ? autorizado?.telefone === job.telefone && !mesmoDestino(comprador, job.telefone)
    : cliente?.telefone === job.telefone;
  if (!regra?.ativa || regra.numero_id !== job.numero_id || regra.ao_criar !== job.ao_criar || (!regra.ao_criar && regra.etapa !== job.etapa) ||
    (interno ? regra.mensagem_interna !== job.mensagem || job.cartao : regra.mensagem !== job.mensagem || regra.cartao !== job.cartao) ||
    pedido?.status !== job.etapa || pedido?.tipo_venda !== "varejo" || pedido.cliente_id !== job.cliente_id ||
    !cliente || !contatoValido || (regra.origem && regra.origem !== pedido.origem)) {
    await db.from("chat_disparos").update({
      estado: "ignorado", erro: "A regra, o pedido ou o contato mudou.", atualizado_em: new Date().toISOString(),
    }).eq("id", id).eq("estado", job.estado).throwOnError();
    return { estado: "ignorado" };
  }
  if (entrada.acao === "preparar") {
    return {
      pedido: job.pedido_id, etapa: job.etapa, total: pedido.valor_total, nome: cliente.nome,
      saldo: interno ? 0 : cliente.cookies_no_cartao, mensagem: job.mensagem, cartao: job.cartao,
    };
  }
  const arquivo = entrada.arquivo instanceof File ? entrada.arquivo : undefined;
  if (job.cartao !== Boolean(arquivo) || (arquivo && arquivo.type !== "image/png"))
    throw new Falha("Confira o cartão da automação.");
  const { data: reserva } = await db.from("chat_disparos")
    .update({ estado: "processando", erro: null, atualizado_em: new Date().toISOString() })
    .eq("id", id).eq("estado", job.estado).select("id").maybeSingle().throwOnError();
  if (!reserva) return { estado: "processando" };
  let conversa_id: string | null = null;
  let estado = "falhou";
  let erro: string | null = null;
  let iniciou = false;
  try {
    const n = await numero(db, job.numero_id);
    if (n.estado !== "conectado") throw new Falha("Reconecte a linha de WhatsApp.");
    const nacional = texto(job.telefone).replace(/^55(?=\d{10,11}$)/, "");
    const conversa = await abrir(db, n, "55" + nacional);
    conversa_id = conversa.id;
    const { data: contato } = await db.from("chat_caixa").select("cliente_id,telefone").eq("id", conversa.id).single().throwOnError();
    if (!mesmoDestino(conversa.telefone, contato.telefone) ||
        (interno ? contato.cliente_id === job.cliente_id : contato.cliente_id !== job.cliente_id))
      throw new Falha("Confira o destinatário da automação antes de tentar de novo.");
    iniciou = true;
    const resultado = await enviar(db, n, conversa.id, crypto.randomUUID(), texto(entrada.texto), arquivo, { via_kanban: true });
    estado = resultado.estado === "incerta" ? "incerto" : resultado.estado === "falhou" ? "falhou" : "enviado";
    erro = resultado.erro ?? null;
  } catch (e) {
    if (iniciou && !(e instanceof Falha)) estado = "incerto";
    erro = e instanceof Falha ? e.message : "Sem confirmação do provedor. Confira a conversa.";
  }
  await db.from("chat_disparos").update({ estado, erro, conversa_id, atualizado_em: new Date().toISOString() })
    .eq("id", id).throwOnError();
  return { estado, erro };
}

// O pg_net só acorda um disparo já criado pelo gatilho, sem escolher texto ou destinatário.
// Nenhuma credencial, telefone ou informação do pedido passa pela fila HTTP do banco.
async function avisarKanban(db: SupabaseClient, id: string) {
  const { data } = await db.from("chat_disparos").select("chave").eq("id", id)
    .eq("estado", "pendente").maybeSingle().throwOnError();
  if (!data) return;
  try {
    const r = await fetch(origemCRM + "/api/automacoes", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(58000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, chave: data.chave }),
    });
    if (r.status === 204) return;
  } catch { /* Não repita um envio em andamento, mesmo que a resposta demore. */ }
  await db.from("chat_disparos").update({
    estado: "falhou", erro: "O CRM não confirmou a execução.", atualizado_em: new Date().toISOString(),
  }).eq("id", id).eq("estado", "pendente").throwOnError();
}

function cnpjValido(valor: string) {
  if (!/^\d{14}$/.test(valor) || /^(\d)\1+$/.test(valor)) return false;
  for (const n of [12,13]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(valor[i]) * ((n - 1 - i) % 8 + 2);
    const resto = soma % 11;
    if (Number(valor[n]) !== (resto < 2 ? 0 : 11 - resto)) return false;
  }
  return true;
}

async function executar(db: SupabaseClient, config: Config, entrada: Dados, gerencia: boolean, aguardar: (t: Promise<unknown>) => void) {
  const acao = entrada.acao;
  if (acao === "preparar" || acao === "disparar") return automacao(db, entrada, true);
  if (acao === "convite") {
    const { data } = await db.rpc("chat_criar_convite", { p_conversa: validarId(entrada.conversaId) }).throwOnError();
    if (!data) throw new Falha("Confira o telefone brasileiro e o vínculo do cliente antes de gerar o link.");
    return { convite: data };
  }
  if (acao === "listarInstancias") {
    const lista = await instanciasServidor(credencialUazapi(entrada, true));
    return { instancias: lista.map(i => i.opcao) };
  }
  if (acao === "adicionar") return adicionar(db, config, entrada);
  if (acao === "pix") {
    const cnpj = texto(entrada.cnpj).replace(/[ ./-]/g, "");
    const nome = texto(entrada.nome);
    if (entrada.cnpj !== undefined && (!cnpjValido(cnpj) || !/^[\p{L}\d .&’-]{2,80}$/u.test(nome)))
      throw new Falha("Confira o CNPJ da chave Pix e o nome do recebedor.");
    const { data } = await db.rpc("chat_pix", entrada.remover === true ? { p_cnpj: "" } :
      cnpj ? { p_cnpj: cnpj, p_favorecido: nome } : {}).throwOnError();
    return { pix: data && { nome: data.nome, final: data.final } };
  }
  if (acao === "configuracao") return {
    openai: Boolean(config.openai) || (await db.rpc("chat_openai_configurada").throwOnError()).data === true,
    ambiente: Boolean(config.openai), gerencia,
    ...(gerencia && entrada.comPix === true && { pix: (await db.rpc("chat_pix").throwOnError()).data }),
    criacaoDireta: gerencia && Boolean(config.admin && config.servidor),
  };
  if (acao === "sugerir" || acao === "gerarNota") {
    const chave = config.openai || await segredo(db, "openai");
    if (!chave) throw new Falha("Configure a chave da OpenAI em Agente.");
    if (acao === "gerarNota") return gerarNota(db, chave, validarId(entrada.conversaId), validarId(entrada.mensagemId));
    const conversa = entrada.conversaId ? validarId(entrada.conversaId) : "";
    if (!conversa && !texto(entrada.teste)) throw new Falha("Escreva uma pergunta de teste.");
    return sugerir(db, chave, conversa, texto(entrada.teste), { historicoTeste: entrada.historicoTeste });
  }
  if (acao === "chave") {
    const chave = texto(entrada.chave);
    if (config.openai || (!/^sk-[\w-]{15,500}$/.test(chave) && !(entrada.remover === true && !chave)))
      throw new Falha("Confira a chave da OpenAI.");
    await segredo(db, "openai", chave);
    if (!chave) await db.from("chat_conversas").update({
      agente_desde: null, agente_entrada: null, agente_inicio: null, aviso_repasse: "O agente está sem a chave da OpenAI.",
    }).eq("atendimento", "aguardando").or("agente_desde.not.is.null,agente_entrada.not.is.null").throwOnError();
    return { ok: true };
  }
  const n = await numero(db, entrada.numeroId);
  switch (acao) {
    case "passarAgente": return passarAgente(db, n, entrada, config, aguardar);
    case "status": return status(db, n);
    case "conectar": return conectar(db, n, config.url);
    case "removerAcesso": {
      // Apagar a credencial e pausar os disparos não depende da disponibilidade do provedor.
      await segredo(db, n.id, "");
      try {
        const { atual } = await webhookDaLoja(n, config.url);
        if (atual?.id) await uazapi(n, "/webhook", { action: "delete", id: atual.id });
        return { ok: true, webhookRemovido: !atual || Boolean(atual.id) };
      } catch {
        return { ok: true, webhookRemovido: false };
      }
    }
    case "desconectar": {
      await uazapi(n, "/instance/disconnect", {});
      return status(db, n, { instance: { status: "disconnected" } });
    }
    case "perfis": return atualizarPerfis(db, n, entrada.conversas);
    case "abrir":
      if ((await status(db, n)).estado !== "conectado") throw new Falha("Reconecte o WhatsApp.");
      return abrir(db, n, texto(entrada.telefone));
    case "sincronizar": {
      const atual = await status(db, n);
      if (atual.estado !== "conectado") throw new Falha("Reconecte o WhatsApp antes de importar.");
      const { messages } = await uazapi(n, "/message/find", { limit: 100, offset: 0 });
      if (!Array.isArray(messages)) throw new Falha("Histórico indisponível.");
      const eventos = messages.map((message) => ({ message, owner: atual.telefone }));
      const novas = await receber(db, n, eventos, true);
      for (const evento of eventos) {
        if (texto(evento.message.edited) || texto(evento.message.status).toLowerCase() === "deleted")
          await revisaoDoWhatsApp(db, n, evento);
      }
      return { total: novas.length };
    }
    case "editar":
    case "apagar": return alterarMensagem(db, n, entrada);
    case "enviar": return enviar(db, n, validarId(entrada.conversaId), validarId(entrada.id),
      texto(entrada.texto), entrada.arquivo instanceof File ? entrada.arquivo : undefined,
      undefined, entrada.fila === "sim" ? aguardar : undefined);
    case "baixar": {
      const { data } = await db.from("chat_mensagens").select("id,externo_id,tipo,conversa_id,arquivo")
        .eq("id", validarId(entrada.id)).eq("numero_id", n.id).is("apagada_em", null).maybeSingle().throwOnError();
      if (!data) throw new Falha("Mensagem indisponível.");
      if (data.arquivo) return { arquivo: data.arquivo };
      if (!data.externo_id || data.tipo === "texto") throw new Falha("Anexo indisponível.");
      return baixar(db, n, data);
    }
    default: throw new Falha("Operação inválida.");
  }
}

const headers = {
  "Access-Control-Allow-Origin": origemCRM,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Max-Age": "3600",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
function resposta(valor: unknown, status = 200) {
  return Response.json(valor, { status, headers });
}

export async function atender(req: Request, db: SupabaseClient, config: Config, aguardar: (t: Promise<unknown>) => void) {
  const origem = req.headers.get("origin");
  if (origem && origem !== origemCRM) return resposta({}, 403);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return resposta({}, 405);
  const rota = new URL(req.url).pathname;
  const hook = rota.match(/\/webhook\/([a-f0-9-]{36})$/);
  const job = rota.endsWith("/automacao");
  const aviso = rota.endsWith("/kanban");
  const cadastro = rota.endsWith("/cadastro");
  const tamanho = Number(req.headers.get("content-length"));
  if (tamanho > (cadastro ? 2048 : aviso ? 512 : hook ? 2_000_000 : MAX_ANEXO + 50000)) return resposta({}, 413);
  try {
    if (cadastro) {
      const entrada = objeto(await req.json());
      const nome = texto(entrada.nome);
      const telefone = texto(entrada.telefone);
      const convite = texto(entrada.convite);
      if (!uuid.test(convite) || nome.length < 2 || nome.length > 100 || !/^[1-9]\d{9,10}$/.test(telefone))
        return resposta({ ok: false });
      const { data } = await db.rpc("chat_cadastrar", { p_token: convite, p_nome: nome, p_telefone: telefone }).throwOnError();
      return resposta({ ok: data === true });
    }
    if (aviso) {
      const { id } = objeto(await req.json());
      await avisarKanban(db, validarId(id));
      return resposta({ ok: true });
    }
    if (hook) {
      const ok = await webhook(db, hook[1], objeto(await req.json()), aguardar, config.openai);
      return resposta({ ok }, ok ? 200 : 401);
    }
    let gerencia = false;
    if (!job) {
      const jwt = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
      if (!jwt) return resposta({}, 401);
      const { data: { user }, error } = await db.auth.getUser(jwt);
      if (error || !user || user.is_anonymous) return resposta({}, 401);
      const { data } = await db.from("chat_equipe").select("gerencia_integracoes").eq("usuario_id", user.id).maybeSingle().throwOnError();
      if (!data) return resposta({}, 403);
      gerencia = data.gerencia_integracoes === true;
    }
    const entrada = req.headers.get("content-type")?.startsWith("multipart/form-data")
      ? Object.fromEntries(await req.formData()) : objeto(await req.json());
    if (job) {
      if (entrada.acao !== "preparar" && entrada.acao !== "disparar") return resposta({}, 400);
      return resposta(await automacao(db, entrada, false));
    }
    if (acoesRestritas.has(texto(entrada.acao)) && !gerencia) return resposta({}, 403);
    return resposta(await executar(db, config, entrada, gerencia, aguardar));
  } catch (erro) {
    if (hook || job || aviso || cadastro) return resposta({}, erro instanceof Falha ? 403 : 500);
    return resposta({ erro: erro instanceof Falha ? erro.message : "Não foi possível concluir. Confira a conexão e tente novamente." });
  }
}
