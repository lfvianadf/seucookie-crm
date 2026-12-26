/** Cookies necessários para ganhar uma cortesia. */
export const META_FIDELIDADE = 10;

export type Fidelidade = {
  /** cookies comprados menos os já resgatados */
  saldo: number;
  /** carimbos preenchidos no cartão atual (0 a 9) */
  carimbos: number;
  /** cortesias completas ainda não entregues */
  cortesias: number;
  /** quantos faltam pro próximo cartão fechar */
  faltam: number;
};

/**
 * Traduz o saldo de cookies em cartão.
 *
 * Um cliente com 25 cookies tem 2 cortesias a receber e 5 carimbos no cartão
 * seguinte. Separar os dois importa porque a cortesia é entregue à mão: sem
 * isso, quem comprou 25 de uma vez perderia uma das duas.
 */
export function calcularFidelidade(saldo: number): Fidelidade {
  const seguro = Math.max(0, saldo);
  const cortesias = Math.floor(seguro / META_FIDELIDADE);
  const carimbos = seguro % META_FIDELIDADE;
  return {
    saldo: seguro,
    cortesias,
    carimbos,
    faltam: cortesias > 0 && carimbos === 0 ? 0 : META_FIDELIDADE - carimbos,
  };
}

// Ao fechar um cartão, exiba os dez carimbos até a entrega da cortesia.
export function carimbosVisiveis(f: Fidelidade) {
  return f.cortesias > 0 && f.carimbos === 0 ? META_FIDELIDADE : f.carimbos;
}

/**
 * Mensagem pronta pro WhatsApp, revisada por você antes de enviar.
 *
 * Agradece a compra antes de falar do cartão: a fidelidade é consequência
 * da compra, não o motivo dela. Puxar o assunto pelo carimbo faria a
 * mensagem soar como cobrança pra voltar.
 */
export function mensagemFidelidade(nome: string, f: Fidelidade) {
  const primeiroNome = nome.trim().split(/\s+/)[0];

  if (f.cortesias > 0) {
    const quantos =
      f.cortesias === 1
        ? "1 cookie de cortesia"
        : `${f.cortesias} cookies de cortesia`;
    return `Oi, ${primeiroNome}! Obrigado por mais uma compra, ficamos muito felizes de ter você com a gente. 🍪 E olha só: seu cartão fidelidade fechou! Você tem ${quantos} pra pegar no próximo pedido.`;
  }

  if (f.faltam === 1) {
    return `Oi, ${primeiroNome}! Obrigado por mais uma compra, ficamos felizes demais com você por aqui. 🍪 Você chegou mais perto: falta só 1 cookie pra fechar seu cartão fidelidade e ganhar 1 de cortesia!`;
  }

  return `Oi, ${primeiroNome}! Obrigado por mais uma compra, ficamos muito felizes de ter você com a gente. 🍪 Você chegou mais perto: já são ${f.carimbos} de ${META_FIDELIDADE} cookies no cartão, faltam ${f.faltam} pra ganhar 1 de cortesia!`;
}
