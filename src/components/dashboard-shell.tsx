"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { Menu } from "lucide-react";
import { Sidebar } from "@/components/sidebar";

export function DashboardShell({
  userEmail,
  children,
}: {
  userEmail: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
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
    function fechar(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", fechar);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", fechar);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className={`flex flex-col bg-neutro-50 md:h-dvh md:flex-row md:overflow-hidden ${chat ? "h-dvh overflow-hidden" : "min-h-dvh"}`}>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:p-3">
        Ir para o conteúdo
      </a>
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-white/95 px-3 py-2 backdrop-blur-md md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menu"
          aria-expanded={open}
          aria-controls="menu-principal"
          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-berinjela transition-colors hover:bg-berinjela-50"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <Image src="/logo-mascote.png" alt="" width={32} height={32} className="rounded-full" />
        <span className="text-[17px] font-bold tracking-[-0.04em]">Seu Cookie</span>
      </header>

      {open && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setOpen(false)}
          className="animate-overlay-in fixed inset-0 z-40 cursor-default bg-berinjela/40 backdrop-blur-[2px] md:hidden"
        />
      )}

      <div id="menu-principal"
        className={`fixed inset-y-0 left-0 z-50 transition-transform duration-200 ease-out md:static md:z-auto md:flex md:visible md:h-dvh md:shrink-0 md:translate-x-0 ${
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
      <main id="conteudo" tabIndex={-1} className={`min-w-0 flex-1 scroll-mt-16 focus:outline-none ${chat ?
        "min-h-0 overflow-hidden bg-white" : "overflow-x-hidden px-4 py-6 md:overflow-y-auto md:p-6 lg:p-8 xl:px-10 xl:py-9 2xl:px-12"}`}>
        {children}
      </main>
    </div>
  );
}
