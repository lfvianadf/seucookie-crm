import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { destinoNotificacao } from "../src/lib/pwa.ts";

test("o PWA não intercepta o CRM e só abre destinos internos pelo aviso e pelo login", async () => {
  const listeners = {}, abertas = [], mensagens = [];
  let exibida, janelas = [];
  const worker = {
    addEventListener: (tipo, fn) => { listeners[tipo] = fn; },
    registration: { showNotification: (titulo, opcoes) => { exibida = { titulo, ...opcoes }; } },
    clients: { matchAll: async () => janelas, openWindow: url => abertas.push(url) },
  };
  runInNewContext(await readFile("public/sw.js", "utf8"), { self: worker, URL });
  assert.equal(listeners.fetch, undefined);
  const disparar = async (tipo, evento) => {
    let tarefa;
    listeners[tipo]({ ...evento, waitUntil: p => { tarefa = p; } });
    await tarefa;
  };
  const id = crypto.randomUUID();
  const chat = "/chat?conversa=" + id;
  const pedido = "/pedidos?mes=2026-12&pedido=" + id;
  const teste = "/configuracoes?aba=notificacoes";
  for (const destino of [chat, pedido, teste]) assert.equal(destinoNotificacao(destino), destino);
  for (const destino of ["//externo.invalid/", "https://externo.invalid/", "/login", pedido + "&admin=1", chat + "/..",
    "/chat?conversa=javascript:alert(1)", "/pedidos?mes=2026-13&pedido=" + id]) assert.equal(destinoNotificacao(destino), undefined);
  await disparar("push", { data: { json: () => ({ titulo: "WhatsApp", texto: "Clara enviou uma mensagem.", conversa: id }) } });
  assert.equal(exibida.titulo, "WhatsApp");
  assert.equal(exibida.tag, chat);
  assert.equal(exibida.icon, "/icon-192.png");
  const clicar = data => disparar("notificationclick", { notification: { data, close() {} } });
  await clicar(exibida.data);
  await clicar({ pedido: id, mes: "2026-12" });
  await clicar({ url: "//externo.invalid", pedido: id, mes: "../" });
  assert.deepEqual(abertas, [chat, pedido, "/"]);
  janelas = [
    { url: "https://crm.test/cadastro", focus: () => assert.fail("cadastro público") },
    { url: "https://crm.test/pedidos", focus: async () => {}, postMessage: m => mensagens.push(m.url) },
  ];
  await clicar({ teste: "sim" });
  assert.deepEqual(mensagens, [teste]);
  assert.equal(abertas.length, 3);
  await disparar("push", { data: { json: () => { throw Error(); } } });
  assert.equal(exibida.titulo, "Seu Cookie");
});
