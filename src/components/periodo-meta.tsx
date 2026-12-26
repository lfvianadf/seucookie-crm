"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { anoValido, mesAtual } from "@/lib/competencia";
import { urlMetas } from "@/lib/okr-metrica";
import { Select } from "@/components/ui/field";

const meses = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleString("pt-BR", { month: "long" })
);

export function PeriodoMeta({ referencia, onChange }: {
  referencia: string;
  onChange?: (valor: string) => void;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const anual = anoValido(referencia);
  const ano = referencia.slice(0, 4);
  const [ultimoMes, setUltimoMes] = useState(() => mesAtual().slice(5));
  const mes = anual ? ultimoMes : referencia.slice(5);
  const anos = Array.from({ length: 11 }, (_, i) => Number(ano) + i - 5)
    .filter(a => anoValido(String(a)));

  function mudar(valor: string) {
    if (valor === referencia) return;
    if (!anual) setUltimoMes(mes);
    if (onChange) onChange(valor);
    else iniciar(() => router.push(urlMetas(valor)));
  }

  return (
    <fieldset disabled={pendente} className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full" aria-busy={pendente}>
      <legend className="sr-only">Período da meta</legend>
      <div className={`flex rounded-xl bg-berinjela-100/60 p-1 sm:w-auto ${anual ? "flex-1 sm:flex-none" : "w-full"}`}>
        {["Mensal", "Anual"].map((label, i) => (
          <button key={label} type="button" aria-pressed={anual === Boolean(i)}
            onClick={() => mudar(i ? ano : ano + "-" + mes)}
            className="min-h-10 flex-1 cursor-pointer rounded-lg px-3 text-sm font-medium text-neutro-500 transition-colors hover:text-berinjela aria-pressed:bg-white aria-pressed:text-berinjela aria-pressed:shadow-sm">
            {label}
          </button>
        ))}
      </div>
      {!anual && (
        <div className="min-w-0 flex-1 sm:flex-none">
          <Select aria-label="Mês da meta" value={mes} className="capitalize"
            onChange={e => mudar(ano + "-" + e.target.value)}>
            {meses.map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, "0")}>{nome}</option>)}
          </Select>
        </div>
      )}
      <div className="w-26">
        <Select aria-label="Ano da meta" value={ano}
          onChange={e => mudar(e.target.value + (anual ? "" : "-" + mes))}>
          {anos.map(a => <option key={a}>{a}</option>)}
        </Select>
      </div>
      {pendente && <Loader2 aria-label="Carregando" className="size-4 animate-spin" />}
    </fieldset>
  );
}
