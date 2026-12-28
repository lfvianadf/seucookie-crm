"use client";

import { LinkFicha } from "./link-ficha";
import { AlertTriangle, ArrowUpRight } from "lucide-react";
import { Modal } from "@/components/modal";
import { formatarMoeda } from "@/lib/formatacao";
import { UNIDADE_GRANDE } from "@/lib/unidade";
import { calcularCustoPrecificacao, ETAPA_RECEITA, type CustoReceita } from "@/lib/receita-custo";

function valor(custo: number | null) {
  return custo == null ? "Pendente" : formatarMoeda(custo);
}

export function CustoGeral({ total }: { total: CustoReceita["total"] }) {
  return (
    <span className="mt-4 grid w-full grid-cols-[1fr_auto] items-baseline gap-x-2 gap-y-1 text-[13px] text-neutro-500 tabular-nums">
      <span>Custo por cookie</span>
      <strong className="text-right text-xl font-semibold tracking-tight text-berinjela">{valor(total.custoPorCookie)}</strong>
      <span>Precificação (+10%)</span>
      <span className="text-right font-semibold text-berinjela">{valor(calcularCustoPrecificacao(total.custoPorCookie))}</span>
      <span>Por receita</span>
      <span className="text-right">{valor(total.custoReceita)}</span>
    </span>
  );
}

export function ResumoCustos({ custos }: { custos: CustoReceita }) {
  const linhas: { nome: string; custo: CustoReceita["total"]; parte?: boolean }[] = [{ nome: "Base", custo: custos }];
  if (custos.recheio) {
    if (custos.massa) linhas.push({ nome: "Massa", custo: custos.massa, parte: true });
    linhas.push({ nome: "Recheio", custo: custos.recheio, parte: true });
  }
  if (custos.finalizacao) linhas.push(
    { nome: "Finalização", custo: custos.finalizacao },
    { nome: "Total", custo: custos.total },
  );
  return (
    <span className="grid w-full grid-cols-[1fr_auto_auto] items-baseline gap-x-2 gap-y-1 text-[13px] text-neutro-500 tabular-nums wrap-anywhere">
      <span>Custo</span><span className="text-right">Por cookie</span><span className="text-right">Por receita</span>
      {[false, true].map(precificar => (
        <span className="contents" key={String(precificar)}>
          {precificar && <span className="col-span-3 mt-1 border-t border-border pt-2 font-medium">Custo de precificação (+10%)</span>}
          {linhas.map(({ nome, custo, parte }) => (
            <span className="contents" key={nome}>
              <span className={parte ? "ml-1 border-l-2 border-berinjela/20 pl-2 text-xs" : "font-medium text-berinjela"}>{nome}</span>
              {[custo.custoPorCookie, custo.custoReceita].map((c, i) => (
                <span key={i} className={parte ? "text-right text-xs" : "text-right text-sm font-semibold tracking-tight text-berinjela"}>
                  {valor(precificar ? calcularCustoPrecificacao(c) : c)}
                </span>
              ))}
            </span>
          ))}
        </span>
      ))}
      {!custos.finalizacao && <span className="col-span-3 mt-1">Sem finalização na ficha</span>}
    </span>
  );
}

export function ReceitaCustoModal({
  nome, rendimento, custos, acoes, open, onOpenChange, children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nome: string;
  rendimento: number;
  custos: CustoReceita;
  acoes: React.ReactNode;
  children: React.ReactNode;
}) {
  const { cookiesPossiveis, detalhamento: itens } = custos;
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => onOpenChange(true)}
        className="group flex h-full w-full flex-col items-start justify-between rounded-[1.25rem] border border-border bg-white p-5 text-left shadow-sm transition duration-200 motion-safe:hover:-translate-y-0.5 hover:border-berinjela/25 hover:shadow-md">
        {children}
        <span className="sr-only">Ver ficha e custos</span>
      </button>
      <Modal open={open} onClose={() => onOpenChange(false)} title={nome}
        description={`Rendimento de ${rendimento} cookies por receita`} maxWidth="max-w-2xl">
        <div className="mb-5 rounded-2xl bg-berinjela-50 p-4">
          <ResumoCustos custos={custos} />
          <p className="mt-3 text-[13px] text-neutro-700">
            A base inclui massa e recheio. O estoque rende <strong>{cookiesPossiveis} {cookiesPossiveis === 1 ? "cookie" : "cookies"}</strong>.
            {" "}A finalização só sai do estoque quando confirmada no pedido.
          </p>
        </div>
        <h3 className="font-bold tracking-tight">Custo por insumo</h3>
        {!itens.length && <p className="py-4 text-sm text-neutro-500">Essa receita ainda não tem insumos cadastrados.</p>}
        <ul className="divide-y divide-border">
          {itens.map(item => (
            <li key={item.etapa + item.insumoId} className="py-4">
              <p className="mb-1 text-xs font-medium text-neutro-500">
                {ETAPA_RECEITA[item.etapa]}
                {" · "}{(item.quantidade / rendimento).toLocaleString("pt-BR", { maximumFractionDigits: 4 })} {item.unidadeBase} por cookie
              </p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 font-semibold">
                <LinkFicha tipo="insumo" id={item.insumoId} className="group min-w-28 flex-1 text-[15px] leading-snug text-balance wrap-anywhere hover:text-rosa hover:underline">
                  {item.nome}&nbsp;<ArrowUpRight aria-hidden className="inline size-3.5 text-neutro-400 group-hover:text-rosa" />
                </LinkFicha>
                <p className="ml-auto text-right text-base tracking-tight">
                  <span className="whitespace-nowrap">{item.quantidade.toLocaleString("pt-BR")} {item.unidadeBase}</span>
                  <span aria-hidden className="mx-1.5 font-normal text-neutro-400">/</span>
                  <span className="sr-only"> ao custo de </span>
                  <strong className="text-lg font-bold">{valor(item.custoNaReceita)}</strong>
                </p>
              </div>
              {item.custoPorCookie != null && item.custoUnitario != null && item.unidadeBase && <p className="mt-1 text-[13px] text-neutro-500">
                {formatarMoeda(item.custoUnitario)}/{UNIDADE_GRANDE[item.unidadeBase]}
                {" · "}{item.custoPorCookie.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 3, maximumFractionDigits: 3 })} por cookie
              </p>}
              {item.fatiaDoCusto != null && <div className="my-1.5 flex items-center gap-2">
                <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-berinjela-50">
                  <div className="barra-meta h-full rounded-full bg-berinjela/75" style={{ width: `${item.fatiaDoCusto * 100}%` }} />
                </div>
                <span className="w-9 text-right text-xs text-neutro-500">{(item.fatiaDoCusto * 100).toFixed(0)}%</span>
              </div>}
              {item.unidadeBase && <p className={`flex items-center gap-1.5 text-xs ${item.ehGargalo ? "font-medium text-atencao-text" : "text-neutro-500"}`}>
                {item.ehGargalo && <AlertTriangle className="size-3.5 shrink-0" />}
                {item.estoqueAtual === 0 && item.custoUnitario != null
                  ? "Sem estoque · último custo médio"
                  : `${item.estoqueAtual.toLocaleString("pt-BR")} ${item.unidadeBase} em estoque · rende ${Math.max(0, Math.floor(item.receitasPossiveis * rendimento))} cookies`}
                {item.ehGargalo && " · limita a produção"}
              </p>}
            </li>
          ))}
        </ul>
        <div className="sticky -bottom-4 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t border-border bg-white px-1 pt-4 pb-1 sm:-bottom-6">{acoes}</div>
      </Modal>
    </>
  );
}
