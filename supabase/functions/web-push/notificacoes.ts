import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPushPayload, type PushSubscription } from "@block65/webcrypto-web-push";
import { nomeContato } from "../chat-whatsapp/whatsapp.ts";

const origem = "https://admin.sigaseucookie.com.br";
const headers = {
  "Access-Control-Allow-Origin": origem,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
type Chaves = { publicKey: string; privateKey: string };
type Alvo = PushSubscription & { id: string };
type Evento = {
  tipo: "mensagem" | "pedido";
  dados: { id: string; nome?: string; cliente?: string; whatsapp?: string; origem?: string; mes?: string };
  config: Chaves;
  alvos: Alvo[];
};

async function criarConfig(url: string) {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const { d } = await crypto.subtle.exportKey("jwk", par.privateKey);
  const publicKey = btoa(String.fromCharCode(...raw)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return { url: url + "/functions/v1/web-push", publicKey, privateKey: d };
}

// O endpoint é fornecido pelo aparelho. Só aceitamos provedores de push e nunca seguimos redirecionamentos.
function inscricao(valor: PushSubscription | null): PushSubscription | null {
  const endpoint = valor?.endpoint;
  const { auth, p256dh } = valor?.keys ?? {};
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !URL.canParse(endpoint) ||
      typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth) ||
      typeof p256dh !== "string" || !/^B[A-Za-z0-9_-]{86}$/.test(p256dh)) return null;
  const u = new URL(endpoint);
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || u.pathname === "/" ||
      !(u.hostname === "fcm.googleapis.com" || u.hostname.endsWith(".push.apple.com") ||
        u.hostname.endsWith(".push.services.mozilla.com") || u.hostname.endsWith(".notify.windows.com"))) return null;
  return { endpoint, expirationTime: null, keys: { auth, p256dh } };
}

export function aviso({ tipo, dados }: Pick<Evento, "tipo" | "dados">) {
  const nome = nomeContato(dados.nome, dados.cliente, dados.whatsapp)?.split(" ")[0].slice(0, 35);
  if (tipo === "mensagem") return {
    titulo: "WhatsApp", texto: (nome || "Um cliente") + " enviou uma mensagem.", conversa: dados.id,
  };
  const canal = dados.origem === "site" ? " pelo site" : dados.origem === "whatsapp" ? " pelo WhatsApp" :
    dados.origem === "ifood" ? " pelo iFood" : "";
  return {
    titulo: "Novo pedido" + canal, texto: nome ? "Pedido de " + nome + "." : "Toque para ver o pedido.",
    pedido: dados.id, mes: dados.mes,
  };
}

async function enviar(db: SupabaseClient, alvo: Alvo, config: Chaves, dados: Record<string, string | undefined>) {
  const sub = inscricao(alvo);
  if (!sub) throw new Error("Inscrição inválida");
  const envio = await buildPushPayload({
    data: JSON.stringify(dados), options: { ttl: 900, urgency: "high" },
  }, sub, { subject: origem, publicKey: config.publicKey, privateKey: config.privateKey });
  async function publicar(endpoint: string) {
    const resposta = await fetch(endpoint, { ...envio, redirect: "error", signal: AbortSignal.timeout(8000) });
    await resposta.body?.cancel();
    return resposta;
  }
  let resposta = await publicar(sub.endpoint);
  if (resposta.status >= 500 && !resposta.headers.has("Retry-After")) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    resposta = await publicar(sub.endpoint);
  }
  if (resposta.status === 404 || resposta.status === 410) {
    await db.rpc("push_expirar", { p_id: alvo.id }).throwOnError();
    return false;
  }
  if (!resposta.ok) throw new Error("Falha no provedor");
  return true;
}

export async function atender(req: Request, db: SupabaseClient, url: string) {
  const responder = (status: number, body = {}) => Response.json(body, { status, headers });
  const cliente = req.headers.get("origin");
  if (cliente && cliente !== origem) return responder(403);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return responder(405);
  if (Number(req.headers.get("content-length")) > 8192) return responder(413);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return responder(400);
  try {
    if (!cliente && typeof body.evento === "string" && uuid.test(body.evento)) {
      // Só o registro reservado no banco define o conteúdo e os destinatários.
      const { data } = await db.rpc("push_consumir", { p_evento: body.evento }).throwOnError();
      if (!data) return responder(202);
      const evento: Evento = data;
      const mensagem = aviso(evento);
      const resultados = await Promise.allSettled(evento.alvos.map(alvo => enviar(db, alvo, evento.config, mensagem)));
      const falhas = resultados.filter(r => r.status === "rejected").length;
      if (falhas) console.error("Falhas na entrega Web Push", falhas);
      return responder(falhas ? 502 : 202);
    }

    const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return responder(401);
    const { data } = await db.auth.getClaims(token);
    const usuario = data?.claims;
    if (!usuario || usuario.role !== "authenticated" || usuario.is_anonymous || !usuario.session_id) return responder(401);
    const acao = body.acao;
    const sub = inscricao(body.inscricao);
    if (!["consultar", "ativar", "desativar", "testar"].includes(acao) || (!sub && acao !== "consultar"))
      return responder(400);

    const params = { p_usuario: usuario.sub, p_sessao: usuario.session_id, p_acao: acao, p_inscricao: sub };
    let { data: estado } = await db.rpc("push_dispositivo", params).throwOnError();
    if (estado?.inicializar) {
      const config = await criarConfig(url);
      ({ data: estado } = await db.rpc("push_dispositivo", { ...params, p_config: config }).throwOnError());
    }
    if (!estado) return responder(403);
    let ativa = !!estado.id;
    if (acao === "testar" && sub && ativa) {
      ativa = await enviar(db, { ...sub, id: estado.id }, estado, {
        titulo: "Seu Cookie", texto: "As notificações estão funcionando neste aparelho.", teste: "sim",
      });
    }
    return responder(200, { ativa, publicKey: estado.publicKey });
  } catch {
    console.error("Não foi possível processar a notificação.");
    return responder(500);
  }
}
