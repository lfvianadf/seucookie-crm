"use client";

import { useEffect, useRef } from "react";

// Uma dica compartilhada evita recortes em tabelas, no kanban e nos diálogos.
export function DicaAcao() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dica = ref.current!;
    let alvo: HTMLElement | null = null;
    let timer = 0;
    let pressionado: HTMLElement | null = null;
    function ocultar() {
      alvo = null;
      clearTimeout(timer);
      if (dica.matches(":popover-open")) dica.hidePopover();
    }
    function mostrar(e: PointerEvent | FocusEvent) {
      const toque = "pointerType" in e && e.pointerType === "touch";
      if (toque && e.type !== "pointerdown") return;
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-dica]") : null;
      if (!el || !el.dataset.dica || el === alvo || (e.type === "focusin" && !el.matches(":focus-visible"))) return;
      ocultar();
      alvo = el;
      timer = window.setTimeout(() => {
        if (!el.isConnected || !el.getClientRects().length) return;
        if (toque) pressionado = el;
        dica.textContent = el.dataset.dica ?? "";
        dica.showPopover();
        const { left, top, width, bottom } = el.getBoundingClientRect();
        const ideal = left + (width - dica.offsetWidth) / 2;
        dica.style.left = Math.max(8, Math.min(ideal, innerWidth - dica.offsetWidth - 8)) + "px";
        dica.style.top = (top > dica.offsetHeight + 14 ? top - dica.offsetHeight - 7 : bottom + 7) + "px";
      }, e.type === "focusin" ? 0 : toque ? 450 : 220);
    }
    function sair(e: FocusEvent | PointerEvent) {
      if (alvo && !(e.relatedTarget instanceof Node && alvo.contains(e.relatedTarget))) ocultar();
    }
    function iniciar(e: PointerEvent) {
      pressionado = null;
      ocultar();
      if (e.pointerType === "touch") mostrar(e);
    }
    // Segurar revela o nome sem executar a ação ao soltar.
    function clicar(e: MouseEvent) {
      if (pressionado && e.detail && e.target instanceof Node && pressionado.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
      pressionado = null;
      ocultar();
    }
    function tecla(e: KeyboardEvent) { if (e.key === "Escape") ocultar(); }
    const controller = new AbortController();
    const { signal } = controller;
    if (typeof dica.showPopover !== "function") return;
    document.addEventListener("pointerover", mostrar, {signal});
    document.addEventListener("pointerout", sair, {signal});
    document.addEventListener("focusin", mostrar, {signal});
    document.addEventListener("focusout", sair, {signal});
    document.addEventListener("keydown", tecla, {signal});
    document.addEventListener("pointerdown", iniciar, {signal});
    document.addEventListener("pointercancel", ocultar, {signal});
    document.addEventListener("pointerup", e => { if (e.pointerType === "touch") ocultar(); }, {signal});
    document.addEventListener("click", clicar, {capture:true, signal});
    document.addEventListener("scroll", ocultar, {capture:true, signal});
    window.addEventListener("resize", ocultar, {signal});
    return () => { ocultar(); controller.abort(); };
  }, []);
  return <div ref={ref} aria-hidden popover="manual" role="tooltip"
    className="pointer-events-none fixed inset-auto m-0 max-w-[min(17rem,90vw)] rounded-lg border-0 bg-berinjela px-3 py-2 text-center text-xs font-medium text-white shadow-md" />;
}
