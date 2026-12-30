import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import type { SupabaseClient } from "@supabase/supabase-js";
import { atender, aviso } from "./notificacoes.ts";

Deno.test("aviso inclui a origem, limita o nome e omite telefones", () => {
  const id = crypto.randomUUID();
  for (const [origem, titulo] of [
    ["site", "Novo pedido pelo site"], ["whatsapp", "Novo pedido pelo WhatsApp"],
    ["ifood", "Novo pedido pelo iFood"], ["manual", "Novo pedido"],
  ]) {
    assert.deepEqual(aviso({ tipo: "pedido", dados: { id, mes: "2026-12", nome: "Clara Silva", origem } }),
      { titulo, texto: "Pedido de Clara.", pedido: id, mes: "2026-12" });
  }
  assert.equal(aviso({ tipo: "mensagem", dados: { id, nome: "5584000000000" } }).texto, "Um cliente enviou uma mensagem.");
  assert.equal(aviso({ tipo: "mensagem", dados: { id, whatsapp: "Clara Souza" } }).texto, "Clara enviou uma mensagem.");
});

Deno.test("Web Push valida a sessão, restringe o teste, cifra a carga e limpa inscrições expiradas", async () => {
  const id = crypto.randomUUID(), sessao = crypto.randomUUID(), url = "https://exemplo.supabase.co";
  const origem = "https://admin.sigaseucookie.com.br";
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const keys = {
    p256dh: Buffer.from(await crypto.subtle.exportKey("raw", par.publicKey)).toString("base64url"),
    auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url"),
  };
  const inscricao = { endpoint: "https://web.push.apple.com/exemplo", keys };
  let chave: { publicKey: string; privateKey: string } | null = null;
  let equipe = false, ativa = false, status = 201, expirou = "";
  const evento = crypto.randomUUID(), chamadas: Request[] = [];
  const db = {
    auth: { getClaims: (token: string) => token === "teste" ?
      { data: { claims: { sub: id, session_id: sessao, role: "authenticated" } } } : { data: null } },
    rpc: (func: string, p: Record<string, unknown>) => ({ throwOnError: () => {
      if (func === "push_expirar") { expirou = String(p.p_id); return {}; }
      if (func === "push_consumir") return { data: p.p_evento === evento ? {
        tipo: "pedido", dados: { id, nome: "Clara", origem: "site", mes: "2026-12" },
        config: chave, alvos: [{ ...inscricao, id }],
      } : null };
      assert.equal(func, "push_dispositivo");
      assert.equal(p.p_usuario, id);
      assert.equal(p.p_sessao, sessao);
      if (!equipe) return { data: null };
      if (p.p_config) chave = p.p_config as typeof chave;
      if (!chave) return { data: { inicializar: true } };
      if (p.p_acao === "ativar") ativa = true;
      if (p.p_acao === "desativar") ativa = false;
      return { data: { ...chave, id: ativa ? id : null } };
    } }),
  } as unknown as SupabaseClient;
  const executar = (body: unknown, token = "teste", origin = origem) => atender(new Request(url, {
    method: "POST", body: JSON.stringify(body),
    headers: { ...(token && { authorization: "Bearer " + token }), ...(origin && { origin }) },
  }), db, url);
  const original = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    chamadas.push(new Request(url, init));
    const resposta = new Response(null, { status });
    if (status === 503) status = 201;
    return Promise.resolve(resposta);
  };
  try {
    const consultar = { acao: "consultar" }, ativar = { acao: "ativar", inscricao }, testar = { acao: "testar", inscricao };
    assert.equal((await executar(consultar, "")).status, 401);
    assert.equal((await executar(consultar, "invalido")).status, 401);
    assert.equal((await executar(consultar, "teste", "https://fora.invalid")).status, 403);
    assert.equal((await executar(consultar)).status, 403);
    equipe = true;
    for (const endpoint of ["http://web.push.apple.com/id", "https://localhost/id", "https://web.push.apple.com.fora.invalid/id",
      "https://usuario@fcm.googleapis.com/id", "https://fcm.googleapis.com:123/id"]) {
      assert.equal((await executar({ ...ativar, inscricao: { endpoint, keys } })).status, 400);
    }
    assert.equal((await executar({ ...ativar, inscricao: { ...inscricao, keys: {} } })).status, 400);
    const primeiro = await (await executar(consultar)).json();
    assert.equal(primeiro.publicKey.length, 87);
    assert.deepEqual(Object.keys(primeiro).sort(), ["ativa", "publicKey"]);
    assert.equal((await (await executar(testar)).json()).ativa, false);
    assert.equal((await executar({ evento: crypto.randomUUID() }, "", "")).status, 202);
    assert.equal(chamadas.length, 0);
    assert.deepEqual(await (await executar(ativar)).json(), { ativa: true, publicKey: primeiro.publicKey });
    assert.equal((await executar(testar)).status, 200);
    assert.equal((await executar({ evento }, "", "")).status, 202);
    assert.equal(chamadas.length, 2);
    for (const req of chamadas) {
      assert.equal(req.url, inscricao.endpoint);
      assert.equal(req.redirect, "error");
      assert.equal(req.headers.get("content-encoding"), "aes128gcm");
      assert.match(req.headers.get("authorization")!, /^vapid t=/);
      assert.equal(req.headers.get("urgency"), "high");
      const corpo = new Uint8Array(await req.arrayBuffer());
      assert.ok(corpo.length > 100);
      assert.doesNotMatch(new TextDecoder().decode(corpo), /Clara|notificações/);
    }
    status = 503;
    assert.equal((await executar(testar)).status, 200);
    assert.equal(chamadas.length, 4);
    assert.equal(expirou, "");
    status = 410;
    assert.equal((await (await executar(testar)).json()).ativa, false);
    assert.equal(expirou, id);
    assert.equal((await (await executar({ ...ativar, acao: "desativar" })).json()).ativa, false);
  } finally {
    globalThis.fetch = original;
  }
});
