"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BellRing, X } from "lucide-react";
import { destinoNotificacao, instalado, registrarWorker } from "@/lib/pwa";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";

function emUso() {
  return document.querySelector('dialog[open], [data-editando], [data-rascunho], [aria-busy="true"]');
}

export function Pwa() {
  const pathname = usePathname();
  const [pendente, avisar] = useState(false);
  const [convite, mostrarConvite] = useState(false);

  function dispensar() {
    mostrarConvite(false);
    try { localStorage.setItem("convite-push", "visto"); } catch { /* Armazenamento indisponível. */ }
  }

  useEffect(() => {
    if (!window.isSecureContext || !("serviceWorker" in navigator)) return;
    let ativo = true;
    void registrarWorker().then(registro => {
      if (ativo && instalado() && registro.pushManager && "Notification" in window &&
        Notification.permission === "default" && !localStorage.getItem("convite-push")) mostrarConvite(true);
    }).catch(() => { /* A tela de notificações permite tentar de novo. */ });

    function marcarEdicao(evento: Event) {
      const campo = evento.target;
      if (campo instanceof HTMLElement && !campo.closest('dialog, [data-compositor], input[type="search"]'))
        campo.dataset.editando = "true";
    }

    function abrir(evento: MessageEvent) {
      if (evento.origin !== location.origin || evento.data?.tipo !== "abrir-notificacao") return;
      const destino = destinoNotificacao(evento.data.url);
      if (destino && (!emUso() || confirm("Abrir o aviso e sair desta tela? Alterações não salvas serão perdidas.")))
        location.assign(destino);
    }

    let conferindo = false;
    async function verificar() {
      if (document.hidden || conferindo || !instalado() || process.env.NODE_ENV !== "production") return;
      conferindo = true;
      try {
        const resposta = await fetch("/sw.js", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(10000) });
        const versao = resposta.headers.get("X-CRM-Versao");
        if (!ativo || document.hidden || !resposta.ok || !versao || versao === process.env.NEXT_PUBLIC_CRM_VERSAO) return;
        if (emUso()) avisar(true);
        else location.reload();
      } catch { /* Sem rede, mantenha a tela atual até a próxima verificação. */ }
      finally { conferindo = false; }
    }

    navigator.serviceWorker.addEventListener("message", abrir);
    document.addEventListener("input", marcarEdicao, true);
    document.addEventListener("visibilitychange", verificar);
    window.addEventListener("pageshow", verificar);
    window.addEventListener("online", verificar);
    const intervalo = setInterval(verificar, 60_000);
    return () => {
      ativo = false;
      clearInterval(intervalo);
      navigator.serviceWorker.removeEventListener("message", abrir);
      document.removeEventListener("input", marcarEdicao, true);
      document.removeEventListener("visibilitychange", verificar);
      window.removeEventListener("pageshow", verificar);
      window.removeEventListener("online", verificar);
    };
  }, []);

  if (!pendente && convite && Notification.permission === "default" && (pathname === "/" || pathname === "/pedidos")) {
    return <div className="mx-auto mb-4 flex max-w-7xl items-center gap-2 rounded-xl border border-border bg-white py-1 pr-1 pl-3">
      <Link href="/configuracoes?aba=notificacoes" onClick={dispensar}
        className="flex min-h-11 flex-1 items-center gap-2.5 rounded-lg text-sm font-semibold text-rosa hover:underline">
        <BellRing aria-hidden className="size-5 shrink-0" />Configurar avisos de pedidos e mensagens
      </Link>
      <IconButton aria-label="Dispensar sugestão de notificações" onClick={dispensar} size="toque"><X /></IconButton>
    </div>;
  }
  if (!pendente) return null;
  return <div role="status" className="mx-auto flex w-full max-w-7xl shrink-0 items-center justify-between gap-3 border-b border-border bg-berinjela-50 px-4 py-2">
    <p className="text-sm text-neutro-700"><strong className="block text-berinjela">Nova versão disponível</strong>Salve antes de atualizar.</p>
    <Button type="button" onClick={() => {
      if (!emUso() || confirm("Atualizar agora? Alterações não salvas serão perdidas.")) location.reload();
    }}>Atualizar</Button>
  </div>;
}
