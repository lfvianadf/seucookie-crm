import { Check, ChefHat, Minus, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { HistoricoConsumos, ListaConfirmada } from "@/components/consumos-confirmados";
import type { EncomendaDetalhe } from "@/components/encomenda-detalhe-modal";
import { Modal } from "@/components/modal";
import type { Pedido } from "@/components/pedido-detalhe-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { salvarFinalizacoesPedido } from "@/lib/actions/pedidos";
import { agruparEmbalagens } from "@/lib/embalagens";
import { lerQuantidadeFinalizacao, sugerirFinalizacoes, type FinalizacaoDisponivel } from "@/lib/finalizacoes";

type Linha = { insumo_id: string; quantidade: string };
type Edicao = { linhas: Linha[]; sem: boolean; revisao: number };

function quantidadeTexto(valor: number) {
  return valor.toLocaleString("pt-BR", { useGrouping: false });
}

export function FinalizacoesDoPedido({ pedido, opcoes, legado, informada, editavel, aoSalvar }: {
  pedido: Pedido | EncomendaDetalhe;
  opcoes: FinalizacaoDisponivel[];
  legado: boolean;
  informada: boolean;
  editavel: boolean;
  aoSalvar?: () => void;
}) {
  const [edicao, editar] = useState<Edicao | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const consumos = pedido.pedido_finalizacoes;
  const historico = [...pedido.pedido_finalizacoes_historico].sort((a, b) => b.revisao - a.revisao);
  const revisao = historico[0]?.revisao ?? 0;
  const sugestao = informada || legado || "acerto" in pedido ? [] : sugerirFinalizacoes(pedido.pedido_itens, pedido.pedido_custos_receita);
  const confirmadas = agruparEmbalagens(consumos);
  const inicial = (informada ? confirmadas : sugestao).map(({ insumo_id, quantidade }) => {
    const unidade = opcoes.find(o => o.id === insumo_id)?.unidade_base;
    const mudou = unidade && sugestao.some(s => s.insumo_id === insumo_id && s.unidade_base !== unidade);
    return { insumo_id, quantidade: mudou ? "" : quantidadeTexto(quantidade) };
  });
  const { linhas, sem } = edicao ?? { linhas: inicial, sem: !inicial.length };
  const disponiveis = opcoes.filter(o => !linhas.some(l => l.insumo_id === o.id));
  const itens = linhas.map(({ insumo_id, quantidade }) => {
    const opcao = opcoes.find(o => o.id === insumo_id);
    const anterior = confirmadas.find(c => c.insumo_id === insumo_id)?.quantidade ?? 0;
    const referencia = consumos.find(c => c.insumo_id === insumo_id) ?? sugestao.find(c => c.insumo_id === insumo_id);
    const qtd = lerQuantidadeFinalizacao(quantidade) ?? 0;
    const mudou = opcao && referencia && opcao.unidade_base !== referencia.unidade_base;
    const aviso = mudou && (!qtd || anterior > 0) ? "A unidade mudou. Confira o cadastro e a quantidade."
      : !qtd ? "Use uma quantidade positiva com até 3 decimais."
      : !opcao && qtd > anterior ? "Insumo inativo. Troque ou remova."
      : qtd > Number((anterior + (opcao?.estoque_atual ?? 0)).toFixed(3)) ? "Saldo insuficiente." : "";
    return { insumo_id, qtd, opcao, nome: opcao?.nome ?? referencia?.nome,
      unidade: opcao?.unidade_base ?? referencia?.unidade_base, aviso };
  });
  const podeConfirmar = sem || (itens.length > 0 && !itens.some(i => i.aviso));

  function alterar(novas: Linha[], semUso = false) {
    setErro("");
    editar({ linhas: novas, sem: semUso, revisao: edicao?.revisao ?? revisao });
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
        const usos = sem ? [] : itens.map(({ insumo_id, qtd }) => ({ insumo_id, quantidade: qtd }));
        const resultado = await salvarFinalizacoesPedido(pedido.id, usos, edicao?.revisao ?? revisao);
        if (resultado.erro) { setErro(resultado.erro); return; }
        setErro("");
        editar(null);
        aoSalvar?.();
        toast(sem ? "Confirmado sem finalização" : "Finalizações confirmadas");
      } catch {
        setErro("Não foi possível confirmar. Confira o pedido antes de tentar novamente.");
      }
    });
  }

  return (
    <section aria-label="Finalizações" className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto flex items-center gap-2 text-base font-bold tracking-tight">
          <ChefHat aria-hidden className="size-[18px]" />Finalizações
        </h3>
        <Badge tone={informada && !legado ? "salvia" : "neutral"}>
          {legado ? "Pedido antigo" : informada ? "Confirmadas" : editavel && sugestao.length ? "Da receita" : "Não informadas"}
        </Badge>
      </div>
      {legado ? (
        <p className="text-[13px] leading-5 text-neutro-700">
          O custo original pode incluir a finalização. A baixa separada está bloqueada neste pedido.
        </p>
      ) : informada ? (
        <>
          <ListaConfirmada consumos={consumos} finalizacao />
          {consumos.length > 0 && <p className="text-xs leading-5 text-neutro-500">
            O uso registrado impede a exclusão. O cancelamento mantém a baixa das finalizações.
          </p>}
          {editavel && <Button type="button" variant="secondary" className="min-h-12 w-full sm:w-auto"
            onClick={() => alterar(inicial, !consumos.length)}>
            <SlidersHorizontal aria-hidden className="size-4" />Corrigir finalizações
          </Button>}
        </>
      ) : editavel && (
        <>
          {sugestao.length ? (
            <ul className="divide-y divide-border rounded-2xl bg-berinjela-50 px-4">
              {sugestao.map(({ insumo_id, nome, quantidade, unidade_base, cookies, porCookie }, i) => (
                <li key={insumo_id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      <p className="font-semibold wrap-anywhere">{nome}</p>
                      <p className="text-[13px] text-neutro-700 tabular-nums">
                        {cookies} {cookies === 1 ? "cookie" : "cookies"}
                        {porCookie != null && Number(porCookie.toFixed(3)) === porCookie &&
                          ` × ${quantidadeTexto(porCookie)} ${unidade_base}`}
                      </p>
                    </div>
                    <span className="text-xl font-bold tracking-tight tabular-nums">
                      {quantidadeTexto(quantidade)} <span className="text-base font-medium">{unidade_base}</span>
                    </span>
                  </div>
                  {!edicao && itens[i].aviso && <p className="mt-1 text-sm font-medium text-atencao-text">{itens[i].aviso}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-neutro-700">Sem sugestão de cobertura para este pedido.</p>}
          {erro && !edicao && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" className="min-h-12 grow" disabled={pendente} onClick={() => alterar(inicial)}>
              {sugestao.length ? <><SlidersHorizontal aria-hidden className="size-4" />Ajustar</> : <><Plus aria-hidden className="size-4" />Adicionar</>}
            </Button>
            <Button type="button" className="min-h-12 grow-[2]" disabled={!podeConfirmar}
              aria-label={sugestao.length ? "Confirmar finalizações" : "Confirmar sem finalização"}
              loading={pendente && !edicao} onClick={confirmar}>
              {!pendente && <Check aria-hidden className="size-[18px]" />}
              {sugestao.length ? "Confirmar" : "Confirmar sem finalização"}
            </Button>
          </div>
        </>
      )}
      <HistoricoConsumos historico={historico} finalizacao />

      {editavel && !legado && edicao && (
        <Modal open onClose={fechar} title={informada ? "Corrigir finalizações" : "Ajustar finalizações"}
          description={informada ? "Corrija apenas erros de registro. Reduzir ou remover devolve a diferença ao estoque."
            : "Informe o total usado na cobertura. O recheio já saiu na produção."}
          rodape={<>
            {erro && <p role="alert" className="w-full text-sm text-erro-text">{erro}</p>}
            <Button type="button" variant="ghost" className="min-h-12" disabled={pendente} onClick={fechar}>Cancelar</Button>
            <Button type="button" className="min-h-12 grow sm:grow-0" disabled={!podeConfirmar} loading={pendente}
              onClick={confirmar}>{informada ? "Salvar correção" : "Confirmar"}</Button>
          </>}>
          <fieldset disabled={pendente} className="min-w-0 space-y-4">
            <legend className="sr-only">Finalizações usadas</legend>
            {!sem && <>
              {itens.map(({ insumo_id, opcao, nome, unidade, aviso, qtd }, i) => {
                const descricao = "finalizacao-" + pedido.id + "-" + i;
                const quantidade = linhas[i].quantidade;
                function mudarQuantidade(valor: string) {
                  alterar(linhas.map((l, j) => i === j ? { ...l, quantidade: valor } : l));
                }
                return <div key={insumo_id} className="space-y-3 rounded-2xl bg-berinjela-50 p-3 sm:p-4">
                  <div className="flex items-center gap-2">
                    <Select aria-label={"Finalização " + (i + 1)} aria-describedby={descricao}
                      className="min-h-12 truncate text-base! font-semibold" value={insumo_id}
                      onChange={e => {
                        const id = e.target.value;
                        const manter = opcoes.find(o => o.id === id)?.unidade_base === unidade;
                        alterar(linhas.map((l, j) => i === j ? { insumo_id: id, quantidade: manter ? quantidade : "" } : l));
                      }}>
                      {!opcao && <option value={insumo_id} disabled>{nome}</option>}
                      {opcoes.filter(o => o.id === insumo_id || disponiveis.includes(o)).map(o =>
                        <option key={o.id} value={o.id}>{o.nome} · {o.unidade_base}</option>)}
                    </Select>
                    <IconButton size="toque" aria-label={"Remover " + nome} tone="destructive"
                      onClick={() => alterar(linhas.filter((_, j) => i !== j))}><Trash2 /></IconButton>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconButton size="toque" tone="secondary" aria-label={`Diminuir ${nome} em 1 ${unidade}`}
                      disabled={qtd <= 1} onClick={() => mudarQuantidade(quantidadeTexto(qtd - 1))}><Minus /></IconButton>
                    <label className="relative min-w-0 flex-1">
                      <Input inputMode="decimal" value={quantidade} aria-label={`Quantidade de ${nome} em ${unidade}`}
                        className="min-h-12 px-8 text-center text-base! font-semibold tabular-nums"
                        placeholder="Total" aria-describedby={descricao} aria-invalid={!!aviso}
                        onFocus={e => e.currentTarget.select()} onChange={e => mudarQuantidade(e.target.value)} />
                      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">{unidade}</span>
                    </label>
                    <IconButton size="toque" tone="secondary" aria-label={`Aumentar ${nome} em 1 ${unidade}`}
                      disabled={!!quantidade && !qtd} onClick={() => mudarQuantidade(quantidadeTexto(qtd + 1))}><Plus /></IconButton>
                  </div>
                  <p id={descricao} className="text-[13px] leading-5 text-neutro-700">
                    {aviso && <span className="mr-1 font-medium text-atencao-text">{aviso}</span>}
                    {opcao && `${opcao.estoque_atual.toLocaleString("pt-BR")} ${unidade} em estoque`}
                  </p>
                </div>;
              })}
              {disponiveis.length > 0 && <Select aria-label="Adicionar finalização" value=""
                className="min-h-12 truncate border-dashed font-medium max-sm:text-base"
                onChange={e => alterar([...linhas, { insumo_id: e.target.value, quantidade: "" }])}>
                <option value="" disabled>Adicionar finalização…</option>
                {disponiveis.map(o => <option key={o.id} value={o.id}>{o.nome} · {o.estoque_atual.toLocaleString("pt-BR")} {o.unidade_base}</option>)}
              </Select>}
            </>}
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border px-3.5 text-sm font-medium has-checked:border-rosa has-checked:bg-rosa/5">
              <input type="checkbox" className="size-5 accent-rosa" checked={sem} onChange={e => alterar(linhas, e.target.checked)} />
              Sem finalização
            </label>
            {sem && consumos.length > 0 && <p className="text-sm text-atencao-text">
              Esta correção devolve todas as quantidades registradas ao estoque.
            </p>}
          </fieldset>
        </Modal>
      )}
    </section>
  );
}
