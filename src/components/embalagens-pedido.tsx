"use client";

import { ChevronDown, Package, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useState, useTransition } from "react";
import { Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { salvarEmbalagensPedido } from "@/lib/actions/pedidos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Pedido } from "@/components/pedido-detalhe-modal";
import type { EncomendaDetalhe } from "@/components/encomenda-detalhe-modal";
import {
  agruparEmbalagens, preverEmbalagens, sugerirEmbalagens, trocarEmbalagem,
  type ConsumoEmbalagem, type EmbalagemDisponivel, type LinhaEmbalagem,
} from "@/lib/embalagens";
import { calcularMargemPedido, custoEmbalagens } from "@/lib/margem-pedido";
import { formatarMoeda } from "@/lib/formatacao";

export function SelecionarEmbalagens({ opcoes, quantidades, onChange }: {
  opcoes: EmbalagemDisponivel[];
  quantidades: Record<string, number>;
  onChange: (quantidades: Record<string, number>) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="sr-only">Quantidades por tipo de embalagem</legend>
      {opcoes.length > 0 && <p className="text-xs text-neutro-500">Ao criar o pedido, você confirma a baixa dos itens preenchidos. Para decidir depois, deixe em branco.</p>}
      {opcoes.length ? opcoes.map((opcao) => (
        <label key={opcao.id} className="flex items-center justify-between gap-2 text-sm text-berinjela">
          <span>{opcao.nome}<small className="block text-xs text-neutro-500">{opcao.estoque_atual} un. em estoque</small></span>
          <Input type="number" min={0} step={1} inputMode="numeric" placeholder="0"
            className="max-w-20" value={quantidades[opcao.id] || ""}
            onChange={(e) => {
              const qtd = Number(e.target.value);
              if (Number.isSafeInteger(qtd) && qtd >= 0) onChange({ ...quantidades, [opcao.id]: qtd });
            }} />
        </label>
      )) : <p className="text-xs text-neutro-500">Cadastre um insumo na categoria Embalagens com unidade “un”.</p>}
    </fieldset>
  );
}

function dinheiro(valor: number | null) {
  return valor == null ? "Pendente" : formatarMoeda(valor);
}

function ListaConfirmada({ consumos }: { consumos: ConsumoEmbalagem[] }) {
  if (!consumos.length) return <p className="text-sm">Sem embalagem</p>;
  return (
    <ul className="space-y-1 text-sm text-neutro-700">
      {agruparEmbalagens(consumos).map(({ insumo_id, quantidade }) => {
        const itens = consumos.filter(c => c.insumo_id === insumo_id);
        return <li key={insumo_id} className="flex justify-between gap-2">
          <span className="wrap-anywhere">{quantidade} × {itens[0].nome}</span>
          <span className="shrink-0">{dinheiro(custoEmbalagens(itens))}</span>
        </li>;
      })}
    </ul>
  );
}

type Edicao = { linhas: LinhaEmbalagem[]; sem: boolean; revisao: number };

export function EmbalagensDoPedido({ pedido, opcoes, aoSalvar }: {
  pedido: Pedido | EncomendaDetalhe;
  opcoes: EmbalagemDisponivel[];
  aoSalvar?: () => void;
}) {
  const [edicao, editar] = useState<Edicao | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const consumos = pedido.pedido_embalagens;
  const historico = [...pedido.pedido_embalagens_historico].sort((a, b) => b.revisao - a.revisao);
  const revisao = historico[0]?.revisao ?? 0;
  const informada = revisao > 0 || consumos.length > 0;
  const cancelado = pedido.status === "cancelado";
  const acerto = "acerto" in pedido ? pedido.acerto : undefined;
  const editavel = !cancelado && !acerto;
  const { linhas: sugestao, avulsos } = "acerto" in pedido
    ? { linhas: [], avulsos: 0 } : sugerirEmbalagens(pedido.pedido_itens, opcoes);
  const inicial = { linhas: informada ? agruparEmbalagens(consumos) : sugestao, sem: false, revisao };
  const aberto = editavel && !informada && pedido.status !== "entregue";
  const emEdicao = editavel && (edicao !== null || aberto);
  const { linhas, sem } = edicao ?? inicial;
  const disponiveis = opcoes.filter(o => !linhas.some(l => l.insumo_id === o.id));
  const { previsoes, custo, pendencia } = preverEmbalagens(linhas, opcoes, consumos);
  const resumo = calcularMargemPedido(pedido, acerto, emEdicao ? (sem ? 0 : custo) : undefined);
  const podeConfirmar = sem || (custo != null && !pendencia);
  const temPrevia = emEdicao && (sem || linhas.length > 0);

  function alterar(novas: LinhaEmbalagem[], semEmbalagem = false) {
    setErro("");
    editar({ linhas: novas, sem: semEmbalagem, revisao: edicao?.revisao ?? revisao });
  }

  function confirmar() {
    iniciar(async () => {
      try {
        const itens = sem ? [] : linhas.map(({ insumo_id, quantidade }) => ({ insumo_id, quantidade }));
        const resultado = await salvarEmbalagensPedido(pedido.id, itens, edicao?.revisao ?? revisao);
        if (resultado.erro) { setErro(resultado.erro); return; }
        setErro("");
        editar(null);
        aoSalvar?.();
        toast(sem ? "Confirmado sem embalagem" : "Embalagens confirmadas");
      } catch {
        setErro("Não foi possível confirmar. Confira os dados do pedido antes de tentar novamente.");
      }
    });
  }

  return (
    <section aria-label="Embalagens e margem" className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex items-center gap-2 text-base font-bold tracking-tight">
          <Package aria-hidden className="size-[18px]" />Embalagens
        </h3>
        <Badge tone={!informada || cancelado ? "neutral" : "salvia"}>
          {!informada ? "Não informada" : cancelado && consumos.length ? "Devolvidas" : "Confirmada"}
        </Badge>
      </div>
      {emEdicao ? (
        <fieldset disabled={pendente} className="min-w-0 space-y-3">
          <legend className="sr-only">Embalagens usadas</legend>
          <p className="text-[13px] leading-5 text-neutro-700">
            {informada ? "Ao confirmar, o estoque muda só pela diferença."
              : avulsos ? "Sugestão para os cookies avulsos. Confirme só o que usou."
              : "Escolha o que usou. O estoque só muda ao confirmar."}
            {!informada && avulsos > 5 && " Adicione as sacolas que precisar."}
          </p>
          {!sem && <>
            {linhas.length > 0 && <div className="space-y-2.5">
              <div className="grid grid-cols-[minmax(0,1fr)_4.25rem_2.75rem] gap-1.5 text-xs font-semibold text-neutro-500 max-[440px]:hidden">
                <span>Embalagem</span><span className="text-center">Qtd.</span>
              </div>
              {linhas.map((linha, i) => {
                const { nome, custo, aviso, estimado } = previsoes[i];
                const opcao = opcoes.find(o => o.id === linha.insumo_id);
                const descricao = "embalagem-" + pedido.id + "-" + i;
                return <div key={i}>
                  <div className="grid grid-cols-[minmax(0,1fr)_4.25rem_2.75rem] items-center gap-x-1.5 gap-y-1 max-[440px]:grid-cols-[minmax(0,1fr)_6rem_2.75rem]">
                    <Select aria-label={"Embalagem " + (i + 1)} aria-describedby={descricao}
                      className="truncate pl-2.5 max-[440px]:col-span-3 max-sm:text-base" value={linha.insumo_id}
                      onChange={e => alterar(trocarEmbalagem(linhas, i, e.target.value))}>
                      {!opcao && <option value={linha.insumo_id} disabled>{nome}</option>}
                      {opcoes.map(o => <option key={o.id} value={o.id}>
                        {o.nome}{o.id !== linha.insumo_id && !disponiveis.includes(o) && " · somar quantidades"}
                      </option>)}
                    </Select>
                    <label className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-neutro-500 min-[440px]:hidden">Qtd.</span>
                      <Input type="number" min={1} max={2147483647} step={1} inputMode="numeric" value={linha.quantidade || ""}
                        className="px-1 text-center max-sm:text-base" aria-label={"Quantidade de " + nome}
                        aria-describedby={descricao} aria-invalid={aviso === "Quantidade inválida"}
                        onChange={e => alterar(linhas.map((l, j) => i === j ? { ...l, quantidade: Number(e.target.value) } : l))} />
                    </label>
                    <IconButton size="toque" aria-label={"Remover " + nome} tone="destructive"
                      onClick={() => alterar(linhas.filter((_, j) => i !== j))}><X /></IconButton>
                    <p id={descricao} className="flex flex-wrap justify-between gap-x-2 pr-1 text-xs leading-5 text-neutro-500 max-[440px]:col-start-1 max-[440px]:row-start-2 max-[440px]:flex-col min-[440px]:col-span-3">
                      <span className={aviso ? "font-medium text-atencao-text" : ""}>
                        {aviso}{aviso && opcao && " · "}{opcao && opcao.estoque_atual + " em estoque"}
                      </span>
                      <span>{estimado && custo != null && "Est. "}{dinheiro(custo)}</span>
                    </p>
                  </div>
                </div>;
              })}
            </div>}
            {disponiveis.length > 0 && <Select aria-label="Adicionar embalagem" value="" className="font-medium max-sm:text-base"
              onChange={e => alterar([...linhas, { insumo_id: e.target.value, quantidade: 1 }])}>
              <option value="" disabled>Adicionar embalagem…</option>
              {disponiveis.map(o => <option key={o.id} value={o.id}>{o.nome} · {o.estoque_atual} un.</option>)}
            </Select>}
          </>}
          <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-5 accent-rosa" checked={sem}
              onChange={e => alterar(linhas, e.target.checked)} />
            Sem embalagem
          </label>
          {sem && consumos.length > 0 && <p className="text-sm text-atencao-text">A confirmação devolve todas as embalagens ao estoque.</p>}
        </fieldset>
      ) : (
        <>
          {informada && <ListaConfirmada consumos={consumos} />}
          {editavel && <Button type="button" size="sm" variant="secondary" onClick={() => editar(inicial)}>
            {informada ? "Corrigir embalagens" : "Informar embalagens"}
          </Button>}
        </>
      )}
      {!cancelado && <div className="rounded-xl bg-berinjela-50 p-4 text-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
          <h3 className="font-semibold">Margem de contribuição</h3>
          {(temPrevia || acerto === null) && <Badge tone="atencao">Prévia</Badge>}
        </div>
        <dl className="space-y-1.5 text-neutro-700">
          {[
            [acerto ? "Receita do acerto" : "Receita após descontos", dinheiro(resumo.receita)],
            ["Custo dos cookies", dinheiro(resumo.cookies)],
            ["Embalagens", !informada && !temPrevia ? "Não informada" : dinheiro(resumo.embalagens)],
            ["Taxas conhecidas", dinheiro(resumo.taxas)],
          ].map(([nome, valor]) => (
            <div key={nome} className="flex flex-wrap justify-between gap-x-2"><dt>{nome}</dt><dd>{valor}</dd></div>
          ))}
        </dl>
        <div aria-live="polite" aria-atomic="true" className="mt-3 flex flex-wrap items-baseline justify-between gap-1 border-t border-border pt-2 font-bold">
          <span className={resumo.margem != null && resumo.margem < 0 ? "text-erro-text" : "text-berinjela"}>
            {resumo.margem == null ? "Margem pendente" : dinheiro(resumo.margem)}
          </span>
          {resumo.percentual != null && <span>{resumo.percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</span>}
        </div>
        {temPrevia && !sem && previsoes.some(p => p.estimado) &&
          <p className="mt-2 text-xs leading-5 text-atencao-text">Estimativa com custo de referência. Confira o saldo e o custo dos lotes antes de confirmar.</p>}
        {acerto === null && <p className="mt-2 text-xs text-neutro-500">O Financeiro considera o valor e as unidades vendidas no acerto.</p>}
      </div>}
      {emEdicao && <>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {edicao && <Button type="button" variant="ghost" disabled={pendente} onClick={() => { editar(null); setErro(""); }}>
            {aberto && avulsos ? "Restaurar sugestão" : "Cancelar"}
          </Button>}
          <Button type="button" className="max-sm:w-full" disabled={!podeConfirmar} loading={pendente} onClick={confirmar}>
            {sem ? "Confirmar sem embalagem" : informada ? "Confirmar correção" : "Confirmar embalagens"}
          </Button>
        </div>
      </>}
      {historico.length > 0 && <details className="group text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-rosa [&::-webkit-details-marker]:hidden">
          Histórico de embalagens ({historico.length}) <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
        </summary>
        <ol className="divide-y divide-border">
          {historico.map(h => <li key={h.revisao} className="space-y-1 py-2">
            <p className="text-xs font-semibold text-neutro-500">{h.revisao === 1 ? "Confirmação" : "Correção"} · {new Date(h.criado_em).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}</p>
            <ListaConfirmada consumos={h.depois} />
          </li>)}
        </ol>
      </details>}
    </section>
  );
}
