"use client";

import { createContext, useContext } from "react";
import type { DadosOperacionais } from "./operacional";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

export const ContextoNotas = createContext<{ insumos: DadosOperacionais["insumos"]; retorno: string }>({
  insumos: [], retorno: "/insumos",
});

const Modal = dynamic(() => import("./modal").then(m => m.Modal), { ssr: false });

export function ModalNotas({ titulo, children, lista = false, nova = false }: {
  titulo: string; children: React.ReactNode; lista?: boolean; nova?: boolean;
}) {
  const router = useRouter();
  const { retorno } = useContext(ContextoNotas);
  return (
    <Modal open onClose={() => router.replace(retorno, { scroll: false })} title={titulo}
      maxWidth={lista ? "max-w-2xl" : nova ? "max-w-lg" : "max-w-5xl"}>
      {!lista && (
        <Link href="/insumos/notas" scroll={false} prefetch={false} replace className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-rosa hover:underline">
          <ChevronLeft className="size-4" />Todas as notas
        </Link>
      )}
      {children}
    </Modal>
  );
}
