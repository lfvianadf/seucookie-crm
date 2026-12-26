import { formatarMoeda } from "@/lib/formatacao";
import { calcularFidelidade, mensagemFidelidade } from "@/lib/fidelidade";
import { STATUS_LABEL } from "@/lib/pedido-status";
import type { PedidoStatus } from "@/lib/types/database";
import type { Regra } from "@/lib/types/chat";

export const CAMPOS = ["nome", "pedido", "total", "etapa", "carimbos", "faltam", "cortesias", "fidelidade"] as const;
export const COLUNAS_DISPAROS = "id,automacao_id,nome,pedido_id,numero_id,etapa,estado,erro,conversa_id,criado_em,atualizado_em";

export function validarRegra(regra: Regra) {
  if (!regra.nome.trim() || regra.nome.length > 80) return "Informe um nome de até 80 caracteres.";
  if (regra.ativa && !regra.numero_id) return "Escolha uma linha conectada antes de ativar.";
  if (regra.cartao && regra.etapa === "cancelado") return "Remova o cartão de fidelidade de pedidos cancelados.";
  if (!regra.mensagem.trim() || regra.mensagem.length > 1000) return "Escreva uma mensagem de até 1.000 caracteres.";
  if (/[{}]/.test(regra.mensagem.replace(/\{\{(\w+)\}\}/g, (campo, chave) =>
    CAMPOS.some((nome) => nome === chave) ? "" : campo))) return "Confira os campos entre chaves na mensagem.";
}

export type DadosDisparo = {
  pedido: string; etapa: PedidoStatus; total: number; nome: string; saldo: number; mensagem: string; cartao: boolean;
};
export function montarMensagem(dados: DadosDisparo) {
  const f = calcularFidelidade(Number(dados.saldo));
  const valores = {
    nome: dados.nome.trim().split(/\s+/)[0], pedido: "#" + dados.pedido.slice(0, 8),
    total: formatarMoeda(dados.total), etapa: STATUS_LABEL[dados.etapa],
    carimbos: f.carimbos, faltam: f.faltam, cortesias: f.cortesias,
    fidelidade: mensagemFidelidade(dados.nome, f),
  };
  return dados.mensagem.replace(/\{\{(\w+)\}\}/g, (original, campo: keyof typeof valores) =>
    Object.hasOwn(valores, campo) ? String(valores[campo]) : original);
}
