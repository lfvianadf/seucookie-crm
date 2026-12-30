"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, ClipboardList, MessagesSquare, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { desligarPushLocal, instalado, registrarWorker } from "@/lib/pwa";
import { Badge, BadgeDot } from "./ui/badge";
import { Button } from "./ui/button";
import { useToast } from "./ui/toast";

type Acao = "ativar" | "desativar" | "testar";
type Situacao = { ativa: boolean; publicKey: string };
type Aparelho = Situacao & { registro: ServiceWorkerRegistration; sub: PushSubscription | null };
type Estado = "carregando" | "instalar" | "incompativel" | "bloqueado" | "falha" | Aparelho;

async function sincronizar(acao: Acao | "consultar", sub: PushSubscription | null) {
  const { data, error } = await createClient().functions.invoke<Situacao>("web-push", {
    body: { acao, inscricao: sub?.toJSON() ?? null },
    signal: AbortSignal.timeout(20000),
  });
  if (error || !data?.publicKey || typeof data.ativa !== "boolean") throw new Error();
  return data;
}

async function consultar(): Promise<Estado> {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !instalado()) return "instalar";
  if (!window.isSecureContext || !("serviceWorker" in navigator) || !("Notification" in window)) return "incompativel";
  if (Notification.permission === "denied") return "bloqueado";
  const worker = await registrarWorker();
  if (!worker.pushManager) return "incompativel";
  const registro = await navigator.serviceWorker.ready;
  const sub = await registro.pushManager.getSubscription();
  const dados = await sincronizar("consultar", sub);
  return { ...dados, registro, sub, ativa: dados.ativa && !!sub && Notification.permission === "granted" };
}

export function Notificacoes() {
  const toast = useToast();
  const [estado, setEstado] = useState<Estado>("carregando");
  const [operacao, setOperacao] = useState<Acao>();
  const [erro, setErro] = useState("");
  const [tentativa, tentar] = useState(0);
  const [app, setApp] = useState<boolean>();

  useEffect(() => {
    if (operacao) return;
    let atual = true;
    function conferir() {
      if (document.hidden) return;
      setApp(instalado());
      consultar().then(dados => { if (atual) setEstado(dados); })
        .catch(() => { if (atual) setEstado("falha"); });
    }
    conferir();
    document.addEventListener("visibilitychange", conferir);
    return () => {
      atual = false;
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [tentativa, operacao]);

  async function executar(acao: Acao) {
    if (typeof estado === "string" || operacao) return;
    setOperacao(acao);
    setErro("");
    let sub = estado.sub;
    try {
      if (acao === "ativar") {
        // No iPhone o pedido de permissão precisa sair diretamente do toque.
        const permissao = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (permissao === "denied") return setEstado("bloqueado");
        if (permissao !== "granted") return setErro("Para receber os avisos, toque em Permitir.");
        if (sub) await sub.unsubscribe();
        const chave = atob(estado.publicKey.replaceAll("-", "+").replaceAll("_", "/"));
        sub = await estado.registro.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: Uint8Array.from(chave, c => c.charCodeAt(0)),
        });
      }
      const dados = await sincronizar(acao, sub);
      if (!dados.ativa) {
        await desligarPushLocal();
        sub = null;
      }
      setEstado({ ...estado, ...dados, sub });
      if (acao === "desativar" && dados.ativa) throw new Error();
      if (acao === "desativar") toast("Notificações desativadas neste aparelho.");
      else if (!dados.ativa) setErro("A inscrição expirou. Ative as notificações novamente.");
      else toast(acao === "testar" ? "Teste enviado a este aparelho." : "Notificações ativadas neste aparelho.");
    } catch {
      if (Notification.permission === "denied") setEstado("bloqueado");
      else setErro("Não foi possível concluir. Confira a conexão e tente novamente.");
    } finally {
      setOperacao(undefined);
    }
  }

  const pronto = typeof estado !== "string";
  const ativa = pronto && estado.ativa;
  const tom = ativa ? "salvia" : "neutral";
  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    <section className="rounded-2xl border border-border bg-white p-4 sm:p-6" aria-labelledby="titulo-notificacoes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-notificacoes" className="text-lg font-semibold tracking-tight">Notificações neste aparelho</h2>
        {pronto && <Badge tone={tom}><BadgeDot tone={tom} />{ativa ? "Ativadas" : "Desativadas"}</Badge>}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-neutro-500">Receba avisos mesmo com o CRM fechado. Toque no aviso para abrir o pedido ou a conversa.</p>
      <ul className="my-5 space-y-4 border-y border-border py-5 text-sm">
        <li className="flex gap-3"><ClipboardList aria-hidden className="mt-0.5 size-5 shrink-0 text-rosa" />
          <div><h3 className="font-semibold">Novos pedidos</h3>
            <p className="mt-0.5 text-neutro-500">Pedidos do site, WhatsApp, iFood e lançamentos manuais.</p></div>
        </li>
        <li className="flex gap-3"><MessagesSquare aria-hidden className="mt-0.5 size-5 shrink-0 text-rosa" />
          <div><h3 className="font-semibold">Mensagens de clientes</h3>
            <p className="mt-0.5 text-neutro-500">O aviso mostra o primeiro nome, quando disponível. O texto fica no chat.</p></div>
        </li>
      </ul>
      {estado === "carregando" && <p role="status" className="text-sm">Verificando permissões…</p>}
      {estado === "instalar" && <p className="text-sm font-medium">Abra o CRM pelo ícone da Tela de Início para ativar os avisos.</p>}
      {estado === "incompativel" && <p className="text-sm text-neutro-700">Este navegador não oferece notificações. Use HTTPS e um navegador atualizado. No iPhone e no iPad, use a versão 16.4 ou posterior.</p>}
      {estado === "bloqueado" && <p role="status" className="text-sm text-atencao-text">Notificações bloqueadas. Permita os avisos do Seu Cookie nos ajustes de notificações do aparelho ou nas permissões do site e volte aqui.</p>}
      {estado === "falha" && <div className="space-y-3">
        <p role="alert" className="text-sm text-erro-text">Não foi possível verificar as notificações.</p>
        <Button type="button" variant="secondary" onClick={() => { setEstado("carregando"); tentar(n => n + 1); }}>Tentar novamente</Button>
      </div>}
      {pronto && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {ativa ? <>
          <Button type="button" loading={operacao === "testar"} disabled={!!operacao} onClick={() => executar("testar")}>
            <BellRing aria-hidden className="size-4" />Enviar teste
          </Button>
          <Button type="button" variant="secondary" disabled={!!operacao} loading={operacao === "desativar"}
            onClick={() => executar("desativar")}>Desativar neste aparelho</Button>
        </> : <Button type="button" loading={operacao === "ativar"} onClick={() => executar("ativar")}>
          <Bell aria-hidden className="size-4" />Ativar notificações
        </Button>}
      </div>}
      {erro && <p role="alert" className="mt-3 text-sm text-erro-text">{erro}</p>}
    </section>
    {app === false && <section className="rounded-2xl border border-border bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Smartphone aria-hidden className="size-5" />Instalar no celular</h2>
      <div className="mt-4 space-y-3 text-sm leading-relaxed text-neutro-700">
        <p><strong>iPhone ou iPad</strong><br />No Safari, toque em Compartilhar e em Adicionar à Tela de Início.</p>
        <p><strong>Android</strong><br />No menu do Chrome, escolha Adicionar à tela inicial e depois Instalar.</p>
        <p className="border-t border-border pt-3">Abra pelo ícone do Seu Cookie, entre na sua conta e volte a Configurações → Notificações.</p>
      </div>
    </section>}
  </div>;
}
