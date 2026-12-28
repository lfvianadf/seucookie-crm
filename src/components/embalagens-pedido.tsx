"use client";

import { Minus, Package, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { AcoesConsumo } from "@/components/acoes-consumo";
import { Modal } from "@/components/modal";
import { IconButton } from "@/components/ui/icon-button";
import { useState, useTransition } from "react";
import { Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { salvarEmbalagensPedido } from "@/lib/actions/pedidos";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HistoricoConsumos, ListaConfirmada } from "@/components/consumos-confirmados";
import { FinalizacoesDoPedido } from "@/components/finalizacoes-pedido";
import type { FinalizacaoDisponivel } from "@/lib/finalizacoes";
import type { Pedido } from "@/components/pedido-detalhe-modal";
import type { EncomendaDetalhe } from "@/components/encomenda-detalhe-modal";
import {
  agruparEmbalagens, estadoEmbalagem, preverEmbalagens, sugerirEmbalagens, trocarEmbalagem,
  type EmbalagemDisponivel, type LinhaEmbalagem,
} from "@/lib/embalagens";
import { calcularMargemPedido } from "@/lib/margem-pedido";
import { formatarMoeda } from "@/lib/formatacao";

function dinheiro(valor: number | null) {
  return valor == null ? "Pendente" : formatarMoeda(valor);
}

type Edicao = { linhas: LinhaEmbalagem[]; sem: boolean; revisao: number };

export function CustosDoPedido({ pedido, opcoes, finalizacoes, aoSalvar }: {
  pedido: Pedido | EncomendaDetalhe;
  opcoes: EmbalagemDisponivel[];
  finalizacoes: FinalizacaoDisponivel[];
  aoSalvar?: () => void;
}) {
  const [edicao, editar] = useState<Edicao | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const consumos = pedido.pedido_embalagens;
  const historico = [...pedido.pedido_embalagens_historico].sort((a, b) => b.revisao - a.revisao);
  const { estado, revisao } = estadoEmbalagem(pedido);
  const informada = estado !== "pendente";
  const cancelado = pedido.status === "cancelado";
  const acerto = "acerto" in pedido ? pedido.acerto : undefined;
  const editavel = !cancelado && !acerto;
  const { linhas: sugestao, avulsos } = informada || !editavel || "acerto" in pedido
    ? { linhas: [], avulsos: 0 } : sugerirEmbalagens(pedido.pedido_itens, opcoes);
  const padrao = preverEmbalagens(sugestao, opcoes);
  const { linhas, sem } = edicao ?? { linhas: sugestao, sem: !sugestao.length };
  const disponiveis = opcoes.filter(o => !linhas.some(l => l.insumo_id === o.id));
  const { previsoes, custo, pendencia } = edicao ? preverEmbalagens(linhas, opcoes, consumos) : padrao;
  const temPrevia = editavel && (edicao ? sem || linhas.length > 0 : pedido.status !== "entregue" && sugestao.length > 0);
  const resumo = calcularMargemPedido(pedido, acerto, temPrevia ? (sem ? 0 : custo) : undefined);
  const podeConfirmar = sem || (custo != null && !pendencia);

  function alterar(novas: LinhaEmbalagem[], semEmbalagem = false) {
    setErro("");
    editar({ linhas: novas, sem: semEmbalagem, revisao: edicao?.revisao ?? revisao });
  }

  function fechar() {
    if (pendente) return;
    editar(null);
    setErro("");
  }

  function confirmar() {
    if (pendente || !podeConfirmar) return;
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

  return <>
    <FinalizacoesDoPedido pedido={pedido} opcoes={finalizacoes} aoSalvar={aoSalvar}
      legado={resumo.legado} informada={resumo.finalizacaoInformada} editavel={editavel} />
    <section aria-label="Embalagens e margem" className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex items-center gap-2 text-base font-bold tracking-tight">
          <Package aria-hidden className="size-[18px]" />Embalagens
        </h3>
        <Badge tone={!informada || cancelado ? "neutral" : "salvia"}>
          {estado === "devolvidas" ? "Devolvidas" : informada ? "Confirmadas" : avulsos ? "Sugestão" : "Não informadas"}
        </Badge>
      </div>
      {informada ? (
        <>
          <ListaConfirmada consumos={consumos} />
          {editavel && <Button type="button" variant="secondary" className="min-h-12 w-full sm:w-auto"
            onClick={() => alterar(agruparEmbalagens(consumos), !consumos.length)}>
            <SlidersHorizontal aria-hidden className="size-4" />Corrigir embalagens
          </Button>}
        </>
      ) : editavel && (
        <>
          {avulsos ? (
            <ul className="divide-y divide-border rounded-2xl bg-berinjela-50 px-4">
              {padrao.previsoes.map(({ nome, custo, aviso, estimado }, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold wrap-anywhere">{nome}</p>
                    <p className="text-[13px] text-neutro-700 tabular-nums">
                      {custo != null && <>{estimado && "Estimativa de "}{dinheiro(custo)}</>}
                      {aviso && <span className="block font-medium text-atencao-text">{aviso}</span>}
                    </p>
                  </div>
                  <span className="shrink-0 text-xl font-bold tracking-tight tabular-nums">
                    {sugestao[i].quantidade} <span className="text-base font-medium">un</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutro-700">Sem sugestão de embalagem para este pedido.</p>}
          {avulsos > 5 && <p className="text-sm text-neutro-700">Para incluir sacolas, toque em Ajustar.</p>}
          {erro && !edicao && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <AcoesConsumo tipo="embalagem" comSugestao={!!avulsos} podeConfirmar={podeConfirmar}
            pendente={pendente && !edicao} ajustar={() => alterar(sugestao)} confirmar={confirmar} />
        </>
      )}
      <HistoricoConsumos historico={historico} />
      {!cancelado && <div className="rounded-xl bg-berinjela-50 p-4 text-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
          <h3 className="font-semibold">Margem de contribuição</h3>
          {(temPrevia || acerto === null) && <Badge tone="atencao">{temPrevia ? "Prévia de embalagens" : "Prévia"}</Badge>}
        </div>
        <dl className="space-y-1.5 text-neutro-700">
          {[
            [acerto ? "Receita do acerto" : "Receita após descontos", dinheiro(resumo.receita)],
            [resumo.legado ? "Custo dos cookies" : "Base dos cookies", dinheiro(resumo.cookies)],
            ["Finalizações", resumo.legado ? "Sem separação" : resumo.finalizacaoInformada ? dinheiro(resumo.finalizacoes) : "Não informadas"],
            ["Embalagens", !informada && !temPrevia ? "Não informadas" : dinheiro(resumo.embalagens)],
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
      {editavel && edicao && (
        <Modal open title={informada ? "Corrigir embalagens" : "Ajustar embalagens"} onClose={fechar}
          description={informada ? "Corrija os totais usados. O estoque muda só pela diferença."
            : "Informe quantas unidades de cada embalagem você usou no pedido."}
          rodape={<>
            {erro && <p role="alert" className="w-full text-sm text-erro-text">{erro}</p>}
            <Button type="button" variant="ghost" className="min-h-12" disabled={pendente} onClick={fechar}>Cancelar</Button>
            <Button type="button" className="min-h-12 grow sm:grow-0" disabled={!podeConfirmar}
              loading={pendente} onClick={confirmar}>{informada ? "Salvar correção" : "Confirmar"}</Button>
          </>}>
          <fieldset disabled={pendente} className="min-w-0 space-y-3">
            <legend className="sr-only">Embalagens usadas</legend>
            {!sem && <>
              {linhas.map((linha, i) => {
                const { nome, custo, aviso, estimado } = previsoes[i];
                const opcao = opcoes.find(o => o.id === linha.insumo_id);
                const descricao = "embalagem-" + pedido.id + "-" + i;
                const qtd = linha.quantidade;
                function mudarQuantidade(quantidade: number) {
                  alterar(linhas.map((l, j) => i === j ? { ...l, quantidade } : l));
                }
                return <div key={i} className="space-y-2 rounded-2xl bg-berinjela-50 p-3">
                  <div className="flex items-center gap-2">
                    <Select aria-label={"Embalagem " + (i + 1)} aria-describedby={descricao}
                      className="min-h-12 truncate text-base! font-semibold" value={linha.insumo_id}
                      onChange={e => alterar(trocarEmbalagem(linhas, i, e.target.value))}>
                      {!opcao && <option value={linha.insumo_id} disabled>{nome}</option>}
                      {opcoes.map(o => <option key={o.id} value={o.id}>
                        {o.nome}{o.id !== linha.insumo_id && !disponiveis.includes(o) && " · somar quantidades"}
                      </option>)}
                    </Select>
                    <IconButton size="toque" aria-label={"Remover " + nome} tone="destructive"
                      onClick={() => alterar(linhas.filter((_, j) => i !== j))}><Trash2 /></IconButton>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                    <div className="text-[13px] wrap-anywhere text-neutro-700 tabular-nums max-[361px]:text-xs">
                      <p className="font-semibold">{estimado && custo != null && "Est. "}{dinheiro(custo)}</p>
                      {opcao && <p>{opcao.estoque_atual} em estoque</p>}
                    </div>
                    <div className="flex items-center gap-2 max-[361px]:gap-1">
                      <IconButton size="toque" tone="secondary" aria-label={"Diminuir " + nome}
                        disabled={qtd <= 1} onClick={() => mudarQuantidade(qtd - 1)}><Minus /></IconButton>
                      <Input type="number" min={1} max={2147483647} step={1} inputMode="numeric" value={qtd || ""}
                        className="min-h-12 w-16! px-1! text-center text-base! font-semibold tabular-nums [appearance:textfield] max-[361px]:w-14! [&::-webkit-inner-spin-button]:appearance-none"
                        aria-label={"Quantidade de " + nome} aria-describedby={descricao}
                        aria-invalid={aviso === "Quantidade inválida"} onFocus={e => e.currentTarget.select()}
                        onChange={e => mudarQuantidade(Number(e.target.value))} />
                      <IconButton size="toque" tone="secondary" aria-label={"Aumentar " + nome}
                        disabled={qtd >= 2147483647} onClick={() => mudarQuantidade(qtd + 1)}><Plus /></IconButton>
                    </div>
                  </div>
                  <p id={descricao} className="text-[13px] font-medium text-atencao-text empty:hidden">{aviso}</p>
                </div>;
              })}
              {disponiveis.length > 0 && <Select aria-label="Adicionar embalagem" value=""
                className="min-h-12 truncate border-dashed font-medium max-sm:text-base"
                onChange={e => alterar([...linhas, { insumo_id: e.target.value, quantidade: 1 }])}>
                <option value="" disabled>Adicionar embalagem…</option>
                {disponiveis.map(o => <option key={o.id} value={o.id}>{o.nome} · {o.estoque_atual} un.</option>)}
              </Select>}
            </>}
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3.5 text-sm font-medium has-checked:border-rosa has-checked:bg-rosa/5">
              <input type="checkbox" className="size-5 accent-rosa" checked={sem}
                onChange={e => alterar(linhas, e.target.checked)} />
              Sem embalagem
            </label>
            {sem && consumos.length > 0 && <p className="text-sm text-atencao-text">A confirmação devolve todas as embalagens ao estoque.</p>}
            {temPrevia && <div aria-live="polite" className="flex flex-wrap justify-between gap-2 text-sm">
              <span>Embalagens <strong>{dinheiro(resumo.embalagens)}</strong></span>
              <span>{resumo.margem == null ? "Margem pendente" : <>Margem prevista <strong>{dinheiro(resumo.margem)}</strong></>}</span>
            </div>}
          </fieldset>
        </Modal>
      )}
    </section>
  </>;
}
