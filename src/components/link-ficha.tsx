"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function LinkFicha({ tipo, id, className, children }: {
  tipo: "insumo" | "fornada"; id: string; className?: string; children: React.ReactNode;
}) {
  const params = new URLSearchParams(useSearchParams());
  params.delete("insumo");
  params.delete("fornada");
  params.set(tipo, id);
  const href = "/insumos?" + params;
  return (
    <Link href={href} prefetch={false} className={className} aria-haspopup="dialog"
      onNavigate={e => {
        e.preventDefault();
        window.history.pushState({ fichaOperacional: true }, "", href);
      }}>{children}</Link>
  );
}
