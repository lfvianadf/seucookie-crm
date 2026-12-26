"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronDown, Loader2 } from "lucide-react";
import { Modal } from "./modal";
import { Button } from "./ui/button";
import { Input, Label } from "./ui/field";
import { dataLocal, datasDoPeriodo, mesAnterior, mesAtual, periodoDaMeta, periodoDasDatas, type Periodo } from "@/lib/competencia";

export function SeletorPeriodo({ periodo }: { periodo: Periodo }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const datas = datasDoPeriodo(periodo);
  const [aberto, abrir] = useState(false);
  const [inicio, setInicio] = useState(datas.inicio);
  const [fim, setFim] = useState(datas.fim);
  const mes = mesAtual();
  const atalhos = [
    ["Esta semana", dataLocal(new Date())], ["Este mês", mes],
    ["Mês passado", mesAnterior(mes)], ["Este ano", mes.slice(0, 4)],
  ];
  const valido = !!periodoDasDatas(inicio, fim);
  const atual = (d: typeof datas) => d.inicio === datas.inicio && d.fim === datas.fim;

  function ir(valores: typeof datas) {
    if (atual(valores)) return abrir(false);
    iniciar(() => router.push("/financeiro?" + new URLSearchParams(valores), { scroll: false }));
  }

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3" aria-busy={pendente}>
      <div role="group" aria-label="Períodos rápidos"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-border bg-white p-1 shadow-sm max-sm:w-full min-[520px]:grid-cols-4">
        {atalhos.map(([nome, referencia]) => {
          const alvo = datasDoPeriodo(periodoDaMeta(referencia));
          return (
            <button key={nome} type="button" disabled={pendente} onClick={() => ir(alvo)} aria-pressed={atual(alvo)}
              className="min-h-11 rounded-xl px-3 text-[13px] font-semibold text-neutro-500 transition-colors hover:bg-berinjela-50 aria-pressed:bg-berinjela aria-pressed:text-white sm:min-h-10 sm:px-4 sm:text-sm">
              {nome}
            </button>
          );
        })}
      </div>
      <Button variant="secondary" aria-haspopup="dialog" disabled={pendente} className="max-sm:w-full"
        onClick={() => { setInicio(datas.inicio); setFim(datas.fim); abrir(true); }}>
        {pendente ? <Loader2 className="size-4 animate-spin" /> : <CalendarDays className="size-4" />}
        <span className="sr-only">Personalizar período </span>
        {datas.inicio.split("-").reverse().join("/")} a {datas.fim.split("-").reverse().join("/")}
        <ChevronDown className="size-4" />
      </Button>
      <Modal title="Personalizar período" open={aberto} onClose={() => abrir(false)}>
        <form onSubmit={e => { e.preventDefault(); if (valido) ir({ inicio, fim }); }}>
          <div className="grid gap-4 min-[425px]:grid-cols-2">
            <div className="min-w-0">
              <Label htmlFor="inicio">Data inicial</Label>
              <Input id="inicio" type="date" required min="1000-01-01" max="9999-12-31" value={inicio}
                disabled={pendente} onChange={e => setInicio(e.target.value)} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="fim">Data final</Label>
              <Input id="fim" type="date" required min={inicio} max="9999-12-31" value={fim}
                disabled={pendente} onChange={e => setFim(e.target.value)} />
            </div>
          </div>
          {!valido && inicio && fim && <p role="alert" className="mt-3 text-sm text-erro-text">Confira a ordem das datas.</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={() => abrir(false)}>Cancelar</Button>
            <Button type="submit" loading={pendente} disabled={!valido}>Aplicar período</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
