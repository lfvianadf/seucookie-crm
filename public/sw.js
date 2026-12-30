// O CRM e seus dados vêm sempre da rede. Este worker só recebe notificações.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function destino(dados) {
  if (uuid.test(dados?.conversa)) return "/chat?conversa=" + dados.conversa;
  if (uuid.test(dados?.pedido) && /^\d{4}-(0[1-9]|1[0-2])$/.test(dados.mes))
    return "/pedidos?mes=" + dados.mes + "&pedido=" + dados.pedido;
  if (dados?.teste === "sim") return "/configuracoes?aba=notificacoes";
  return "/";
}

self.addEventListener("push", event => {
  let dados;
  try { dados = event.data?.json(); } catch { dados = null; }
  const url = destino(dados);
  event.waitUntil(self.registration.showNotification(dados?.titulo || "Seu Cookie", {
    body: dados?.texto || "Abra o CRM para ver as novidades.",
    lang: "pt-BR",
    icon: "/icon-192.png",
    tag: url,
    renotify: true,
    data: { pedido: dados?.pedido, mes: dados?.mes, conversa: dados?.conversa, teste: dados?.teste },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = destino(event.notification.data);
  event.waitUntil((async () => {
    const janelas = await self.clients.matchAll({ type: "window" });
    const app = janelas.find(j => !/^\/(login|cadastro|oauth)(\/|$)/.test(new URL(j.url).pathname));
    if (app) {
      try {
        if (!app.focused) await app.focus();
        app.postMessage({ tipo: "abrir-notificacao", url });
        return;
      } catch { /* Uma janela suspensa pode ter sido descartada pelo sistema. */ }
    }
    await self.clients.openWindow(url);
  })());
});
