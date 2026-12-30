export function instalado() {
  return matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function registrarWorker() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

export async function desligarPushLocal() {
  const registro = await navigator.serviceWorker?.getRegistration();
  if (!registro) return;
  const sub = await registro.pushManager?.getSubscription();
  await sub?.unsubscribe();
  const avisos = await registro.getNotifications?.();
  avisos?.forEach(aviso => aviso.close());
}

// Só estes links podem ser retomados depois do login.
export function destinoNotificacao(destino: unknown) {
  if (typeof destino !== "string") return;
  if (destino === "/configuracoes?aba=notificacoes" ||
    /^\/(chat\?conversa=|pedidos\?mes=\d{4}-(0[1-9]|1[0-2])&pedido=)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(destino))
    return destino;
}
