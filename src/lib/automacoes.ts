import { formatarMoeda } from "@/lib/formatacao";
import { calcularFidelidade, mensagemFidelidade } from "@/lib/fidelidade";
import { STATUS_LABEL } from "@/lib/pedido-status";
import type { PedidoStatus } from "@/lib/types/database";
import type { Regra } from "@/lib/types/chat";

export const CAMPOS = ["nome", "pedido", "total", "etapa", "carimbos", "faltam", "cortesias", "fidelidade"] as const;
export const CAMPOS_INTERNOS = ["nome","pedido","total","etapa"] as const;
export const COLUNAS_DISPAROS = "id,automacao_id,destino,nome,pedido_id,numero_id,etapa,estado,erro,conversa_id,criado_em,atualizado_em";

export function validarRegra(regra: Regra) {
  if (!regra.nome.trim() || regra.nome.length > 80) return "Informe um nome de até 80 caracteres.";
  const cliente = regra.mensagem != null, equipe = regra.mensagem_interna != null;
  if (!cliente && !equipe && regra.aviso_interno == null) return "Adicione pelo menos uma ação ao fluxo.";
  if (regra.ativa && (cliente || equipe) && !regra.numero_id) return "Escolha uma linha conectada antes de ativar.";
  if (regra.ativa && equipe && !regra.destino_id) return "Escolha o WhatsApp da equipe antes de ativar.";
  if (!equipe && regra.destino_id) return "Remova o destino ou adicione uma mensagem para a equipe.";
  if (regra.cartao && (!cliente || regra.etapa === "cancelado")) return "O cartão exige uma mensagem ao cliente e um pedido não cancelado.";
  for (const [mensagem,campos] of [[regra.mensagem,CAMPOS],[regra.mensagem_interna,CAMPOS_INTERNOS],[regra.aviso_interno,CAMPOS_INTERNOS]] as const) {
    if (mensagem == null) continue;
    if (!mensagem.trim() || mensagem.length > 1000) return "Escreva uma mensagem de até 1.000 caracteres para cada ação.";
    if (/[{}]/.test(mensagem.replace(/\{\{(\w+)\}\}/g, (campo, chave) =>
      campos.some(nome => nome === chave) ? "" : campo))) return "Confira os campos entre chaves em cada mensagem.";
  }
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
