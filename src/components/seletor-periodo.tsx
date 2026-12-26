"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { datasDoPeriodo, mesAnterior, mesAtual, periodoDaMeta, type Periodo } from "@/lib/competencia";

export function SeletorPeriodo({ periodo }: { periodo: Periodo }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const datas = datasDoPeriodo(periodo);
  const [inicio, setInicio] = useState(datas.inicio);
  const [fim, setFim] = useState(datas.fim);
  const alterado = inicio !== datas.inicio || fim !== datas.fim;
  const atual = mesAtual();
  const atalhos = [
    ["Este mês", atual], ["Mês passado", mesAnterior(atual)], ["Este ano", atual.slice(0, 4)],
  ];

  function ir(valores: typeof datas) {
    setInicio(valores.inicio);
    setFim(valores.fim);
    iniciar(() => router.push("/financeiro?" + new URLSearchParams(valores)));
  }

  return (
    <form onSubmit={e => { e.preventDefault(); ir({ inicio, fim }); }} aria-busy={pendente}
      className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="grid w-full grid-cols-2 items-end gap-2 sm:w-auto sm:grid-cols-[1fr_1fr_auto]">
        <div className="min-w-0">
          <Label htmlFor="inicio">De</Label>
          <Input id="inicio" type="date" required min="1000-01-01" max="9999-12-31" value={inicio}
            disabled={pendente} onChange={e => setInicio(e.target.value)} />
        </div>
        <div className="min-w-0">
          <Label htmlFor="fim">Até</Label>
          <Input id="fim" type="date" required min={inicio} max="9999-12-31" value={fim}
            disabled={pendente} onChange={e => setFim(e.target.value)} />
        </div>
        <Button variant={alterado ? "primary" : "secondary"} type="submit" loading={pendente} className={alterado ? "col-span-2 sm:col-span-1" : "max-sm:hidden"} disabled={!alterado}>Aplicar</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {atalhos.map(([nome, referencia]) => {
          const alvo = datasDoPeriodo(periodoDaMeta(referencia));
          return (
            <button key={nome} type="button" disabled={pendente} onClick={() => ir(alvo)}
              aria-pressed={datas.inicio === alvo.inicio && datas.fim === alvo.fim}
              className="min-h-11 cursor-pointer rounded-lg px-2.5 text-xs font-medium text-neutro-500 transition-colors hover:bg-berinjela-50 aria-pressed:bg-berinjela-100 aria-pressed:text-berinjela">
              {nome}
            </button>
          );
        })}
      </div>
    </form>
  );
}
