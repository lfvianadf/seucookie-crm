"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Menu } from "lucide-react";
import { DicaAcao } from "@/components/ui/dica-acao";
import { Sidebar } from "@/components/sidebar";
import { Pwa } from "@/components/pwa";

export function DashboardShell({
  userEmail,
  children,
}: {
  userEmail: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const botaoMenu = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const chat = pathname === "/chat";

  // fecha o menu automaticamente ao navegar — ajustado durante o render
  // (não em efeito) pra evitar o cascading render que o React desaconselha.
  const [pathnameAnterior, setPathnameAnterior] = useState(pathname);
  if (pathname !== pathnameAnterior) {
    setPathnameAnterior(pathname);
    setOpen(false);
  }

  // trava o scroll do body enquanto o drawer mobile está aberto
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 48rem) and (hover: hover) and (pointer: fine)");
    const aoRedimensionar = () => { if (desktop.matches) setOpen(false); };
    const botao = botaoMenu.current;
    const overflow = document.body.style.overflow;
    document.querySelector<HTMLButtonElement>("#menu-principal button")?.focus({ preventScroll: true });
    function fechar(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    desktop.addEventListener("change", aoRedimensionar);
    document.addEventListener("keydown", fechar);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", fechar);
      desktop.removeEventListener("change", aoRedimensionar);
      document.body.style.overflow = overflow;
      botao?.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <div className={`flex flex-col bg-neutro-50 computador:h-dvh computador:flex-row computador:overflow-hidden ${chat ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
      <DicaAcao />
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:p-3">
        Ir para o conteúdo
      </a>
      <header inert={open} className="sticky top-0 z-30 flex shrink-0 items-center justify-between gap-2 border-b border-border bg-white/95 px-3 py-2 backdrop-blur-md computador:hidden">
        <button
          ref={botaoMenu}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={open}
          aria-controls="menu-principal"
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-berinjela transition-colors hover:bg-berinjela-50"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <Link href="/" aria-label="Seu Cookie, ir ao início" className="flex min-h-11 items-center gap-2 rounded-lg pr-1">
          <span className="text-[17px] font-bold tracking-[-0.04em]">Seu Cookie</span>
          <Image src="/logo-mascote.png" alt="" width={36} height={36} className="rounded-full" />
        </Link>
      </header>

      {open && (
        <button
          type="button"
          aria-hidden tabIndex={-1}
          onClick={() => setOpen(false)}
          className="animate-overlay-in fixed inset-0 z-40 cursor-default bg-berinjela/40 backdrop-blur-[2px] computador:hidden"
        />
      )}

      <div id="menu-principal"
        className={`fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-out computador:relative computador:w-[4.75rem] computador:flex computador:visible computador:h-dvh computador:shrink-0 computador:translate-x-0 ${
          open ? "translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <Sidebar
          userEmail={userEmail}
          onNavigate={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      </div>

      {/* só o conteúdo rola: a sidebar fica fixa no desktop */}
      <main id="conteudo" inert={open} tabIndex={-1} className={`min-w-0 flex-1 scroll-mt-16 focus:outline-none ${chat ?
        "flex min-h-0 flex-col overflow-hidden bg-white" : "overflow-x-hidden px-4 py-6 computador:overflow-y-auto computador:p-6 lg:p-8 xl:px-10 xl:py-9 2xl:px-12"}`}>
        <Pwa />
        {children}
      </main>
    </div>
  );
}
