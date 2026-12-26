export const MAX_ANEXO = 10 * 1024 * 1024;
export const FORMATOS = {
  imagem: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  video: ["video/mp4"],
  audio: ["audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/webm", "audio/x-m4a", "audio/aac"],
  documento: [
    "application/pdf", "text/plain", "text/csv", "application/zip", "application/msword",
    "application/vnd.ms-excel", "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
};

export type Midia = keyof typeof FORMATOS;
export function tipoArquivo(mime: string) {
  return (Object.keys(FORMATOS) as Midia[]).find((tipo) =>
    FORMATOS[tipo].includes(mime.split(";")[0].trim().toLowerCase())
  );
}

export function nomeArquivo(valor: string) {
  return valor.replace(/[/\\\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "_").trim().slice(-160) || "anexo";
}

export function servidorValido(url: string) {
  return /^https:\/\/[a-z0-9-]+\.uazapi\.com$/i.test(url);
}

export function telefoneJid(valor: unknown) {
  if (typeof valor !== "string") return null;
  return valor.match(/^\+?([1-9]\d{7,14})(?::\d+)?(?:@(?:s\.whatsapp\.net|c\.us))?$/)?.[1] ?? null;
}

// A consulta do provedor pode devolver um número móvel brasileiro sem o nono dígito.
export function mesmoDestino(consulta: string, jid: string) {
  const normalizar = (numero: string) => numero.replace(/^(55[1-9]\d)9(?=[6-9]\d{7}$)/, "$1");
  return normalizar(consulta) === normalizar(jid);
}

export type Dados = Record<string, unknown>;
export function objeto(x: unknown): Dados {
  return x && typeof x === "object" && !Array.isArray(x) ? x as Dados : {};
}
export function texto(x: unknown) {
  return typeof x === "string" ? x.replaceAll("\0", "").trim() : "";
}

export function nomeContato(...valores: unknown[]) {
  for (const valor of valores) {
    const nome = texto(valor).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
    if (!nome || /^(?:null|undefined|unknown|desconhecido|sem nome|contato|cliente|whatsapp|não informado)$/i.test(nome)
      || /@(?:lid|s\.whatsapp\.net|c\.us)$/i.test(nome) || /^[\d\s.()+~-]+$/.test(nome)) continue;
    return Array.from(nome).slice(0, 100).join("");
  }
  return null;
}

export function fotoWhatsApp(...valores: unknown[]) {
  for (const valor of valores) {
    const url = texto(valor);
    if (url.length <= 2048 && /^https:\/\/(?:[a-z0-9-]+\.)+(?:whatsapp\.net|fbcdn\.net)\/[^\s\\]+$/i.test(url))
      return url;
  }
  return null;
}

export function perfilWhatsApp(chat: Dados, remetente?: Dados) {
  return {
    nome: nomeContato(remetente?.senderName, remetente?.pushName, chat.wa_name, chat.wa_contactName, chat.business_name, chat.name),
    foto: fotoWhatsApp(chat.imagePreview, chat.image, chat.profilePicUrl),
  };
}

export const CACHE_PERFIL = 12 * 60 * 60_000;
export const PRAZO_EDICAO = 15 * 60_000;

export function conexao(dados: Dados) {
  const instancia = objeto(dados.instance);
  const status = objeto(dados.status);
  const jid = status.jid ?? dados.jid;
  const telefone = telefoneJid(objeto(jid).user) ?? telefoneJid(jid) ??
    telefoneJid(instancia.owner) ?? telefoneJid(dados.owner);
  const qr = texto(instancia.qrcode || dados.qrcode || dados.base64).replace(/^data:image\/png;base64,/, "");
  const qrcode = qr.length < 300000 && /^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(qr)
    ? `data:image/png;base64,${qr}` : null;
  const conectado = instancia.status === "connected" ||
    (status.connected === true && status.loggedIn !== false) || dados.loggedIn === true;
  const estado = conectado ? "conectado"
    : (instancia.status === "connecting" || qrcode || dados.response === "Connecting") ? "conectando" : "desconectado";
  return { estado, telefone, qrcode: conectado ? null : qrcode };
}

export function idExterno(m: Dados) {
  return texto(m.messageid || m.messageId) || texto(m.id).split(":").pop() || "";
}

export function estadoEnvio(valor: unknown) {
  switch (texto(valor).toLowerCase()) {
    case "queued": case "pending": case "processing": return "enviando";
    case "read": case "played": return "lida";
    case "delivered": case "delivery": return "entregue";
    case "failed": case "canceled": case "cancelled": return "falhou";
    default: return "enviada";
  }
}

export function mensagemWhatsApp(dados: Dados) {
  const m = objeto(dados.message);
  const chat = objeto(dados.chat);
  const jid = texto(m.chatid || m.chatId);
  const saida = m.fromMe === true;
  const kind = texto(m.messageType || m.type).toLowerCase();
  if (typeof m.fromMe !== "boolean" || m.isGroup || chat.wa_isGroup || texto(m.edited) || texto(m.status).toLowerCase() === "deleted" ||
      /@(g\.us|broadcast|newsletter)$/i.test(jid) ||
      /^(?:protocol|reaction|edited|senderkeydistribution)(?:message)?$/.test(kind)) return null;

  // @lid é um identificador interno. Nunca o use como telefone ou o remetente da loja como destino.
  const telefone = telefoneJid(jid) ?? telefoneJid(chat.wa_chatid) ??
    (!saida ? telefoneJid(m.sender_pn) ?? telefoneJid(m.sender) : null);
  const externo_id = idExterno(m);
  if (!telefone || !externo_id || externo_id.length > 256 || telefone === telefoneJid(dados.owner)) return null;
  if (m.owner && telefoneJid(m.owner) !== telefoneJid(dados.owner)) return null;
  const numeroChat = telefoneJid(chat.wa_chatid);
  const perfil = perfilWhatsApp(numeroChat && !mesmoDestino(numeroChat, telefone) ? {} : chat, saida ? undefined : m);
  const c = objeto(m.content);
  const mime = texto(c.mimetype || m.mimetype).split(";")[0].toLowerCase().slice(0, 120);
  const tipo = /document/.test(kind) ? "documento"
    : /image|sticker/.test(kind) ? "imagem"
    : /video|ptv/.test(kind) ? "video"
    : /audio|ptt/.test(kind) ? "audio"
    : tipoArquivo(mime) ?? "texto";
  const corpo = texto(m.text) || texto(m.body) || texto(c.caption) || texto(c.text) ||
    (tipo === "texto" ? texto(m.content) || "[Mensagem sem texto]" : "");
  const data = Number(m.messageTimestamp || m.timestamp);
  const ms = data < 1e12 ? data * 1000 : data;
  const agora = Date.now();
  return {
    telefone, externo_id, saida, tipo, mime: mime || null,
    nome: perfil.nome, foto: perfil.foto,
    texto: corpo.slice(0, 16000),
    estado: saida ? estadoEnvio(m.status) : "recebida",
    arquivo_nome: tipo === "texto" ? null : nomeArquivo(texto(c.fileName || c.title || m.fileName) || tipo),
    criada_em: new Date(ms > 0 && ms <= agora + 60000 ? ms : agora).toISOString(),
  };
}

export function envio(numero: string, id: string, mensagem: string, arquivo?: {
  tipo: Midia; url: string; mime: string; nome: string;
}) {
  const base = { number: numero, text: mensagem, track_source: "seucookie", track_id: id, delay: 0, async: false };
  if (!arquivo) return { rota: "/send/text", corpo: { ...base, linkPreview: /https?:\/\//i.test(mensagem) } };
  const tipos = { imagem: "image", documento: "document", audio: "audio", video: "video" };
  return { rota: "/send/media", corpo: {
    ...base, type: tipos[arquivo.tipo], file: arquivo.url, mimetype: arquivo.mime, docName: arquivo.nome,
  } };
}
