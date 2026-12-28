import { ChefHat, X } from "lucide-react";
import { useState, useTransition } from "react";
import { HistoricoConsumos, ListaConfirmada } from "@/components/consumos-confirmados";
import type { EncomendaDetalhe } from "@/components/encomenda-detalhe-modal";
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
    return { insumo_id, quantidade: mudou ? "" : quantidade.toLocaleString("pt-BR", { useGrouping: false }) };
  });
  const { linhas, sem } = edicao ?? { linhas: inicial, sem: false };
  const aberto = !informada && pedido.status !== "entregue";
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

  function confirmar() {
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
          {legado ? "Pedido antigo" : informada ? "Confirmadas" : "Não informadas"}
        </Badge>
      </div>
      {legado ? (
        <p className="text-[13px] leading-5 text-neutro-700">
          O custo original pode incluir a finalização. A baixa separada está bloqueada neste pedido.
        </p>
      ) : editavel && (aberto || edicao) ? (
        <fieldset disabled={pendente} className="min-w-0 space-y-3">
          <legend className="sr-only">Finalizações usadas</legend>
          <p className="text-[13px] leading-5 text-neutro-700">
            {informada ? "Corrija só erros de registro. Reduzir ou remover um item devolve a diferença ao estoque."
              : <>{sugestao.length > 0 && "Sugestão da receita. "}Confirme só o que usou no pedido. Não inclua insumos já baixados na produção.</>}
          </p>
          {!sem && <>
            {itens.map(({ insumo_id, opcao, nome, unidade, aviso }, i) => {
              const descricao = "finalizacao-" + pedido.id + "-" + i;
              return <div key={insumo_id} className="grid grid-cols-[minmax(0,1fr)_7rem_2.75rem] items-center gap-x-1.5 gap-y-1 max-[480px]:grid-cols-[minmax(0,1fr)_2.75rem]">
                <Select aria-label={"Finalização " + (i + 1)} aria-describedby={descricao}
                  className="truncate pl-2.5 max-[480px]:col-span-2 max-sm:text-base" value={insumo_id}
                  onChange={e => {
                    const id = e.target.value;
                    const manter = opcoes.find(o => o.id === id)?.unidade_base === unidade;
                    alterar(linhas.map((l, j) => i === j ? { insumo_id: id, quantidade: manter ? l.quantidade : "" } : l));
                  }}>
                  {!opcao && <option value={insumo_id} disabled>{nome}</option>}
                  {opcoes.filter(o => o.id === insumo_id || disponiveis.includes(o)).map(o =>
                    <option key={o.id} value={o.id}>{o.nome} · {o.unidade_base}</option>)}
                </Select>
                <label className="flex items-center gap-1.5 text-sm">
                  <span className="min-[480px]:sr-only">Quantidade</span>
                  <Input inputMode="decimal" value={linhas[i].quantidade} aria-label={`Quantidade de ${nome} em ${unidade}`}
                    className="px-1 text-center max-sm:text-base" aria-describedby={descricao} aria-invalid={!!aviso}
                    onChange={e => alterar(linhas.map((l, j) => i === j ? { ...l, quantidade: e.target.value } : l))} />
                  {unidade}
                </label>
                <IconButton size="toque" aria-label={"Remover " + nome} tone="destructive"
                  onClick={() => alterar(linhas.filter((_, j) => i !== j))}><X /></IconButton>
                <p id={descricao} className="col-span-full text-xs leading-5 text-neutro-500">
                  {aviso && <span className="mr-1 font-medium text-atencao-text">{aviso}</span>}
                  {opcao && `${opcao.estoque_atual.toLocaleString("pt-BR")} ${unidade} em estoque`}
                </p>
              </div>;
            })}
            {disponiveis.length > 0 && <Select aria-label="Adicionar finalização" value="" className="font-medium max-sm:text-base"
              onChange={e => alterar([...linhas, { insumo_id: e.target.value, quantidade: "" }])}>
              <option value="" disabled>Adicionar finalização…</option>
              {disponiveis.map(o => <option key={o.id} value={o.id}>{o.nome} · {o.estoque_atual.toLocaleString("pt-BR")} {o.unidade_base}</option>)}
            </Select>}
          </>}
          <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="size-5 accent-rosa" checked={sem} onChange={e => alterar(linhas, e.target.checked)} />
            Sem finalização
          </label>
          {sem && consumos.length > 0 && <p className="text-sm text-atencao-text">
            Confirme somente se nenhum insumo foi usado. A correção devolve as quantidades registradas ao estoque.
          </p>}
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {edicao && <Button type="button" variant="ghost" onClick={() => { editar(null); setErro(""); }}>
              {aberto && sugestao.length ? "Restaurar sugestão" : "Cancelar"}
            </Button>}
            <Button type="button" className="max-sm:w-full" disabled={!podeConfirmar} loading={pendente} onClick={confirmar}>
              {sem ? "Confirmar sem finalização" : "Confirmar finalizações"}
            </Button>
          </div>
        </fieldset>
      ) : (
        <>
          {informada && <ListaConfirmada consumos={consumos} finalizacao />}
          {consumos.length > 0 && <p className="text-xs leading-5 text-neutro-500">
            O uso registrado impede a exclusão. O cancelamento mantém a baixa das finalizações.
          </p>}
          {editavel && <Button type="button" size="sm" variant="secondary" onClick={() => alterar(inicial)}>
            {informada ? "Corrigir finalizações" : "Informar finalizações"}
          </Button>}
        </>
      )}
      <HistoricoConsumos historico={historico} finalizacao />
    </section>
  );
}
