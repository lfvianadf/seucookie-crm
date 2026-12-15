/**
 * Máscara e normalização de telefone.
 *
 * O telefone é a chave que reencontra o cliente, então o que vai pro banco
 * precisa ser sempre o mesmo formato — senão "(84) 99999-8888" e
 * "84999998888" viram dois clientes diferentes e o cartão fidelidade se
 * divide em dois.
 *
 * Na tela: formatado, fácil de conferir. No banco: só dígitos.
 */

/** Formata enquanto digita: (84) 99999-8888 ou (84) 9999-8888. */
export function formatarTelefone(valor: string) {
  const d = telefoneNacional(valor).slice(0, 11);

  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;

  // celular tem 9 dígitos depois do DDD; fixo tem 8
  const corte = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, corte)}-${d.slice(corte)}`;
}

/** Só dígitos — é assim que o telefone é gravado e comparado. */
export function normalizarTelefone(valor: string) {
  return valor.replace(/\D/g, "");
}

// Só remove o DDI quando ainda restam DDD e número. O próprio DDD pode ser 55.
function telefoneNacional(valor: string) {
  return normalizarTelefone(valor).replace(/^55(?=\d{10,11}$)/, "");
}

export function linkWhatsApp(telefone: string, mensagem: string) {
  const numero = telefoneNacional(telefone);
  if (!/^[1-9]\d{9,10}$/.test(numero)) return null;
  return `https://wa.me/55${numero}?text=${encodeURIComponent(mensagem)}`;
}

/**
 * Aceita 10 (fixo) ou 11 dígitos (celular), ambos com DDD.
 * Vazio não é inválido: quem valida obrigatoriedade é o formulário.
 */
export function telefoneValido(valor: string) {
  const d = normalizarTelefone(valor);
  return d.length === 0 || d.length === 10 || d.length === 11;
}
