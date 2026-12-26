"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  LayoutDashboard,
  Cookie,
  ClipboardList,
  MessagesSquare,
  Workflow,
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
      { href: "/automacoes", label: "Automações", icon: Workflow },
      { href: "/encomendas", label: "Encomendas", icon: PackageCheck },
      { href: "/clientes", label: "Clientes", icon: Users },
    ],
  },
  {
    titulo: "Estoque",
    links: [
      { href: "/produtos", label: "Cardápio", icon: Cookie },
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
  return total > 0 ? <span className="ml-auto min-w-5 rounded-full bg-rosa px-1.5 text-center text-[11px] leading-5 font-semibold text-white"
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
      <Link key={link.href} href={link.href} prefetch onClick={onNavigate}
        aria-current={atual ? "page" : undefined} ref={atual ? selecionado : null}
        className={`group relative flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:-outline-offset-2 ${
          link === CONFIG ? "md:min-h-10" : "md:max-h-11 md:min-h-[34px] md:flex-1 md:[@media(max-height:600px)]:min-h-[30px]!"} ${
          atual ? "bg-white/13 text-white" : "text-white/75 hover:bg-white/7 hover:text-white"}`}>
        {atual && <span className="absolute left-0 h-4 w-[3px] rounded-full bg-[#f1a4ba]" />}
        <Icon aria-hidden className="size-[17px] shrink-0 motion-safe:transition-transform motion-safe:group-hover:scale-105" strokeWidth={1.75} />
        {link.label}
        {link.href === "/chat" && <ConversasPendentes />}
      </Link>
    );
  }

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col bg-berinjela text-white md:w-56">
      <div className="flex h-16 shrink-0 items-center gap-3 px-4 md:[@media(max-height:600px)]:h-12">
        <Image
          src="/logo-mascote.png"
          alt=""
          width={32}
          height={32}
          className="rounded-full"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold tracking-wide">Seu Cookie</p>
          <p className="text-xs text-white/65">CRM de gestão</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors duration-150 hover:bg-white/10 hover:text-white md:hidden"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <nav aria-label="Menu principal" className="flex min-h-0 flex-1 flex-col">
        <div ref={lista} className="flex min-h-0 flex-1 scroll-py-4 flex-col gap-0.5 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-1.5 [scrollbar-color:#ffffff42_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/25">
          {SECOES.map((secao, i) => (
            <Fragment key={secao.titulo ?? "inicio"}>
              {i > 0 && <div className="mx-3 my-1 h-px shrink-0 bg-white/10 md:[@media(max-height:600px)]:my-0.5" />}
              {secao.links.map(item)}
            </Fragment>
          ))}
        </div>
        <div className="shrink-0 border-t border-white/10 px-2 pt-1.5">{item(CONFIG)}</div>
      </nav>

      <div className="flex shrink-0 items-center gap-1.5 pr-2 pb-[max(0.375rem,env(safe-area-inset-bottom))] pl-5">
        <p className="min-w-0 flex-1 truncate text-xs text-white/65" title={userEmail}>{userEmail}</p>
        <form action={logout}>
          <LogoutButton />
        </form>
      </div>
    </aside>
  );
}
