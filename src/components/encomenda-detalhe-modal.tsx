"use client";

import type { CustosPedido, EmbalagemDisponivel } from "@/lib/embalagens";
import type { FinalizacaoDisponivel } from "@/lib/finalizacoes";

import { useState, useTransition } from "react";
import {
  Phone,
  MapPin,
  Calendar,
  PackageCheck,
  ArrowRight,
  Pencil,
  X,
  AlertCircle,
} from "lucide-react";
import { CustosDoPedido } from "@/components/embalagens-pedido";
import { AcertoModal } from "@/components/acerto-modal";
import { Confirmacao } from "@/components/confirmacao";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Modal } from "@/components/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { atualizarPedido, atualizarStatusPedido, excluirPedido } from "@/lib/actions/pedidos";
import { formatarTelefone } from "@/lib/telefone";
import { formatarMoeda as reais } from "@/lib/formatacao";
import { calcularMargemPedido } from "@/lib/margem-pedido";
import { diaDoFormulario } from "@/lib/competencia";
import { STATUS_LABEL, STATUS_ORDEM, STATUS_TONE } from "@/lib/pedido-status";
import type {
  PedidoStatus,
  EncomendaDestinoSobra,
  TipoProduto,
} from "@/lib/types/database";

type Item = {
  id: string;
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  pedido_item_composicao: { cookie_produto_id: string; quantidade: number }[];
  produtos: { nome: string } | null;
};

type AcertoItem = {
  produto_id: string;
  qtd_entregue: number;
  qtd_sobra: number;
  destino_sobra: EncomendaDestinoSobra;
  preco_unitario: number;
  produtos: { nome: string } | null;
};

type Acerto = {
  valor_recebido: number;
  data: string;
  observacoes: string | null;
  encomenda_acerto_itens: AcertoItem[];
};

export type EncomendaDetalhe = CustosPedido & {
  id: string;
  status: PedidoStatus;
  valor_total: number;
  observacoes: string | null;
  data_pedido: string;
  data_entrega_prevista: string | null;
  clientes: { nome: string; telefone: string; endereco: string | null } | null;
  pedido_itens: Item[];
  acerto: Acerto | null;
};

type Produto = { id: string; nome: string; preco: number; tipo_produto: TipoProduto };

// key local estável em vez do id do banco — itens novos (ainda não salvos)
// não têm id, mesmo padrão de PedidoDetalheModal
type ItemEdicao = Omit<Item, "id"> & { id?: string; key: string };

function formatarDataLonga(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric", timeZone: "America/Fortaleza",
  });
}

export function EncomendaDetalheModal({
  encomenda,
  produtos,
  embalagens,
  finalizacoes,
  onClose,
}: {
  encomenda: EncomendaDetalhe;
  embalagens: EmbalagemDisponivel[];
  finalizacoes: FinalizacaoDisponivel[];
  produtos: Produto[];
  onClose: () => void;
}) {
  const [modoEdicao, setModoEdicao] = useState(false);
  const [cancelando, cancelar] = useState(false);
  const [itensEdicao, setItensEdicao] = useState<ItemEdicao[]>([]);
  const [observacoesEdicao, setObservacoesEdicao] = useState("");
  const [dataEntregaEdicao, setDataEntregaEdicao] = useState("");
  const [produtoParaAdicionar, setProdutoParaAdicionar] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();
  const usouFinalizacao = encomenda.pedido_finalizacoes.length > 0;
  const { legado, finalizacaoInformada } = calcularMargemPedido(encomenda, encomenda.acerto);

  const totalEntregue = encomenda.pedido_itens.reduce(
    (s, i) => s + i.quantidade,
    0
  );

  function mover(status: PedidoStatus) {
    setErro(null);
    startTransition(async () => {
      try {
        await atualizarStatusPedido(encomenda.id, status);
        toast("Encomenda atualizada");
      } catch {
        setErro(encomenda.status === "cancelado" ? "Confira o estoque antes de reabrir a encomenda." : "Não foi possível atualizar a etapa.");
      }
    });
  }

  function iniciarEdicao() {
    setItensEdicao(encomenda.pedido_itens.map((i) => ({ ...i, key: i.id })));
    setObservacoesEdicao(encomenda.observacoes ?? "");
    setDataEntregaEdicao(
      encomenda.data_entrega_prevista ? diaDoFormulario(encomenda.data_entrega_prevista) : ""
    );
    setErro(null);
    setModoEdicao(true);
  }

  function cancelarEdicao() {
    setModoEdicao(false);
    setErro(null);
  }

  function alterarQuantidade(key: string, quantidade: number) {
    setItensEdicao((prev) =>
      prev.map((i) => (i.key === key ? { ...i, quantidade } : i))
    );
  }

  function removerItem(key: string) {
    setItensEdicao((prev) => prev.filter((i) => i.key !== key));
  }

  function adicionarItem() {
    if (!produtoParaAdicionar) return;
    const produto = produtos.find((p) => p.id === produtoParaAdicionar);
    if (!produto) return;
    if (itensEdicao.some((i) => i.produto_id === produto.id)) {
      setProdutoParaAdicionar("");
      return;
    }
    setItensEdicao((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        pedido_item_composicao: [],
        produto_id: produto.id,
        quantidade: 1,
        preco_unitario: produto.preco,
        produtos: { nome: produto.nome },
      },
    ]);
    setProdutoParaAdicionar("");
  }

  function salvarEdicao() {
    setErro(null);

    if (itensEdicao.length === 0) {
      setErro("A encomenda precisa de ao menos um item.");
      return;
    }
    if (itensEdicao.some((i) => !i.quantidade || !Number.isInteger(i.quantidade) || i.quantidade <= 0)) {
      setErro("Quantidade inválida em algum item.");
      return;
    }

    startTransition(async () => {
      try {
        const novaDataEntrega = dataEntregaEdicao
          ? new Date(`${dataEntregaEdicao}T00:00:00-03:00`).toISOString()
          : null;

        await atualizarPedido({
          pedidoId: encomenda.id,
          itens: itensEdicao.map((i) => ({
            id: i.id,
            produto_id: i.produto_id,
            quantidade: i.quantidade,
            preco_unitario: i.preco_unitario,
          })),
          observacoes: observacoesEdicao.trim() || undefined,
          dataEntregaPrevista: novaDataEntrega,
        });

        toast("Encomenda atualizada, estoque ajustado");
        setModoEdicao(false);
      } catch {
        setErro("Não foi possível salvar. Tente novamente.");
      }
    });
  }

  return (
    <Modal
      open
      maxWidth="max-w-xl"
      onClose={() => { if (!isPending) onClose(); }}
      title={encomenda.clientes?.nome ?? "Encomenda"}
      description={`Pedido de ${formatarDataLonga(encomenda.data_pedido)}`}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          {encomenda.acerto || modoEdicao ? (
            <Badge tone={STATUS_TONE[encomenda.status]}>{STATUS_LABEL[encomenda.status]}</Badge>
          ) : (
            <div className="min-w-0 flex-1 basis-44">
              <Select aria-label="Etapa da encomenda" disabled={isPending} value={encomenda.status}
                onChange={e => mover(e.target.value as PedidoStatus)}>
                {STATUS_ORDEM.filter(s => s !== "cancelado" || s === encomenda.status).map(s =>
                  <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                )}
              </Select>
            </div>
          )}
          {!modoEdicao && !encomenda.acerto && (
            <>
              <IconButton aria-label="Editar encomenda" size="toque" title="Editar" disabled={isPending} onClick={iniciarEdicao}>
                <Pencil className="size-4" />
              </IconButton>
              {!usouFinalizacao ? <ConfirmDeleteButton itemName={`a encomenda de ${encomenda.clientes?.nome ?? "cliente"}`} size="toque"
                onConfirm={async () => { await excluirPedido(encomenda.id); onClose(); }} />
                : encomenda.status !== "cancelado" && <Button variant="destructive" size="sm" disabled={isPending}
                  onClick={() => cancelar(true)}>Cancelar encomenda</Button>}
              {cancelando && <Confirmacao fechar={() => cancelar(false)} acao={{
                titulo: "Cancelar a encomenda?",
                texto: "Os cookies e as embalagens voltam ao estoque. As finalizações já usadas continuam baixadas.",
                botao: "Cancelar encomenda", destrutiva: true, confirmar: () => mover("cancelado"),
              }} />}
            </>
          )}
          {!modoEdicao && !encomenda.acerto && encomenda.status === "entregue" && (
            <AcertoModal pedidoId={encomenda.id} clienteNome={encomenda.clientes?.nome ?? "cliente"} itens={encomenda.pedido_itens}
              finalizacao={usouFinalizacao ? "usada" : !legado && !finalizacaoInformada ? "pendente" : null}
              trigger={<Button disabled={isPending} size="sm">Registrar acerto</Button>} />
          )}
        </div>

        <div className="space-y-2.5 rounded-2xl bg-berinjela-50 p-4 text-sm text-neutro-700 empty:hidden">
          {!modoEdicao && encomenda.data_entrega_prevista && (
            <p className="flex items-start gap-2">
              <Calendar className="mt-0.5 size-4 shrink-0" />
              Entrega combinada para {formatarDataLonga(diaDoFormulario(encomenda.data_entrega_prevista) + "T12:00:00Z")}
            </p>
          )}
          {encomenda.clientes?.telefone && (
            <a href={`tel:${encomenda.clientes.telefone}`} className="flex items-center gap-2 font-medium hover:underline">
              <Phone className="size-4 shrink-0" />{formatarTelefone(encomenda.clientes.telefone)}
            </a>
          )}
          {encomenda.clientes?.endereco && (
            <p className="flex items-start gap-2 wrap-anywhere">
              <MapPin className="mt-0.5 size-4 shrink-0" />{encomenda.clientes.endereco}
            </p>
          )}
        </div>

        {modoEdicao && (
          <div>
            <Label htmlFor="encomenda-data-entrega">Data de entrega combinada</Label>
            <Input
              id="encomenda-data-entrega"
              type="date"
              value={dataEntregaEdicao}
              onChange={(e) => setDataEntregaEdicao(e.target.value)}
            />
          </div>
        )}

        <div>
          <p className="mb-2 text-sm font-semibold text-berinjela">
            {modoEdicao ? "Itens" : `Itens da encomenda (${totalEntregue})`}
          </p>

          {!modoEdicao ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {encomenda.pedido_itens.map((item, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <span className="min-w-0 font-medium wrap-anywhere">
                    {item.quantidade}× {item.produtos?.nome ?? "—"}
                  </span>
                  <span className="shrink-0 text-neutro-700">
                    {reais(item.quantidade * item.preco_unitario)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-2">
              {itensEdicao.length > 0 && (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {itensEdicao.map((item) => (
                    <li key={item.key} className="px-3 py-2 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate text-berinjela">
                          {item.produtos?.nome ?? "—"}
                        </span>
                        <input
                          type="number"
                          aria-label={`Quantidade de ${item.produtos?.nome ?? "produto"}`}
                          min={1}
                          max={legado ? encomenda.pedido_itens.find(i => i.id === item.id)?.quantidade : undefined}
                          value={item.quantidade}
                          onChange={(e) =>
                            !e.target.validity.rangeOverflow && alterarQuantidade(item.key, Number(e.target.value))
                          }
                          className="min-h-11 w-20 rounded-xl border border-border-strong px-2 py-1 text-sm outline-none focus:border-rosa"
                        />
                        <button
                          type="button"
                          onClick={() => removerItem(item.key)}
                          aria-label={`Remover ${item.produtos?.nome}`}
                          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutro-400 transition-colors duration-150 hover:bg-erro-bg hover:text-erro"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {legado ? <p className="text-sm text-neutro-700">Este pedido usa a ficha anterior. Registre unidades adicionais em um novo pedido.</p>
              : <div className="flex flex-wrap gap-2">
                <Select
                  aria-label="Produto a adicionar"
                  value={produtoParaAdicionar}
                  onChange={(e) => setProdutoParaAdicionar(e.target.value)}
                  className="min-w-0 flex-1 basis-44"
                >
                  <option value="">Adicionar produto...</option>
                  {produtos
                    .filter(
                      (p) => !itensEdicao.some((i) => i.produto_id === p.id)
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome} · {reais(p.preco)}
                      </option>
                    ))}
                </Select>
                <Button type="button" variant="secondary" onClick={adicionarItem}>
                  Adicionar
                </Button>
              </div>}
            </div>
          )}
        </div>

        {!modoEdicao && <CustosDoPedido key={encomenda.id} pedido={encomenda} opcoes={embalagens} finalizacoes={finalizacoes} />}

        {!modoEdicao ? (
          encomenda.observacoes && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutro-500">
                Observações
              </p>
              <p className="text-sm text-neutro-700">{encomenda.observacoes}</p>
            </div>
          )
        ) : (
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutro-500">
              Observações
            </p>
            <Textarea
              aria-label="Observações da encomenda"
              value={observacoesEdicao}
              onChange={(e) => setObservacoesEdicao(e.target.value)}
              rows={2}
            />
          </div>
        )}

        {erro && (
          <div role="alert" className="flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {erro}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-4">
          <span className="text-sm font-medium text-berinjela">
            {encomenda.status === "entregue" ? "Valor entregue" : "Valor da encomenda"}
          </span>
          <span className="text-base font-semibold text-berinjela">
            {reais(
              modoEdicao
                ? itensEdicao.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0)
                : encomenda.valor_total
            )}
          </span>
        </div>

        {modoEdicao && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={cancelarEdicao}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={salvarEdicao} loading={isPending}>
              Salvar alterações
            </Button>
          </div>
        )}

        {!modoEdicao && encomenda.acerto ? (
          <div className="rounded-2xl bg-salvia-bg p-4">
            <div className="mb-2 flex items-center gap-1.5">
              <PackageCheck className="h-4 w-4 shrink-0 text-salvia-text" strokeWidth={1.75} />
              <p className="text-xs font-semibold uppercase tracking-wide text-salvia-text">
                Acerto de {formatarDataLonga(encomenda.acerto.data)}
              </p>
            </div>

            <ul className="mb-3 space-y-1.5">
              {encomenda.acerto.encomenda_acerto_itens.map((item, i) => {
                const vendido = item.qtd_entregue - item.qtd_sobra;
                return (
                  <li key={i} className="text-sm text-berinjela">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{item.produtos?.nome ?? "—"}</span>
                      <span className="text-neutro-700">
                        {vendido} {vendido === 1 ? "vendido" : "vendidos"}
                      </span>
                    </div>
                    {item.qtd_sobra > 0 && (
                      <p className="text-xs text-neutro-500">
                        {item.qtd_sobra} {item.qtd_sobra === 1 ? "unidade" : "unidades"} ·{" "}
                        {item.destino_sobra === "estoque" ? "Devolução ao estoque" : "Perda"}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>

            {encomenda.acerto.observacoes && (
              <p className="mb-3 text-xs text-neutro-700">
                {encomenda.acerto.observacoes}
              </p>
            )}

            <div className="flex items-center justify-between border-t border-salvia/20 pt-2">
              <span className="flex items-center gap-1 text-sm font-medium text-salvia-text">
                <ArrowRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                Recebido
              </span>
              <span className="text-base font-semibold text-salvia-text">
                {reais(encomenda.acerto.valor_recebido)}
              </span>
            </div>
          </div>
        ) : (
          !modoEdicao && (
            <p className="text-xs text-neutro-500">
              {encomenda.status === "cancelado" ? "Esta encomenda foi cancelada." : "O valor recebido entra no Financeiro quando o acerto é registrado."}
            </p>
          )
        )}
      </div>
    </Modal>
  );
}
