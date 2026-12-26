import type { Cardapio } from "./cardapio.ts";

const selecao = { nome: { type: "string" }, quantidade: { type: "integer" } };
function objeto(properties: Record<string, unknown>) {
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
}

// O modelo só indica as escolhas. Nome do produto, preço, cadastro e total
// efetivos são resolvidos no servidor antes de exibir qualquer confirmação.
export const camposCarrinho = { anyOf: [{ type: "null" }, objeto({
  nome: { type: "string" },
  pagamento: { type: "string", enum: ["pix", "cartao", "indefinido"] },
  recebimento: { type: "string", enum: ["retirada", "uber_cliente", "uber_loja", "indefinido"] },
  itens: { type: "array", items: objeto({
    ...selecao, sabores: { type: "array", items: objeto(selecao) },
  }) },
})] };

type Escolha = { nome: string; quantidade: number };
type Carrinho = { nome: string; recebimento: string; pagamento: string; itens: (Escolha & { sabores: Escolha[] })[] };
type Sabor = Escolha & { produto: string };
type Item = Sabor & { preco: number; composicao: Sabor[] };
export type PedidoSite = { id: string; total: number; itens: Item[] };
export type Proposta = {
  pedido_site?: string;
  cliente: string | null; endereco: string; nome: string; recebimento: string; pagamento: string; itens: Item[]; total: number;
};
export const confirmar = /^(sim[, ]+)?(sim|confirmo( o pedido)?|pode (fechar|confirmar|finalizar)( o pedido)?)[.! ]*$/i;
export const pagamentoNoResumo = { pix: "Pagamento por Pix", cartao: "Cartão por link da equipe" };
export const pedidoDeConfirmacao = "Responda *confirmo* para fechar ou me diga o que quer mudar.";

function moeda(centavos: number) {
  return "R$ " + (centavos / 100).toFixed(2).replace(".", ",");
}
function normalizar(nome: string) {
  return nome.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}
function quantidade(n: number) {
  return Number.isInteger(n) && n > 0 && n <= 100;
}
export function prepararVenda(carrinho: Carrinho, menu: Cardapio, cliente: string | null, falas: string, endereco: string, site?: PedidoSite) {
  const itens: Item[] = site?.itens ?? [];
  const consumos = new Map<string, number>();
  function buscar(nome: string) {
    const matches = menu.filter(p => typeof nome === "string" && normalizar(p.nome) === normalizar(nome));
    return matches.length === 1 ? matches[0] : undefined;
  }
  function indisponivel(nome: string, caixa?: Cardapio[number]) {
    const alternativas = menu.filter(p => p.disponivel && !p.unidades && p.nome !== nome && (!caixa || caixa.sabores.includes(p.nome)));
    if (!alternativas.length) return { pendencia: "Verificar alternativas para o pedido." };
    const sugestao = alternativas.slice(0, 2).map(p => p.nome).join(" ou ");
    const falta = buscar(nome)?.disponivel ? "Não tenho " + nome + " nessa quantidade ou combinação." :
      "Infelizmente, " + (buscar(nome)?.nome || "esse sabor") + " está indisponível agora.";
    return { pergunta: falta + " Que tal " + sugestao + "?" };
  }
  function reservar(p: Cardapio[number], n: number) {
    const total = (consumos.get(p.id) ?? 0) + n;
    consumos.set(p.id, total);
    return p.disponivel && p.estoque >= total;
  }
  if (!site && (!Array.isArray(carrinho.itens) || !carrinho.itens.length || carrinho.itens.length > 50))
    return { pergunta: "Quais sabores e quantidades você quer pedir?" };
  // O estoque da venda do site já foi baixado. Nunca reconstrua os itens pelo modelo.
  for (const i of site ? [] : carrinho.itens) {
    const p = buscar(i.nome);
    if (!p || !p.disponivel) return indisponivel(i.nome);
    if (!quantidade(i.quantidade)) return { pergunta: "Quantas unidades de " + p.nome + " você quer?" };
    let preco = Math.round(p.preco * 100);
    const composicao: Sabor[] = [];
    if (!p.unidades) {
      if (i.sabores?.length) return { pergunta: "Você quer os cookies avulsos ou na caixa?" };
      if (!reservar(p, i.quantidade)) return indisponivel(p.nome);
    } else {
      let n = 0;
      for (const s of i.sabores ?? []) {
        const sabor = buscar(s.nome);
        if (!sabor || !p.sabores.includes(sabor.nome) || !quantidade(s.quantidade) || !reservar(sabor, s.quantidade * i.quantidade))
          return indisponivel(s.nome, p);
        n += s.quantidade;
        preco += Math.round(sabor.adicional * 100) * s.quantidade;
        composicao.push({ nome: sabor.nome, quantidade: s.quantidade, produto: sabor.id });
      }
      if (n !== p.unidades) return { pergunta: "A caixa leva " + p.unidades + " cookies. Como você quer distribuir os sabores?" };
    }
    itens.push({ produto: p.id, nome: p.nome, quantidade: i.quantidade, composicao, preco });
  }
  const recebimento = carrinho.recebimento;
  if (recebimento === "uber_loja") return { pendencia: "Cotar o Uber da loja e somar a corrida ao total antes de finalizar." };
  if (!endereco) return { pendencia: "Conferir o endereço de retirada da loja." };
  if (recebimento !== "retirada" && recebimento !== "uber_cliente")
    return { pergunta: "A retirada é na " + endereco + ". A entrega é por sua conta. Você pode chamar o Uber ou a loja chama e soma a corrida ao pedido. Como prefere receber?" };
  const nome = cliente ? "" : carrinho.nome?.trim() || "";
  if (!cliente && (!/^[\p{L}][\p{L} .’-]{1,79}$/u.test(nome) || !(" " + normalizar(falas).replace(/[^\p{L}’-]+/gu," ") + " ").includes(" " + normalizar(nome) + " ")))
    return { pergunta: (recebimento === "retirada" ? "A retirada é na " + endereco + ". " : "O Uber fica por sua conta. ") + "Em qual nome posso colocar o pedido?" };
  const pagamento = carrinho.pagamento;
  if (pagamento !== "pix" && pagamento !== "cartao")
    return { pergunta: (recebimento === "retirada" ? "A retirada é na " + endereco + ". " : "O Uber fica por sua conta. ") + "Prefere pagar por Pix ou cartão?" };
  const total = itens.reduce((s, i) => s + i.preco * i.quantidade, 0);
  const descrever = (i: Escolha) => i.quantidade + "× " + i.nome;
  const linhas = itens.map(i => "• " + descrever(i) +
    (i.composicao.length ? " (" + i.composicao.map(descrever).join(", ") + (i.quantidade > 1 ? " por caixa" : "") + ")" : "") +
    " · " + moeda(i.preco * i.quantidade));
  const entrega = recebimento === "retirada" ? "Retirada na " + endereco : "Uber solicitado e pago por você, com retirada na " + endereco;
  const resumo = [
    site ? "Pedido do site #" + site.id.slice(0,8) : nome ? "Pedido de " + nome : "Seu pedido", ...linhas, entrega,
    pagamentoNoResumo[pagamento], "*Total " + moeda(total) + "*", "", pedidoDeConfirmacao,
  ].join("\n");
  if ((site && total !== site.total) || resumo.length > 3000 || !Number.isSafeInteger(total) || total <= 0)
    return { pendencia: "Confira os itens e o valor do pedido." };
  const proposta: Proposta = { pedido_site: site?.id, cliente, nome, recebimento, pagamento, endereco, itens, total };
  return { resumo, proposta, nota: {
    interesse: entrega, pedido: linhas.join(" · ").slice(0, 200), valor: moeda(total), pendencia: "Aguardando confirmação do cliente.",
  } };
}
