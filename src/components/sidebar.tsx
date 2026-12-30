"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  LayoutDashboard,
  ChartNoAxesCombined,
  Cookie,
  ClipboardList,
  MessagesSquare,
  ListChecks,
  Workflow,
  Megaphone,
  Settings,
  Users,
  Factory,
  Wallet,
  Target,
  PackageCheck,
  Wrench,
  X,
} from "lucide-react";
import { logout } from "@/lib/actions/auth";
import { desligarPushLocal } from "@/lib/pwa";
import { AvisosEquipe } from "./avisos-equipe";
import { LogoutButton } from "@/components/logout-button";

const SECOES = [
  {
    titulo: null,
    links: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    titulo: "Vendas",
    links: [
      { href: "/pedidos", label: "Pedidos", icon: ClipboardList },
      { href: "/chat", label: "Chat", icon: MessagesSquare },
      { href: "/pendencias", label: "Pendências", icon: ListChecks },
      { href: "/automacoes", label: "Automações", icon: Workflow },
      { href: "/encomendas", label: "Encomendas", icon: PackageCheck },
      { href: "/clientes", label: "Clientes", icon: Users },
      { href: "/remarketing", label: "Remarketing", icon: Megaphone },
    ],
  },
  {
    titulo: "Loja",
    links: [
      { href: "/produtos", label: "Cardápio", icon: Cookie },
      { href: "/metricas", label: "Métricas do site", icon: ChartNoAxesCombined },
      { href: "/insumos", label: "Operacional", icon: Factory },
    ],
  },
  {
    titulo: "Gestão",
    links: [
      { href: "/financeiro", label: "Financeiro", icon: Wallet },
      { href: "/maquinario", label: "Maquinário", icon: Wrench },
      { href: "/okrs", label: "Metas", icon: Target },
    ],
  },
];

const CONFIG = { href: "/configuracoes", label: "Configurações", icon: Settings };
const LINKS = [...SECOES.flatMap((s) => s.links), CONFIG];

function ConversasPendentes() {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    const db = createClient();
    let ativo = true;
    let timer: ReturnType<typeof setTimeout>;
    function atualizar() {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(async () => {
        const { count } = await db.from("chat_conversas").select("id", { count: "exact", head: true })
          .eq("arquivada", false).or("nao_lidas.gt.0,atendimento.eq.aguardando");
        if (ativo && count !== null) setTotal(count);
      }, 250);
    }
    atualizar();
    const canal = db.channel("indicador-chat").on("postgres_changes",
      { event: "*", schema: "public", table: "chat_conversas" }, atualizar).subscribe();
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      ativo = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", atualizar);
      void db.removeChannel(canal);
    };
  }, []);
  return total > 0 ? <span className="pendencias-menu ml-auto min-w-5 rounded-full bg-rosa px-1.5 text-center text-[11px] leading-5 font-semibold text-white"
    aria-label={total === 1 ? "1 conversa pendente" : `${total} conversas pendentes`}>{total > 99 ? "99+" : total}</span> : null;
}

function hrefAtivo(pathname: string | null) {
  if (!pathname) return null;
  if (pathname === "/") return "/";
  return LINKS.find(l => pathname === l.href || pathname.startsWith(l.href + "/"))?.href;
}

export function Sidebar({
  userEmail,
  onNavigate,
  onClose,
}: {
  userEmail: string;
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const ativo = hrefAtivo(pathname);
  const selecionado = useRef<HTMLAnchorElement>(null);
  const lista = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = lista.current;
    if (!el) return;
    function bordas() {
      if (!el) return;
      const topo = el.scrollTop > 1 ? 18 : 0;
      const fim = el.scrollHeight - el.clientHeight - el.scrollTop > 1 ? 18 : 0;
      el.style.maskImage = topo || fim
        ? `linear-gradient(transparent, black ${topo}px, black calc(100% - ${fim}px), transparent)` : "";
    }
    const tamanho = new ResizeObserver(bordas);
    tamanho.observe(el);
    el.addEventListener("scroll", bordas, { passive: true });
    return () => { tamanho.disconnect(); el.removeEventListener("scroll", bordas); };
  }, []);

  useEffect(() => {
    selecionado.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [ativo]);

  function item(link: typeof CONFIG) {
    const atual = link.href === ativo;
    const Icon = link.icon;
    return (
      <Link key={link.href} href={link.href} onClick={onNavigate}
        aria-current={atual ? "page" : undefined} ref={atual ? selecionado : null}
        className={`group relative flex min-h-11 computador:min-w-13 shrink-0 items-center gap-3 overflow-hidden rounded-xl px-4 text-[15px] font-medium transition-colors focus-visible:-outline-offset-2 ${
          link === CONFIG ? "computador:min-h-10" : "computador:max-h-11 computador:min-h-[34px] computador:flex-1 computador:[@media(max-height:600px)]:min-h-[30px]!"} ${
          atual ? "bg-berinjela text-white shadow-sm" : "text-neutro-700 hover:bg-berinjela-50 hover:text-berinjela"}`}>
        <Icon aria-hidden className="size-5 shrink-0 motion-safe:transition-transform motion-safe:group-hover:scale-105" strokeWidth={1.75} />
        <span className="rotulo-menu">{link.label}</span>
        {link.href === "/chat" && <ConversasPendentes />}
      </Link>
    );
  }

  return (
    <aside className="menu-lateral flex h-full w-[min(19rem,88vw)] shrink-0 flex-col overflow-hidden border-r border-border bg-white text-berinjela">
      <div className="flex h-20 shrink-0 items-center gap-2.5 px-[18px] computador:[@media(max-height:740px)]:h-16 computador:[@media(max-height:600px)]:h-12">
        <Image
          src="/mascote.png"
          alt=""
          width={40}
          height={40}
          className="shrink-0"
        />
        <p className="rotulo-menu min-w-0 flex-1 text-xl font-bold tracking-[-0.05em]">Seu Cookie</p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-neutro-500 transition-colors hover:bg-berinjela-50 computador:hidden"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <nav aria-label="Menu principal" className="flex min-h-0 flex-1 flex-col">
        <div ref={lista} className="flex min-h-0 flex-1 scroll-py-4 flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-1.5 [scrollbar-color:var(--berinjela-100)_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-berinjela-100">
          {SECOES.map((secao) => (
            <Fragment key={secao.titulo ?? "inicio"}>
              {secao.titulo && (
                <div className="grupo-menu mt-3 mb-1 shrink-0 px-3.5 text-[11px] font-bold tracking-[0.09em] text-neutro-400 uppercase computador:[@media(max-height:760px)]:my-1 computador:[@media(max-height:680px)]:mx-3 computador:[@media(max-height:680px)]:h-px computador:[@media(max-height:680px)]:bg-border computador:[@media(max-height:680px)]:text-[0px]">
                  <span className="rotulo-menu">{secao.titulo}</span>
                </div>
              )}
              {secao.links.map(item)}
            </Fragment>
          ))}
        </div>
        <div className="shrink-0 border-t border-border px-3 pt-1.5"><AvisosEquipe navegar={onNavigate} />{item(CONFIG)}</div>
      </nav>

      <div className="flex shrink-0 items-center gap-2 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <form action={logout} onSubmit={() => { void desligarPushLocal().catch(() => {}); }}><LogoutButton /></form>
        <p className="rotulo-menu min-w-0 flex-1 truncate text-right text-xs text-neutro-500" title={userEmail}>{userEmail}</p>
      </div>
    </aside>
  );
}
