"use client";

import { useTransition } from "react";
import { alternarDisponibilidade } from "@/lib/actions/produtos";
import { useToast } from "@/components/ui/toast";

export function DisponibilidadeToggle({ id, nome, disponivel, soNaCaixa }: {
  id: string; nome: string; disponivel: boolean; soNaCaixa?: boolean;
}) {
  const local = soNaCaixa ? "na caixa natalina" : "no site";
  const [pendente, iniciar] = useTransition();
  const toast = useToast();

  function alternar() {
    iniciar(async () => {
      try {
        await alternarDisponibilidade(id, !disponivel);
        toast(`Produto ${disponivel ? "oculto" : "disponível"} ${local}`);
      } catch {
        toast("Não foi possível alterar a disponibilidade.", "error");
      }
    });
  }

  return (
    <button type="button" role="switch" aria-label={`Disponibilidade de ${nome} ${local}`} aria-checked={disponivel}
      onClick={alternar} disabled={pendente}
      className="flex min-h-11 items-center gap-2 rounded-lg text-[13px] font-semibold text-neutro-500 aria-checked:text-salvia-text disabled:opacity-50">
      {disponivel ? soNaCaixa ? "Na caixa" : "No site" : "Oculto"}
      <span className={`inline-flex h-5 w-9 rounded-full p-0.5 transition-colors ${disponivel ? "bg-salvia-text" : "bg-neutro-400"}`}>
        <span className={`size-4 rounded-full bg-white shadow-sm transition-transform ${disponivel ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}
