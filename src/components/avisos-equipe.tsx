"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ListChecks, Bell, BellRing, Check, ClipboardList, MessagesSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mesDe } from "@/lib/competencia";
import { diaChat, horarioChat } from "@/lib/chat";
import type { AvisoEquipe } from "@/lib/types/chat";
import { Modal } from "./modal";
import { IconButton, IconLink } from "./ui/icon-button";
import { useToast } from "./ui/toast";

export function AvisosEquipe({ navegar }: { navegar?: () => void }) {
  const [aberto, abrir] = useState(false);
  const [total, contar] = useState(0);
  const [avisos, mostrar] = useState<AvisoEquipe[]>();
  const [revisao, atualizar] = useState(0);
  const [falhou, falhar] = useState(false);
  const toast = useToast();
  useEffect(() => {
    const db = createClient();
    let ativo = true;
    const renovar = () => { if (!document.hidden) atualizar(n => n + 1); };
    const canal = db.channel("avisos-da-equipe").on("postgres_changes",
      { event: "*", schema: "public", table: "chat_avisos" }, e => {
        if (!ativo) return;
        if (e.eventType === "INSERT") toast("Novo aviso da equipe. Confira o sino no menu.", "info");
        renovar();
      }).subscribe();
    document.addEventListener("visibilitychange", renovar);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", renovar);
      void db.removeChannel(canal);
    };
  }, [toast]);
  useEffect(() => {
    const db = createClient();
    const requisicao = new AbortController();
    const contagem = db.from("chat_avisos").select("id", { count:"exact", head:true }).is("lido_em",null);
    void contagem.abortSignal(requisicao.signal).then(({count}) => {
      if (count != null && !requisicao.signal.aborted) contar(count);
    });
    if (aberto) void db.from("chat_avisos").select("*")
      .order("lido_em",{ascending:false,nullsFirst:true}).order("criado_em",{ascending:false})
      .limit(40).abortSignal(requisicao.signal).then(({data,error}) => {
        if (requisicao.signal.aborted) return;
        falhar(!!error);
        mostrar(data ?? []);
      });
    return () => requisicao.abort();
  }, [aberto,revisao]);

  async function lido(a: AvisoEquipe) {
    const { error } = await createClient().from("chat_avisos").update({lido_em:new Date().toISOString()}).eq("id",a.id);
    if (error) return toast("Não foi possível marcar o aviso como lido.", "error");
    atualizar(n => n + 1);
  }
  function seguir() { abrir(false); navegar?.(); }
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => abrir(true)}
      className="relative flex min-h-11 w-full cursor-pointer items-center gap-3 overflow-hidden rounded-xl px-4 text-[15px] font-medium text-neutro-700 hover:bg-berinjela-50 computador:min-h-10">
      <Bell className="size-5 shrink-0" strokeWidth={1.75} />
      <span className="rotulo-menu">Avisos da equipe</span>
      {total>0 && <span aria-label={`${total} avisos pendentes`} className="pendencias-menu ml-auto min-w-5 rounded-full bg-rosa px-1.5 text-[11px] leading-5 font-semibold text-white">{total>99?"99+":total}</span>}
    </button>
    <Modal open={aberto} onClose={() => abrir(false)} title="Avisos da equipe" description="Pedidos e recados internos. Marcar como lido vale para toda a equipe.">
      <Link className="mb-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong px-3 text-center text-sm font-semibold hover:bg-berinjela-50" onClick={seguir} href="/configuracoes?aba=notificacoes">
        <BellRing aria-hidden className="size-[18px] shrink-0" /> Notificações neste aparelho
      </Link>
      <Link className="mb-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-berinjela-50 px-3 text-sm font-semibold hover:bg-berinjela-100" onClick={seguir} href="/pendencias">
        <ListChecks className="size-[18px]" /> Central de pendências
      </Link>
      {falhou ? <p role="alert" className="text-sm text-erro-text">Não foi possível carregar os avisos.</p> :
        !avisos ? <p role="status">Carregando avisos…</p> :
        !avisos.length ? <p className="py-6 text-center text-sm text-neutro-500">Nenhum aviso por aqui.</p> :
        <ul className="divide-y divide-border">
          {avisos.map(a => <li key={a.id} className="py-4 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <h3 className="flex min-w-0 items-center gap-2 font-semibold wrap-anywhere">
                {!a.lido_em && <span className="size-2 shrink-0 rounded-full bg-rosa"><span className="sr-only">Novo</span></span>}{a.titulo}
              </h3>
              <time dateTime={a.criado_em} className="shrink-0 text-xs text-neutro-500">{diaChat(a.criado_em)} · {horarioChat(a.criado_em)}</time>
            </div>
            <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-neutro-700 wrap-anywhere">{a.texto}</p>
            <div className="mt-2 flex items-center gap-1">
              <IconLink onClick={seguir} aria-label="Abrir pedido" href={`/pedidos?mes=${mesDe(a.data_pedido)}&pedido=${a.pedido_id}`}><ClipboardList /></IconLink>
              {a.conversa_id && <IconLink onClick={seguir} aria-label="Abrir conversa" href={`/chat?conversa=${a.conversa_id}`}><MessagesSquare /></IconLink>}
              {!a.lido_em ? <IconButton className="ml-auto" tone="secondary" aria-label="Marcar aviso como lido" onClick={() => lido(a)}><Check /></IconButton> :
                <span className="ml-auto text-xs text-neutro-500">Lido</span>}
            </div>
          </li>)}
        </ul>}
    </Modal>
  </>;
}
