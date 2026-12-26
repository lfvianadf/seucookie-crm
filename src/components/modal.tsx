"use client";

import { IconButton } from "@/components/ui/icon-button";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  rodape,
  maxWidth = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  rodape?: React.ReactNode;
  maxWidth?: string;
}) {
  const tituloId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current!;
    dialog.showModal();
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      dialog.querySelector<HTMLElement>("input:not([type=hidden],[type=file],:disabled), textarea:not(:disabled), select:not(:disabled)")?.focus({ preventScroll: true });
    }
    return () => dialog.close();
  }, [open]);

  if (!open) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby={tituloId}
      aria-describedby={description ? `${tituloId}-descricao` : undefined}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className={`animate-modal-in fixed inset-0 m-auto w-[calc(100%-1.5rem)] ${maxWidth} max-h-[94dvh] rounded-[1.35rem] bg-white text-berinjela shadow-modal backdrop:bg-berinjela/35 backdrop:backdrop-blur-[4px]`}
    >
      <div className="flex max-h-[94dvh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-7 sm:py-6">
          <div>
            <h2 id={tituloId} className="text-xl font-bold tracking-[-0.035em] wrap-anywhere text-berinjela">
              {title}
            </h2>
            {description && (
              <p id={`${tituloId}-descricao`} className="mt-1 text-sm text-neutro-500">{description}</p>
            )}
          </div>
          <IconButton className="-mr-1.5 -mt-1.5" type="button" onClick={onClose} aria-label="Fechar"><X /></IconButton>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-7 sm:py-6">
          {children}
        </div>
        {rodape && <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 sm:px-7 sm:py-4">
          {rodape}
        </div>}
      </div>
    </dialog>,
    document.body
  );
}
