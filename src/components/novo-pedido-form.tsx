"use client";

import { useRef, useState, useTransition } from "react";
import { X, AlertCircle, CheckCircle2, Minus, Plus, Search } from "lucide-react";
import { enviarPedidoFormulario, type ItemCarrinho } from "@/lib/actions/pedidos";
import {
  buscarClientePorTelefone,
  buscarClientesPorNome,
} from "@/lib/actions/clientes";
import { SelecionarEmbalagens } from "@/components/selecionar-embalagens";
import { preverEmbalagens, type EmbalagemDisponivel, type LinhaEmbalagem } from "@/lib/embalagens";
import { formatarMoeda, observacoesAtendimento } from "@/lib/formatacao";
import { CondicoesPedido } from "./condicoes-pedido";
import { Label, Input, Textarea } from "@/components/ui/field";
import { InputTelefone } from "@/components/ui/input-telefone";
import { Button } from "@/components/ui/button";
import { calcularPrecoBox, totalEscolhido } from "@/lib/preco-box";
import { telefoneValido, formatarTelefone } from "@/lib/telefone";
import type { TipoProduto, PedidoTipoVenda, PedidoOrigem } from "@/lib/types/database";

type Produto = {
  id: string;
  nome: string;
  preco: number;
  capitulo: string | null;
  tipo_produto: TipoProduto;
  qtd_cookies_box: number | null;
};

type ClienteSugestao = {
  id: string;
  nome: string;
  telefone: string;
  endereco: string | null;
};

type BoxCookies = Record<
  string,
  { id: string; nome: string; preco: number; acrescimo_box: number }[]
>;

type CaixaCarrinho = {
  tempId: string;
  produtoId: string;
  nome: string;
  preco: number;
  composicao: { cookieId: string; nome: string; quantidade: number }[];
};

export function NovoPedidoForm({
  produtos,
  boxCookies,
  embalagens,
  tipoVenda = "varejo",
  clienteInicial,
  chat,
  onSuccess,
}: {
  produtos: Produto[];
  boxCookies: BoxCookies;
  embalagens: EmbalagemDisponivel[];
  /** encomenda mostra o campo de data prevista e muda o texto do botão */
  tipoVenda?: PedidoTipoVenda;
  clienteInicial?: ClienteSugestao;
  chat?: { clienteId: string; abertos: string[] };
  onSuccess?: (id: string) => void;
}) {
  const [telefone, setTelefone] = useState(clienteInicial?.telefone ?? "");
  const [nomeCliente, setNomeCliente] = useState(clienteInicial?.nome ?? "");
  const [enderecoCliente, setEnderecoCliente] = useState(clienteInicial?.endereco ?? "");
  const [clienteEncontrado, setClienteEncontrado] = useState(!!clienteInicial);
  const [observacoes, setObservacoes] = useState("");
  const [buscaProduto, setBuscaProduto] = useState("");
  const [dataEntregaPrevista, setDataEntregaPrevista] = useState("");
  const [origem, setOrigem] = useState<PedidoOrigem>(chat ? "whatsapp" : "manual");
  const [entrega, escolherEntrega] = useState("");
  const [pagamento, escolherPagamento] = useState("");
  const [valorLiquidoRecebido, setValorLiquidoRecebido] = useState("");
  const [carrinho, setCarrinho] = useState<Record<string, number>>({});
  const [usadas, setUsadas] = useState<LinhaEmbalagem[]>([]);
  const [caixas, setCaixas] = useState<CaixaCarrinho[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [sugestoesNome, setSugestoesNome] = useState<ClienteSugestao[]>([]);
  const [mostrarSugestoes, setMostrarSugestoes] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [caixaEmMontagem, setCaixaEmMontagem] = useState<Produto | null>(null);
  const [composicaoEmMontagem, setComposicaoEmMontagem] = useState<
    Record<string, number>
  >({});

  async function handleTelefoneBlur() {
    if (!telefone.trim()) return;
    const cliente = await buscarClientePorTelefone(telefone.trim());
    if (cliente) {
      setNomeCliente(cliente.nome);
      setEnderecoCliente(cliente.endereco ?? "");
      setClienteEncontrado(true);
    } else {
      setClienteEncontrado(false);
    }
  }

  function handleNomeChange(value: string) {
    setNomeCliente(value);
    setClienteEncontrado(false);

    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (value.trim().length < 2) {
      setSugestoesNome([]);
      setMostrarSugestoes(false);
      return;
    }

    debounceRef.current = setTimeout(async () => {
      const resultados = await buscarClientesPorNome(value);
      setSugestoesNome(resultados);
      setMostrarSugestoes(resultados.length > 0);
    }, 300);
  }

  function selecionarSugestao(cliente: ClienteSugestao) {
    setNomeCliente(cliente.nome);
    setTelefone(cliente.telefone);
    setEnderecoCliente(cliente.endereco ?? "");
    setClienteEncontrado(true);
    setMostrarSugestoes(false);
    setSugestoesNome([]);
  }

  function adicionarItem(produto: Produto) {
    if (produto.tipo_produto === "box") {
      setCaixaEmMontagem(produto);
      setComposicaoEmMontagem({});
      return;
    }
    setCarrinho((prev) => ({ ...prev, [produto.id]: (prev[produto.id] ?? 0) + 1 }));
  }

  function removerItem(produtoId: string) {
    setCarrinho((prev) => {
      const atual = prev[produtoId] ?? 0;
      if (atual <= 1) {
        const resto = { ...prev };
        delete resto[produtoId];
        return resto;
      }
      return { ...prev, [produtoId]: atual - 1 };
    });
  }

  function definirQuantidade(produtoId: string, quantidade: number) {
    setCarrinho((prev) => {
      if (quantidade <= 0) {
        const resto = { ...prev };
        delete resto[produtoId];
        return resto;
      }
      return { ...prev, [produtoId]: quantidade };
    });
  }

  function ajustarComposicao(cookieId: string, delta: number) {
    setComposicaoEmMontagem((prev) => {
      const atual = (prev[cookieId] ?? 0) + delta;
      if (atual <= 0) {
        const resto = { ...prev };
        delete resto[cookieId];
        return resto;
      }
      return { ...prev, [cookieId]: atual };
    });
  }

  function cancelarMontagem() {
    setCaixaEmMontagem(null);
    setComposicaoEmMontagem({});
  }

  function confirmarMontagem() {
    if (!caixaEmMontagem) return;
    const cookiesDaBox = boxCookies[caixaEmMontagem.id] ?? [];
    const composicao = Object.entries(composicaoEmMontagem)
      .filter(([, qtd]) => qtd > 0)
      .map(([cookieId, quantidade]) => ({
        cookieId,
        nome: cookiesDaBox.find((c) => c.id === cookieId)?.nome ?? "—",
        quantidade,
      }));

    if (composicao.length === 0) {
      setErro("Escolha ao menos um cookie pra montar a box.");
      return;
    }

    const exigidos = caixaEmMontagem.qtd_cookies_box;
    if (exigidos && escolhidosNaMontagem !== exigidos) {
      setErro(
        `Essa box leva ${exigidos} cookies — você escolheu ${escolhidosNaMontagem}.`
      );
      return;
    }

    setCaixas((prev) => [
      ...prev,
      {
        tempId: crypto.randomUUID(),
        produtoId: caixaEmMontagem.id,
        nome: caixaEmMontagem.nome,
        // congela o preço já com os acréscimos — se o acréscimo mudar
        // depois, este pedido mantém o valor da época
        preco: precoDaMontagem.total,
        composicao,
      },
    ]);
    setErro(null);
    cancelarMontagem();
  }

  function removerCaixa(tempId: string) {
    setCaixas((prev) => prev.filter((c) => c.tempId !== tempId));
  }

  // preço e contagem da box em montagem, recalculados a cada toque
  const escolhidosNaMontagem = totalEscolhido(composicaoEmMontagem);
  const exigidosNaMontagem = caixaEmMontagem?.qtd_cookies_box ?? null;
  const precoDaMontagem = calcularPrecoBox(
    caixaEmMontagem?.preco ?? 0,
    Object.entries(composicaoEmMontagem).map(([cookieId, quantidade]) => ({
      cookieId,
      quantidade,
    })),
    caixaEmMontagem ? (boxCookies[caixaEmMontagem.id] ?? []) : []
  );
  const montagemCompleta =
    escolhidosNaMontagem > 0 &&
    (!exigidosNaMontagem || escolhidosNaMontagem === exigidosNaMontagem);

  const itensCarrinho = Object.entries(carrinho)
    .map(([produtoId, quantidade]) => {
      const produto = produtos.find((p) => p.id === produtoId);
      return produto ? { produto, quantidade } : null;
    })
    .filter((item): item is { produto: Produto; quantidade: number } => !!item);

  const totalCookies = itensCarrinho.reduce(
    (soma, item) => soma + item.produto.preco * item.quantidade,
    0
  );
  const totalCaixas = caixas.reduce((soma, c) => soma + c.preco, 0);
  const total = totalCookies + totalCaixas;
  const { previsoes, custo, pendencia } = preverEmbalagens(usadas, embalagens);

  function handleSubmit() {
    setErro(null);

    if (!nomeCliente.trim() || !telefone.trim()) {
      setErro("Nome e telefone do cliente são obrigatórios.");
      return;
    }
    if (!telefoneValido(telefone)) {
      setErro("Telefone incompleto — precisa do DDD e 8 ou 9 dígitos.");
      return;
    }
    if (chat && (!entrega || !pagamento)) {
      setErro("Escolha como o cliente vai receber e pagar o pedido.");
      return;
    }
    if (itensCarrinho.length === 0 && caixas.length === 0) {
      setErro("Adicione ao menos um item ao pedido.");
      return;
    }
    if (pendencia) {
      setErro(pendencia.nome + " · " + pendencia.aviso + ". Confira as embalagens.");
      return;
    }

    const itens: ItemCarrinho[] = [
      ...itensCarrinho.map((item) => ({
        produto_id: item.produto.id,
        quantidade: item.quantidade,
        preco_unitario: item.produto.preco,
      })),
      ...caixas.map((c) => ({
        produto_id: c.produtoId,
        quantidade: 1,
        preco_unitario: c.preco,
        composicao: c.composicao.map((item) => ({
          cookieProdutoId: item.cookieId,
          quantidade: item.quantidade,
        })),
      })),
    ];

    startTransition(async () => {
      try {
        const resultado = await enviarPedidoFormulario({
          embalagens: usadas,
          clienteNome: nomeCliente.trim(),
          clienteTelefone: telefone.trim(),
          clienteEndereco: enderecoCliente.trim() || undefined,
          itens,
          observacoes: chat ? observacoesAtendimento(entrega, pagamento, observacoes) : observacoes.trim() || undefined,
          tipoVenda,
          dataEntregaPrevista: dataEntregaPrevista
            ? new Date(dataEntregaPrevista + "T00:00:00-03:00").toISOString()
            : undefined,
          origem,
          valorLiquidoRecebido:
            origem === "ifood" && valorLiquidoRecebido
              ? Number(valorLiquidoRecebido)
              : undefined,
        }, chat);
        if (!resultado.id) { setErro(resultado.erro || "Confira os pedidos do cliente antes de tentar novamente."); return; }
        onSuccess?.(resultado.id);
      } catch {
        setErro("Não foi possível confirmar a criação. Confira os pedidos antes de tentar novamente.");
      }
    });
  }

  const produtosFiltrados = produtos.filter((produto) =>
    produto.nome.toLocaleLowerCase("pt-BR").includes(buscaProduto.trim().toLocaleLowerCase("pt-BR"))
  );
  const capitulos = Array.from(
    new Set(produtosFiltrados.map((p) => p.capitulo ?? "Outros"))
  );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="rounded-xl border border-border bg-white p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-berinjela">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-berinjela text-xs text-white">1</span>
            Cliente
          </h2>
          {chat ? <>
            <p className="text-sm font-semibold wrap-anywhere">{nomeCliente}</p>
            <p className="mt-1 text-xs text-neutro-500">WhatsApp · {formatarTelefone(telefone)}</p>
            <div className="mt-4">
              <CondicoesPedido entrega={entrega} pagamento={pagamento} escolherEntrega={escolherEntrega} escolherPagamento={escolherPagamento} />
            </div>
          </> : <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="pedido-telefone">Telefone</Label>
              <InputTelefone
                id="pedido-telefone"
                value={telefone}
                onChange={setTelefone}
                onBlur={handleTelefoneBlur}
                autoFocus
              />
            </div>
            <div className="relative">
              <Label htmlFor="pedido-nome">Nome</Label>
              <Input
                id="pedido-nome"
                value={nomeCliente}
                onChange={(e) => handleNomeChange(e.target.value)}
                onFocus={() => sugestoesNome.length > 0 && setMostrarSugestoes(true)}
                onBlur={() => setTimeout(() => setMostrarSugestoes(false), 150)}
                autoComplete="off"
              />
              {mostrarSugestoes && (
                <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-white shadow-modal">
                  {sugestoesNome.map((cliente) => (
                    <li key={cliente.id}>
                      <button
                        type="button"
                        onMouseDown={() => selecionarSugestao(cliente)}
                        className="flex w-full flex-col items-start px-3 py-2 text-left text-sm transition-colors duration-150 hover:bg-berinjela-50"
                      >
                        <span className="font-medium text-berinjela">{cliente.nome}</span>
                        <span className="text-xs text-neutro-500">{formatarTelefone(cliente.telefone)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="pedido-endereco">Endereço (opcional)</Label>
              <Input
                id="pedido-endereco"
                value={enderecoCliente}
                onChange={(e) => setEnderecoCliente(e.target.value)}
              />
            </div>
            {tipoVenda === "encomenda" && (
              <div className="sm:col-span-2">
                <Label htmlFor="pedido-data-entrega">Data de entrega combinada</Label>
                <Input
                  id="pedido-data-entrega"
                  type="date"
                  value={dataEntregaPrevista}
                  onChange={(e) => setDataEntregaPrevista(e.target.value)}
                />
              </div>
            )}
          </div>
          {clienteEncontrado && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-salvia-text">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Cliente encontrado.
            </p>
          )}

          {tipoVenda === "varejo" && (
            <div className="mt-4 border-t border-border pt-4">
              <p className="mb-2 text-xs font-semibold text-neutro-700">Canal da venda</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOrigem("manual")}
                  className={`min-h-9 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-out ${
                    origem === "manual"
                      ? "border-berinjela bg-berinjela text-white"
                      : "border-border-strong bg-white text-berinjela hover:border-berinjela/40"
                  }`}
                >
                  Pedido normal
                </button>
                <button
                  type="button"
                  onClick={() => setOrigem("ifood")}
                  className={`min-h-9 cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ease-out ${
                    origem === "ifood"
                      ? "border-erro bg-erro text-white"
                      : "border-border-strong bg-white text-berinjela hover:border-erro/40"
                  }`}
                >
                  iFood
                </button>
              </div>

              {origem === "ifood" && (
                <div className="mt-3 rounded-lg border border-erro/30 bg-erro-bg p-3">
                  <Label htmlFor="pedido-valor-liquido">
                    Valor líquido do iFood
                  </Label>
                  <Input
                    id="pedido-valor-liquido"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={valorLiquidoRecebido}
                    onChange={(e) => setValorLiquidoRecebido(e.target.value)}
                    placeholder="0,00"
                  />
                  <p className="mt-1.5 text-xs text-erro-text">
                    Desconte a taxa do iFood. Quando o repasse chegar, confirme o recebimento na ficha do pedido.
                  </p>
                </div>
              )}
            </div>
          )}
          </>}
        </div>

        <div className="rounded-xl border border-border bg-white p-4">
          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-berinjela">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-berinjela text-xs text-white">2</span>
              Itens
            </h2>
            <label className="relative block sm:w-64">
              <span className="sr-only">Buscar produto</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutro-500" strokeWidth={1.75} />
              <Input
                value={buscaProduto}
                onChange={(e) => setBuscaProduto(e.target.value)}
                placeholder="Buscar produto"
                className="pl-9"
              />
            </label>
          </div>
          {capitulos.map((capitulo) => (
            <div key={capitulo} className="mb-4 last:mb-0">
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutro-500">
                {capitulo}
              </p>
              <div className="flex flex-wrap gap-2">
                {produtosFiltrados
                  .filter((p) => (p.capitulo ?? "Outros") === capitulo)
                  .map((produto) => {
                    const qtd = carrinho[produto.id] ?? 0;
                    const ehBox = produto.tipo_produto === "box";
                    return (
                      <button
                        key={produto.id}
                        type="button"
                        onClick={() => adicionarItem(produto)}
                        className={`min-h-11 cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-all duration-150 ease-out ${
                          qtd > 0
                            ? "border-rosa bg-rosa text-white shadow-sm"
                            : "border-border-strong bg-white text-berinjela hover:border-rosa hover:-translate-y-px"
                        }`}
                      >
                        {ehBox && "📦 "}
                        {produto.nome} · {formatarMoeda(produto.preco)}
                        {qtd > 0 && ` · ${qtd}x`}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
          {!produtos.length && (
            <p className="text-sm text-neutro-500">
              Nenhum produto disponível. Cadastre no Cardápio primeiro.
            </p>
          )}
          {produtos.length > 0 && produtosFiltrados.length === 0 && (
            <p className="rounded-lg bg-berinjela-50 px-3 py-4 text-center text-sm text-neutro-500">
              Nenhum produto encontrado para “{buscaProduto}”.
            </p>
          )}

          {caixaEmMontagem && (
            <div className="mt-4 rounded-lg border border-rosa/30 bg-rosa/5 p-3">
              <div className="mb-3 flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-berinjela">
                  Montar {caixaEmMontagem.nome}
                </p>
                {exigidosNaMontagem && (
                  <span
                    className={`text-xs font-medium ${
                      escolhidosNaMontagem === exigidosNaMontagem
                        ? "text-salvia-text"
                        : "text-neutro-500"
                    }`}
                  >
                    {escolhidosNaMontagem} de {exigidosNaMontagem}
                  </span>
                )}
              </div>
              <div className="space-y-2">
                {(boxCookies[caixaEmMontagem.id] ?? []).map((cookie) => (
                  <div key={cookie.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-berinjela">
                      {cookie.nome}
                      {cookie.acrescimo_box > 0 && (
                        <span className="ml-1 text-xs text-neutro-500">
                          +{formatarMoeda(cookie.acrescimo_box)}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => ajustarComposicao(cookie.id, -1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-strong text-neutro-500 hover:bg-berinjela-50"
                      >
                        <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                      <span className="w-5 text-center text-sm font-medium text-berinjela">
                        {composicaoEmMontagem[cookie.id] ?? 0}
                      </span>
                      <button
                        type="button"
                        onClick={() => ajustarComposicao(cookie.id, 1)}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-strong text-neutro-500 hover:bg-berinjela-50"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                ))}
                {!(boxCookies[caixaEmMontagem.id] ?? []).length && (
                  <p className="text-xs text-neutro-500">
                    Essa box ainda não tem cookies configurados. Edite ela no
                    Cardápio primeiro.
                  </p>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-rosa/20 pt-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-berinjela">
                    {formatarMoeda(precoDaMontagem.total)}
                  </p>
                  {precoDaMontagem.acrescimos > 0 && (
                    <p className="text-xs text-neutro-500">
                      {formatarMoeda(precoDaMontagem.precoBase)} base +{" "}
                      {formatarMoeda(precoDaMontagem.acrescimos)}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button type="button" variant="ghost" onClick={cancelarMontagem}>
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    onClick={confirmarMontagem}
                    disabled={!montagemCompleta}
                  >
                    Adicionar caixa
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="sticky top-0 rounded-xl border border-border bg-white p-4">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-berinjela">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-berinjela text-xs text-white">3</span>
            Revisão
          </h2>

          {itensCarrinho.length === 0 && caixas.length === 0 && (
            <p className="text-sm text-neutro-500">Nenhum item selecionado.</p>
          )}

          <ul className="mb-4 space-y-2">
            {itensCarrinho.map((item) => (
              <li
                key={item.produto.id}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span className="min-w-0 flex-1 wrap-anywhere text-berinjela">
                  {item.produto.nome}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => removerItem(item.produto.id)}
                    aria-label={`Diminuir ${item.produto.nome}`}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-strong text-neutro-500 transition-colors duration-150 hover:bg-berinjela-50"
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    value={item.quantidade}
                    onChange={(e) =>
                      definirQuantidade(item.produto.id, Number(e.target.value))
                    }
                    aria-label={`Quantidade de ${item.produto.nome}`}
                    className="w-14 rounded-md border border-border-strong px-1.5 py-1 text-center text-sm outline-none focus:border-rosa"
                  />
                  <button
                    type="button"
                    onClick={() => adicionarItem(item.produto)}
                    aria-label={`Aumentar ${item.produto.nome}`}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-border-strong text-neutro-500 transition-colors duration-150 hover:bg-berinjela-50"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </li>
            ))}
            {caixas.map((caixa) => (
              <li key={caixa.tempId} className="text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-berinjela">📦 {caixa.nome}</span>
                  <button
                    type="button"
                    onClick={() => removerCaixa(caixa.tempId)}
                    aria-label={`Remover ${caixa.nome}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutro-400 transition-colors duration-150 hover:bg-erro-bg hover:text-erro"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
                <p className="text-xs text-neutro-500">
                  {caixa.composicao
                    .map((c) => `${c.quantidade}x ${c.nome}`)
                    .join(", ")}
                </p>
              </li>
            ))}
          </ul>

          <section aria-label="Embalagens do pedido" className="mb-4 border-y border-border py-2">
            <SelecionarEmbalagens opcoes={embalagens} usadas={usadas} onChange={setUsadas} disabled={isPending} />
            {usadas.length > 0 && <>
              <ul className="space-y-1 text-sm text-neutro-700">
                {usadas.map((linha, i) => <li key={linha.insumo_id} className="flex gap-2">
                  <span className="shrink-0 font-semibold">{linha.quantidade}×</span>
                  <span className="wrap-anywhere">{previsoes[i].nome}</span>
                </li>)}
              </ul>
              {pendencia ? <p className="my-2 text-sm text-atencao-text">{pendencia.nome} · {pendencia.aviso}</p>
                : custo != null && <p className="my-2 flex flex-wrap justify-between gap-x-2 text-xs text-neutro-500">
                  Custo estimado <strong>{formatarMoeda(custo)}</strong>
                </p>}
            </>}
          </section>
          <div className="mb-4">
            <Label htmlFor="pedido-observacoes">Observações (opcional)</Label>
            <Textarea
              id="pedido-observacoes"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={2}
            />
          </div>

          <div className="mb-4 flex items-center justify-between border-t border-border pt-4">
            <span className="text-sm font-medium text-berinjela">Total</span>
            <span className="text-base font-semibold text-berinjela">
              {formatarMoeda(total)}
            </span>
          </div>

          {erro && (
            <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-xs text-erro-text">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {erro}
            </div>
          )}

          <Button
            onClick={handleSubmit}
            loading={isPending}
            disabled={!nomeCliente.trim() || !telefoneValido(telefone) || total <= 0}
            className="w-full"
          >
            {tipoVenda === "encomenda" ? "Criar encomenda" : "Criar pedido"}
            {usadas.length > 0 && " e confirmar embalagens"}
          </Button>
        </div>
      </div>
    </div>
  );
}
