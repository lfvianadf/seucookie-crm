"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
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
  Stamp,
  Package,
  BookOpen,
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
      { href: "/fidelidade", label: "Fidelidade", icon: Stamp },
    ],
  },
  {
    titulo: "Estoque",
    links: [
      { href: "/produtos", label: "Cardápio", icon: Cookie },
      { href: "/insumos", label: "Insumos", icon: Package },
      { href: "/insumos/receitas", label: "Receitas", icon: BookOpen },
      { href: "/insumos/producao", label: "Produções", icon: Factory },
    ],
  },
  {
    titulo: "Gestão",
    links: [
      { href: "/financeiro", label: "Financeiro", icon: Wallet },
      { href: "/maquinario", label: "Maquinário", icon: Wrench },
      { href: "/okrs", label: "Metas", icon: Target },
      { href: "/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

const LINKS = SECOES.flatMap((s) => s.links);

function ConversasNaoLidas() {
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
          .eq("arquivada", false).gt("nao_lidas", 0);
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
    aria-label={total === 1 ? "1 conversa não lida" : `${total} conversas não lidas`}>{total > 99 ? "99+" : total}</span> : null;
}

// o link ativo é o de href mais longo que casa com a rota atual — sem isso
// /insumos ficaria aceso junto de /insumos/receitas.
function hrefAtivo(pathname: string | null) {
  if (!pathname) return null;
  if (pathname === "/") return "/";
  return LINKS.filter((l) => l.href !== "/" && pathname.startsWith(l.href)).sort(
    (a, b) => b.href.length - a.href.length
  )[0]?.href;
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

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col bg-berinjela text-white md:w-56">
      <div className="flex items-center gap-2.5 px-4 py-5">
        <Image
          src="/logo-mascote.png"
          alt=""
          width={32}
          height={32}
          className="rounded-full"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold tracking-wide">Seu Cookie</p>
          <p className="text-xs text-white/50">CRM de gestão</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar menu"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors duration-150 hover:bg-white/10 hover:text-white md:hidden"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/* rola só a lista de links se a tela for baixa demais — o rodapé
          com e-mail e sair fica sempre visível. Grupos separados por
          espaço e um traço fino, sem rótulo — os ícones já bastam pra
          reconhecer cada área depois de um dia de uso. */}
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
        {SECOES.map((secao, i) => (
          <div key={secao.titulo ?? `secao-${i}`}>
            {i > 0 && <div className="mx-3 mb-1 mt-2 h-px bg-white/[0.08]" />}
            <div className="space-y-0.5">
              {secao.links.map((link) => {
                const active = link.href === ativo;
                const Icon = link.icon;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    prefetch
                    onClick={onNavigate}
                    className={`group relative flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 ease-out ${
                      active
                        ? "bg-white/[0.08] text-white"
                        : "text-white/55 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <span
                      className={`absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-rosa transition-opacity duration-150 ${
                        active ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                        active ? "" : "group-hover:scale-105"
                      }`}
                      strokeWidth={1.75}
                    />
                    {link.label}
                    {link.href === "/chat" && <ConversasNaoLidas />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 px-4 py-4">
        <p className="mb-2 truncate text-xs text-white/40">{userEmail}</p>
        <form action={logout}>
          <LogoutButton />
        </form>
      </div>
    </aside>
  );
}
