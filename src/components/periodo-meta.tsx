"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { anoValido, dataLocal, inicioDaSemana, mesAtual } from "@/lib/competencia";
import { tipoMeta, urlMetas } from "@/lib/okr-metrica";
import { Input, Select } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";

const meses = Array.from({ length: 12 }, (_, i) =>
  new Date(2026, i, 1).toLocaleString("pt-BR", { month: "long" })
);
const opcoes = { semana: "Semanal", mes: "Mensal", ano: "Anual" };

export function PeriodoMeta({ referencia, onChange }: {
  referencia: string;
  onChange?: (valor: string) => void;
}) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [ultimoMes, setUltimoMes] = useState(() => mesAtual().slice(5));
  const tipo = tipoMeta(referencia);
  const ano = referencia.slice(0, 4);
  const mes = tipo === "ano" ? ultimoMes : referencia.slice(5, 7);
  const anos = Array.from({ length: 11 }, (_, i) => Number(ano) + i - 5)
    .filter(a => anoValido(String(a)));

  function mudar(valor: string | null) {
    if (!valor || valor === referencia) return;
    if (tipo !== "ano") setUltimoMes(mes);
    if (onChange) onChange(valor);
    else iniciar(() => router.push(urlMetas(valor)));
  }

  function escolherPeriodo(proximo: string) {
    if (proximo === tipo) return;
    const competencia = ano + "-" + mes;
    if (proximo === "semana") {
      const hoje = dataLocal(new Date());
      mudar(inicioDaSemana(hoje.startsWith(competencia) ? hoje : competencia + "-01"));
    } else {
      mudar(proximo === "ano" ? ano : competencia);
    }
  }

  return (
    <fieldset disabled={pendente} className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full" aria-busy={pendente}>
      <legend className="sr-only">Período da meta</legend>
      <div className="flex w-full rounded-xl border border-border bg-white p-1 shadow-sm sm:w-auto">
        {Object.entries(opcoes).map(([chave, label]) => (
          <button key={chave} type="button" aria-pressed={tipo === chave}
            onClick={() => escolherPeriodo(chave)}
            className="min-h-11 flex-1 rounded-lg px-2 text-[13px] font-semibold text-neutro-500 transition-colors hover:bg-berinjela-50 aria-pressed:bg-berinjela aria-pressed:text-white sm:min-h-10 sm:px-3 sm:text-sm">
            {label}
          </button>
        ))}
      </div>
      {tipo === "semana" ? (
        <div className="flex w-full min-w-0 items-center gap-1 sm:w-auto">
          <IconButton size="toque" aria-label="Semana anterior" disabled={!inicioDaSemana(referencia, -1)}
            onClick={() => mudar(inicioDaSemana(referencia, -1))}><ChevronLeft className="size-4" /></IconButton>
          <Input type="date" aria-label="Escolha um dia da semana da meta" min="1000-01-06" max="9999-12-26"
            value={referencia} onChange={e => mudar(inicioDaSemana(e.target.value))} className="sm:w-40" />
          <IconButton size="toque" aria-label="Semana seguinte" disabled={!inicioDaSemana(referencia, 1)}
            onClick={() => mudar(inicioDaSemana(referencia, 1))}><ChevronRight className="size-4" /></IconButton>
        </div>
      ) : (
        <>
          {tipo === "mes" && (
            <div className="min-w-0 flex-1 sm:flex-none">
              <Select aria-label="Mês da meta" value={mes} className="capitalize"
                onChange={e => mudar(ano + "-" + e.target.value)}>
                {meses.map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, "0")}>{nome}</option>)}
              </Select>
            </div>
          )}
          <div className={tipo === "mes" ? "w-26" : "w-full sm:w-26"}>
            <Select aria-label="Ano da meta" value={ano}
              onChange={e => mudar(e.target.value + (tipo === "ano" ? "" : "-" + mes))}>
              {anos.map(a => <option key={a}>{a}</option>)}
            </Select>
          </div>
        </>
      )}
      {pendente && <Loader2 aria-label="Carregando" className="size-4 animate-spin" />}
      {tipo === "semana" && onChange && (
        <p className="w-full text-xs text-neutro-500">Escolha qualquer dia. A semana vai de segunda a domingo.</p>
      )}
    </fieldset>
  );
}
