"use client";

import type { CustosPedido, EmbalagemDisponivel } from "@/lib/embalagens";
import type { FinalizacaoDisponivel } from "@/lib/finalizacoes";

import { useState, useTransition } from "react";
import { CreditCard, Wallet, Phone, MapPin, Pencil, X, AlertCircle } from "lucide-react";
import { CondicoesPedido } from "./condicoes-pedido";
import { pedidoLegado } from "@/lib/margem-pedido";
import { CustosDoPedido } from "@/components/embalagens-pedido";
import { WhatsAppPedido } from "@/components/whatsapp-pedido";
import { definirRecebimentoPedido } from "@/lib/actions/caixa";
import { FORMAS_PAGAMENTO, totalComDesconto, type FormaPagamento } from "@/lib/pagamento";
import { ConfirmarRecebimento } from "./confirmar-recebimento";
import { Confirmacao } from "@/components/confirmacao";
import { Modal } from "@/components/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatarMoeda, instrucaoChat, instrucaoOriginal, observacoesAtendimento } from "@/lib/formatacao";
import { formatarTelefone } from "@/lib/telefone";
import { IconButton } from "@/components/ui/icon-button";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { atualizarPedido, excluirPedido, marcarLinkCartao } from "@/lib/actions/pedidos";
import {
  STATUS_ORDEM,
  STATUS_LABEL,
  STATUS_TONE,
  STATUS_SELECT_CLASSES,
} from "@/lib/pedido-status";
import { ORIGEM_LABEL, ORIGEM_TONE } from "@/lib/pedido-origem";
import type { PedidoOrigem, PedidoStatus, ProdutoCanal, TipoProduto } from "@/lib/types/database";

type Item = {
  id: string;
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  produtos: { nome: string; tipo_produto: TipoProduto; canal?: ProdutoCanal; codigo_natal?: string | null } | null;
  pedido_item_composicao: {
    cookie_produto_id: string;
    quantidade: number;
    produtos: { nome: string } | null;
  }[];
};

export type Pedido = CustosPedido & {
  id: string;
  status: PedidoStatus;
  origem: PedidoOrigem;
  valor_total: number;
  valor_liquido_recebido: number | null;
  pagamento_recebido: boolean | null;
  forma_pagamento: FormaPagamento | null;
  desconto: number;
  link_cartao_enviado_em: string | null;
  observacoes: string | null;
  data_pedido: string;
  updated_at: string;
  clientes: { id: string; nome: string; telefone: string; endereco: string | null } | null;
  pedido_itens: Item[];
};

type Produto = { id: string; nome: string; preco: number; tipo_produto: TipoProduto };

// itens em edição usam uma "key" local estável em vez do id do banco, porque
// itens novos (ainda não salvos) não têm id — a key também serve pra evitar
// colisão de React key quando duas boxes iguais existem no mesmo pedido.
type ItemEdicao = Omit<Item, "id"> & { id?: string; key: string };

export function PedidoDetalheModal({
  pedido,
  produtos,
  embalagens,
  finalizacoes,
  onClose,
  onStatusChange,
  onDeleted,
  onUpdated,
  emAtendimento = false,
  atualizando = false,
}: {
  pedido: Pedido | null;
  embalagens: EmbalagemDisponivel[];
  finalizacoes: FinalizacaoDisponivel[];
  produtos: Produto[];
  onClose: () => void;
  onStatusChange: (id: string, status: PedidoStatus) => void;
  onDeleted?: (id: string) => void;
  emAtendimento?: boolean;
  atualizando?: boolean;
  onUpdated: (pedido: Pedido) => void;
}) {
  const [modoEdicao, setModoEdicao] = useState(false);
  const [itensEdicao, setItensEdicao] = useState<ItemEdicao[]>([]);
  const [entrega, escolherEntrega] = useState("");
  const [pagamento, escolherPagamento] = useState("");
  const [observacoesEdicao, setObservacoesEdicao] = useState("");
  const [produtoParaAdicionar, setProdutoParaAdicionar] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  const legado = pedido && pedidoLegado(pedido.pedido_custos_receita);
  const instrucao = pedido && instrucaoOriginal(pedido);
  const observacoes = instrucao ? pedido?.observacoes?.replace(/^WhatsApp · .+$/m, "").trim() : pedido?.observacoes;
  const combinar = pedido && (pedido.origem === "site" || pedido.origem === "whatsapp")
    && pedido.pagamento_recebido === false && pedido.status !== "cancelado" &&
    (!instrucao || /^(Retirada na loja|Retirada pelo cliente|Uber solicitado e pago pelo cliente|Entrega a combinar com a equipe) · (Pix|Enviar link do cartão|Na retirada)$/.test(instrucao));

  function iniciarEdicao() {
    if (!pedido) return;
    setItensEdicao(
      pedido.pedido_itens.map((i) => ({ ...i, key: i.id }))
    );
    const [tipo, forma] = instrucao?.split(" · ") ?? [];
    escolherEntrega(tipo === "Retirada na loja" ? "Retirada pelo cliente" : tipo ?? "");
    escolherPagamento(forma ?? "");
    setObservacoesEdicao(observacoes ?? "");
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
    if (
      itensEdicao.some(
        (i) => i.produto_id === produto.id && !i.pedido_item_composicao.length
      )
    ) {
      setProdutoParaAdicionar("");
      return;
    }
    setItensEdicao((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        produto_id: produto.id,
        quantidade: 1,
        preco_unitario: produto.preco,
        produtos: { nome: produto.nome, tipo_produto: produto.tipo_produto },
        pedido_item_composicao: [],
      },
    ]);
    setProdutoParaAdicionar("");
  }

  const subtotalEdicao = itensEdicao.reduce((soma, i) => soma + i.quantidade * i.preco_unitario, 0);

  function salvarEdicao() {
    if (!pedido) return;
    setErro(null);

    if (combinar && (entrega || pagamento || instrucao) && (!entrega || !pagamento)) {
      setErro("Escolha como o cliente vai receber e pagar o pedido.");
      return;
    }
    const texto = combinar ? observacoesAtendimento(entrega,pagamento,observacoesEdicao)
      : [instrucao && "WhatsApp · " + instrucao,observacoesEdicao.trim()].filter(Boolean).join("\n");
    if (itensEdicao.length === 0) {
      setErro("O pedido precisa de ao menos um item.");
      return;
    }
    if (itensEdicao.some((i) => !i.quantidade || i.quantidade <= 0)) {
      setErro("Quantidade inválida em algum item.");
      return;
    }

    const novoValorTotal = totalComDesconto(subtotalEdicao, pedido.desconto);
    if (pedido.pagamento_recebido && Math.round(novoValorTotal * 100) !== Math.round(pedido.valor_total * 100)) {
      setErro(pedido.status === "entregue"
        ? "Reabra o pedido e desfaça o recebimento antes de alterar o valor."
        : "Desfaça o recebimento antes de alterar o valor do pedido.");
      return;
    }

    startTransition(async () => {
      try {
        const salvo = await atualizarPedido({
          pedidoId: pedido.id,
          versao: pedido.updated_at,
          itens: itensEdicao.map((i) => ({
            id: i.id,
            produto_id: i.produto_id,
            quantidade: i.quantidade,
            preco_unitario: i.preco_unitario,
          })),
          observacoes: texto || undefined,
        });

        onUpdated({
          ...pedido, ...salvo,
          pedido_itens: itensEdicao.map((i) => ({
            id: i.id ?? i.key,
            produto_id: i.produto_id,
            quantidade: i.quantidade,
            preco_unitario: i.preco_unitario,
            produtos: i.produtos,
            pedido_item_composicao: i.pedido_item_composicao,
          })),
          observacoes: texto || null,
          valor_total: novoValorTotal,
        });
        toast(pedido.status === "cancelado"
          ? "Itens atualizados. O estoque só muda ao reabrir o pedido."
          : "Pedido atualizado, estoque ajustado");
        setModoEdicao(false);
      } catch {
        setErro("Não foi possível salvar. Reabra a ficha para conferir se o pedido ou o estoque mudou.");
      }
    });
  }

  return (
    <Modal
      open={!!pedido}
      maxWidth="max-w-xl"
      onClose={() => {
        setModoEdicao(false);
        onClose();
      }}
      title={pedido?.origem === "site" || pedido?.origem === "whatsapp"
        ? `${pedido.clientes?.nome ?? "Pedido"} · #${pedido.id.slice(0, 8)}`
        : pedido?.clientes?.nome ?? "Pedido"}
      description={
        pedido
          ? new Date(pedido.data_pedido).toLocaleDateString("pt-BR", {
              timeZone: "America/Fortaleza",
              day: "2-digit",
              month: "long",
              year: "numeric",
              hour: "2-digit", minute: "2-digit",
            })
          : undefined
      }
    >
      {pedido && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <select
                aria-label="Etapa do pedido"
                disabled={atualizando || isPending || modoEdicao}
                value={pedido.status}
                onChange={(e) =>
                  onStatusChange(pedido.id, e.target.value as PedidoStatus)
                }
                className={`min-h-11 max-w-full cursor-pointer rounded-xl border-0 px-3 py-1 text-sm font-semibold transition-colors duration-150 ${STATUS_SELECT_CLASSES[STATUS_TONE[pedido.status]]}`}
              >
                {STATUS_ORDEM.map((value) => (
                  <option key={value} value={value}>
                    {STATUS_LABEL[value]}
                  </option>
                ))}
              </select>
              <Badge tone={ORIGEM_TONE[pedido.origem]} className="uppercase tracking-wide">
                {ORIGEM_LABEL[pedido.origem]}
              </Badge>
            </div>

            {!modoEdicao && (
              <div className="flex items-center gap-1">
                <IconButton aria-label="Editar pedido" title="Editar" onClick={iniciarEdicao}>
                  <Pencil className="h-4 w-4" strokeWidth={1.75} />
                </IconButton>
                {onDeleted && !pedido.pedido_finalizacoes.length && <ConfirmDeleteButton
                  label={pedido.pagamento_recebido && pedido.status === "entregue" ? "o pedido e estornar o recebimento do caixa" : undefined}
                  itemName={`o pedido de ${pedido.clientes?.nome ?? "cliente"}`}
                  onConfirm={async () => {
                    await excluirPedido(pedido.id);
                    onDeleted(pedido.id);
                  }}
                />}
              </div>
            )}
          </div>

          {!modoEdicao && pedido.status !== "cancelado" && <Recebimento key={pedido.updated_at} pedido={pedido} atualizar={onUpdated} bloqueado={atualizando} />}

          {modoEdicao && combinar && <div className="rounded-xl border border-border p-4">
            <CondicoesPedido entrega={entrega} pagamento={pagamento} escolherEntrega={escolherEntrega} escolherPagamento={escolherPagamento} />
            {pedido.link_cartao_enviado_em && <p className="mt-2 text-xs leading-relaxed text-atencao-text">
              Se o valor mudar, gere outro link e confira o anterior no banco.
            </p>}
          </div>}
          {(!modoEdicao || !combinar) && (pedido.clientes?.telefone || pedido.clientes?.endereco) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-berinjela-50 p-4 text-sm text-neutro-700">
              <div className="min-w-0 flex-1 basis-36 space-y-2">
                {pedido.clientes.telefone && (
                  <a href={`tel:${pedido.clientes.telefone}`} className="flex items-center gap-2 font-medium hover:underline">
                    <Phone className="size-4 shrink-0" />{formatarTelefone(pedido.clientes.telefone)}
                  </a>
                )}
                {(instrucaoChat(pedido) || pedido.clientes.endereco) && (
                  <p className="flex items-start gap-2 wrap-anywhere">
                    <MapPin className="mt-0.5 size-4 shrink-0" />{instrucaoChat(pedido) || pedido.clientes.endereco}
                  </p>
                )}
              </div>
              {!emAtendimento && <WhatsAppPedido pedido={pedido} />}
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutro-500">
              Itens
            </p>

            {!modoEdicao ? (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {pedido.pedido_itens.map((item) => (
                  <li key={item.id} className="px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 font-medium wrap-anywhere">
                        {item.quantidade}x {item.produtos?.nome ?? "—"}
                      </span>
                      <span className="shrink-0 text-neutro-700">
                        {formatarMoeda(item.quantidade * item.preco_unitario)}
                      </span>
                    </div>
                    {item.pedido_item_composicao.length > 0 && (
                      <p className="mt-0.5 text-xs text-neutro-500">
                        {item.pedido_item_composicao
                          .map((c) => `${c.quantidade}x ${c.produtos?.nome ?? "—"}`)
                          .join(", ")}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-2">
                {itensEdicao.length > 0 && (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {itensEdicao.map((item) => {
                      const ehBox = item.pedido_item_composicao.length > 0;
                      return (
                        <li key={item.key} className="px-4 py-3 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="min-w-0 flex-1 truncate text-berinjela">
                              {item.produtos?.nome ?? "—"}
                            </span>
                            {ehBox ? (
                              <span className="text-neutro-500">{item.quantidade}x</span>
                            ) : (
                              <input
                                type="number"
                                aria-label={`Quantidade de ${item.produtos?.nome ?? "produto"}`}
                                min={1}
                                max={legado ? pedido.pedido_itens.find(i => i.id === item.id)?.quantidade : undefined}
                                value={item.quantidade}
                                onChange={(e) =>
                                  !e.target.validity.rangeOverflow && alterarQuantidade(item.key, Number(e.target.value))
                                }
                                className="min-h-11 w-20 rounded-xl border border-border-strong px-2 py-1 text-sm outline-none focus:border-rosa"
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => removerItem(item.key)}
                              aria-label={`Remover ${item.produtos?.nome}`}
                              className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutro-400 transition-colors duration-150 hover:bg-erro-bg hover:text-erro"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                          {ehBox && (
                            <p className="mt-0.5 text-xs text-neutro-500">
                              {item.pedido_item_composicao
                                .map((c) => `${c.quantidade}x ${c.produtos?.nome ?? "—"}`)
                                .join(", ")}{" "}
                              · composição não editável, só remover ou trocar de item
                            </p>
                          )}
                        </li>
                      );
                    })}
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
                      .filter((p) => p.tipo_produto === "cookie")
                      .filter(
                        (p) =>
                          !itensEdicao.some(
                            (i) =>
                              i.produto_id === p.id && !i.pedido_item_composicao.length
                          )
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome} · {formatarMoeda(p.preco)}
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

          {!modoEdicao && <CustosDoPedido key={pedido.id} pedido={pedido} opcoes={embalagens} finalizacoes={finalizacoes}
            aoSalvar={emAtendimento ? () => onUpdated(pedido) : undefined} />}

          {!modoEdicao ? (
            observacoes && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutro-500">
                  Observações
                </p>
                <p className="text-sm whitespace-pre-wrap wrap-anywhere text-neutro-700">{observacoes}</p>
              </div>
            )
          ) : (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-neutro-500">
                Observações
              </p>
              <Textarea
                aria-label="Observações do pedido"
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

          <div className="space-y-2 border-t border-border pt-4 text-sm">
            {pedido.desconto > 0 && <>
              <div className="flex justify-between gap-2 text-neutro-700">
                <span>Subtotal</span><span>{formatarMoeda(modoEdicao ? subtotalEdicao : pedido.valor_total + pedido.desconto)}</span>
              </div>
              <div className="flex justify-between gap-2 text-neutro-700">
                <span>Desconto</span><span>− {formatarMoeda(pedido.desconto)}</span>
              </div>
            </>}
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">
                {!modoEdicao && pedido.origem === "ifood" && pedido.valor_liquido_recebido != null ? "Valor do pedido" : "Total"}
              </span>
              <span className="text-base font-semibold">
                {formatarMoeda(modoEdicao ? totalComDesconto(subtotalEdicao, pedido.desconto) : pedido.valor_total)}
              </span>
            </div>
          </div>

          {!modoEdicao && pedido.origem === "ifood" && pedido.valor_liquido_recebido != null && (
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-erro-text">
                Valor líquido do iFood
              </span>
              <span className="text-base font-semibold text-erro-text">
                {formatarMoeda(pedido.valor_liquido_recebido)}
              </span>
            </div>
          )}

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
        </div>
      )}
    </Modal>
  );
}

function Recebimento({ pedido, atualizar, bloqueado }: { pedido: Pedido; atualizar: (pedido: Pedido) => void; bloqueado: boolean }) {
  const [confirmarLink, pedirLink] = useState(false);
  const enviado = pedido.link_cartao_enviado_em;
  const cartao = pedido.pagamento_recebido === false && instrucaoOriginal(pedido)?.endsWith(" · Enviar link do cartão");
  const [confirmando, confirmar] = useState(false);
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const toast = useToast();
  const valor = Number(pedido.valor_liquido_recebido ?? pedido.valor_total);
  if (valor <= 0) return null;
  const pago = pedido.pagamento_recebido;
  const entregue = pedido.status === "entregue";
  const forma = pedido.forma_pagamento && FORMAS_PAGAMENTO[pedido.forma_pagamento];
  const detalhe = pago
    ? entregue ? "Valor incluído no caixa. Para desfazer, reabra o pedido." : "Entra no caixa ao entregar o pedido."
    : pago === null ? "Pedido anterior à abertura do caixa."
    : entregue ? "Aguardando confirmação para entrar no caixa." : "Confirme o recebimento antes da entrega ou ao entregar.";

  function desfazer() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await definirRecebimentoPedido({ id: pedido.id, recebido: false, valor, versao: pedido.updated_at });
        if (resposta.erro) return setErro(resposta.erro);
        if (resposta.pedido) atualizar({ ...pedido, ...resposta.pedido });
        toast("Recebimento desfeito");
      } catch {
        setErro("Não foi possível confirmar a alteração. Atualize o pedido antes de tentar novamente.");
      }
    });
  }

  function salvarLink() {
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await marcarLinkCartao(pedido.id, enviado, pedido.valor_total);
        if (resposta.erro || !resposta.pedido)
          return setErro(resposta.erro || "Confira se o link foi registrado.");
        atualizar({ ...pedido, ...resposta.pedido });
        toast(enviado ? "Link voltou às pendências de envio." : "Envio registrado. Aguardando pagamento.");
      } catch { setErro("Não foi possível registrar o envio. Atualize a ficha."); }
    });
  }

  return (
    <div className="rounded-2xl border border-border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className={`flex items-center gap-2 text-sm font-semibold ${pago ? "text-salvia-text" : ""}`}>
            <Wallet className="size-4 shrink-0" />{pago ? "Pago" : "Pagamento"}{forma && ` · ${forma}`} · {formatarMoeda(valor)}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-neutro-500">
            {pedido.desconto > 0 && `Desconto de ${formatarMoeda(pedido.desconto)} aplicado. `}{detalhe}
          </p>
        </div>
        {(!pago || !entregue || !forma) && <Button variant={pago ? "ghost" : "secondary"} size="sm" disabled={bloqueado} loading={pendente}
          className="max-sm:w-full" aria-haspopup="dialog" onClick={() => confirmar(true)}>
          {!pago ? "Confirmar recebimento" : entregue ? "Informar forma de pagamento" : "Desfazer recebimento"}
        </Button>}
      </div>
      {erro && <p role="alert" className="mt-2 text-sm text-erro-text">{erro}</p>}
      {cartao && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <span className="flex items-center gap-2 text-sm font-medium"><CreditCard className="size-4" />
          {enviado ? "Link enviado" : "Link do cartão pendente"}
        </span>
        <Button variant="ghost" size="sm" disabled={bloqueado || pendente} onClick={() => pedirLink(true)}>
          {enviado ? "Desfazer marcação" : "Marcar link enviado"}
        </Button>
      </div>}
      {confirmarLink && <Confirmacao fechar={() => pedirLink(false)} acao={{
        titulo: enviado ? "Voltar a pedir o envio do link?" : "Já enviou o link ao cliente?",
        texto: enviado ? "A central voltará a mostrar o link como pendente." :
          "Marque somente se já enviou o link. O CRM mantém o pagamento em aberto e não envia nenhuma mensagem.",
        botao: enviado ? "Desfazer marcação" : "Já enviei", confirmar: salvarLink,
      }} />}
      {confirmando && (pago && !entregue
        ? <Confirmacao fechar={() => confirmar(false)} acao={{
            titulo: "Desfazer recebimento de " + formatarMoeda(valor) + "?",
            texto: "O pedido voltará a aguardar pagamento e a forma registrada será removida."
              + (pedido.desconto > 0 ? ` O desconto de ${formatarMoeda(pedido.desconto)} será retirado.` : ""),
            botao: "Desfazer recebimento", destrutiva: true, confirmar: desfazer,
          }} />
        : <ConfirmarRecebimento pedido={pedido} atualizar={atualizar} fechar={() => confirmar(false)} />)}
    </div>
  );
}
