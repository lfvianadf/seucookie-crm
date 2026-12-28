"use client";

import { LinkFicha } from "./link-ficha";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { Modal } from "@/components/modal";
import { formatarMoeda } from "@/lib/formatacao";
import { UNIDADE_GRANDE } from "@/lib/unidade";
import type { ItemCusto } from "@/lib/receita-custo";

export function ReceitaCustoModal({
  nome, rendimento, custoReceita, custoPorCookie, custoPrecificacao, cookiesPossiveis, itens, acoes, open, onOpenChange, children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nome: string;
  rendimento: number;
  custoReceita: number;
  custoPorCookie: number;
  custoPrecificacao: string;
  cookiesPossiveis: number;
  itens: ItemCusto[];
  acoes: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => onOpenChange(true)}
        className="group flex h-full w-full flex-col items-start justify-between rounded-[1.25rem] border border-border bg-white p-5 text-left shadow-sm transition duration-200 motion-safe:hover:-translate-y-0.5 hover:border-berinjela/25 hover:shadow-md">
        {children}
        <span className="sr-only">Ver ficha e custos</span>
      </button>
      <Modal open={open} onClose={() => onOpenChange(false)} title={nome}
        description={`Rendimento de ${rendimento} cookies por receita`} maxWidth="max-w-2xl">
        <dl className="mb-6 grid gap-2 rounded-2xl bg-berinjela-50 p-4 max-sm:*:flex max-sm:*:items-center max-sm:*:justify-between max-sm:*:gap-2 sm:grid-cols-[1fr_auto_1fr_1fr] sm:items-end sm:gap-4">
          <div><dt className="text-[13px] text-neutro-500">Por cookie</dt>
            <dd className="mt-1 text-lg font-bold tracking-tight">{formatarMoeda(custoPorCookie)}</dd>
          </div>
          <div><dt className="text-[13px] text-neutro-500">Custo de precificação (+10%)</dt>
            <dd className="mt-1 text-lg font-bold tracking-tight">{custoPrecificacao}</dd>
          </div>
          <div><dt className="text-[13px] text-neutro-500">Por receita</dt>
            <dd className="mt-1 text-lg font-bold tracking-tight">{formatarMoeda(custoReceita)}</dd>
          </div>
          <div><dt className="text-[13px] text-neutro-500">Estoque para</dt>
            <dd className={`mt-1 text-lg font-bold tracking-tight ${cookiesPossiveis ? "text-salvia-text" : "text-erro-text"}`}>{cookiesPossiveis} {cookiesPossiveis === 1 ? "cookie" : "cookies"}</dd>
          </div>
        </dl>
        <h3 className="font-bold tracking-tight">Custo por insumo</h3>
        {!itens.length && <p className="py-4 text-sm text-neutro-500">Essa receita ainda não tem insumos cadastrados.</p>}
        <ul className="divide-y divide-border">
          {itens.map(item => (
            <li key={item.insumoId} className="py-4">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-semibold">
                <LinkFicha tipo="insumo" id={item.insumoId} className="group min-w-28 flex-1 text-[15px] leading-snug text-balance wrap-anywhere hover:text-rosa hover:underline">
                  {item.nome}&nbsp;<ArrowUpRight aria-hidden className="inline size-3.5 text-neutro-400 group-hover:text-rosa" />
                </LinkFicha>
                <p className="ml-auto text-right text-base tracking-tight">
                  <span className="whitespace-nowrap">{item.quantidade.toLocaleString("pt-BR")} {item.unidadeBase}</span>
                  <span aria-hidden className="mx-1.5 font-normal text-neutro-400">/</span>
                  <span className="sr-only"> ao custo de </span>
                  <strong className="text-lg font-bold">{formatarMoeda(item.custoNaReceita)}</strong>
                </p>
              </div>
              <p className="mt-1 text-[13px] text-neutro-500">
                {formatarMoeda(item.custoUnitario)}/{UNIDADE_GRANDE[item.unidadeBase]}
                {" · "}{item.custoPorCookie.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 })} por cookie
              </p>
              <div className="my-1.5 flex items-center gap-2">
                <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-berinjela-50">
                  <div className="barra-meta h-full rounded-full bg-berinjela/75" style={{ width: `${item.fatiaDoCusto * 100}%` }} />
                </div>
                <span className="w-9 text-right text-xs text-neutro-500">{(item.fatiaDoCusto * 100).toFixed(0)}%</span>
              </div>
              <p className={`flex items-center gap-1.5 text-xs ${item.ehGargalo ? "font-medium text-atencao-text" : "text-neutro-500"}`}>
                {item.ehGargalo && <AlertTriangle className="size-3.5 shrink-0" />}
                {item.estoqueAtual === 0 && item.custoUnitario > 0
                  ? "Sem estoque · último custo médio"
                  : `${item.estoqueAtual.toLocaleString("pt-BR")} ${item.unidadeBase} em estoque · rende ${Math.max(0, Math.floor(item.receitasPossiveis * rendimento))} cookies`}
                {item.ehGargalo && " · limita a produção"}
              </p>
            </li>
          ))}
        </ul>
        <div className="sticky -bottom-4 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-white px-1 pt-4 pb-1 sm:-bottom-6">{acoes}</div>
      </Modal>
    </>
  );
}
