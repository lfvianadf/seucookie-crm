import { formatarMoeda } from "@/lib/formatacao";
import { calcularFidelidade, mensagemFidelidade } from "@/lib/fidelidade";
import { STATUS_LABEL } from "@/lib/pedido-status";
import { mesmoDestino } from "../../supabase/functions/chat-whatsapp/whatsapp";
import type { PedidoOrigem, PedidoStatus } from "@/lib/types/database";
import type { Numero, DestinoInterno, Regra } from "@/lib/types/chat";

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

export type CenarioFluxo = Omit<DadosDisparo,"mensagem" | "cartao"> & {
  origem: PedidoOrigem; criacao: boolean; telefone: string;
  anteriores: { destino: "cliente" | "equipe" | "aviso"; etapa: PedidoStatus }[];
};

// Prévia local. Não usa ações de gravação, disparos reais ou o provedor do WhatsApp.
export function simularFluxo(regra: Regra, c: CenarioFluxo, linha?: Numero, equipe?: DestinoInterno) {
  const problema = validarRegra({ ...regra, ativa:false });
  const gatilho = regra.origem && regra.origem !== c.origem ? "Outro canal de venda." :
    regra.ao_criar && !c.criacao ? "Este fluxo só vale na criação." :
    !regra.ao_criar && regra.etapa !== c.etapa ? "A etapa não corresponde ao gatilho." : null;
  const acoes = ([
    ["cliente",regra.mensagem],["equipe",regra.mensagem_interna],["aviso",regra.aviso_interno],
  ] as const).flatMap(([destino, mensagem]) => {
    if (mensagem == null) return [];
    const telefone = destino === "cliente" ? c.telefone : destino === "equipe" ? equipe?.telefone : null;
    const cartao = destino === "cliente" && regra.cartao;
    const repetido = c.anteriores.some(a => a.destino === destino && a.etapa === c.etapa);
    const texto = montarMensagem({ ...c, cartao, mensagem, saldo:destino === "cliente" ? c.saldo : 0 });
    const bloqueio = gatilho ? "Gatilho não atendido." : problema || (repetido ? "Esta ação já foi registrada para o pedido nessa etapa." :
      cartao && c.etapa === "cancelado" ? "Um cancelamento não envia o cartão." :
      destino === "aviso" ? null :
      texto.length > (cartao ? 1024 : 4096) ? "A mensagem preenchida excede o limite do WhatsApp." :
      !linha || linha.estado !== "conectado" ? "Selecione uma linha conectada no fluxo." :
      !telefone || !/^55[1-9]\d{9,10}$/.test(telefone) ? (destino === "equipe" ? "Escolha um destino da equipe." : "Confira o telefone do cliente.") :
      linha.telefone && mesmoDestino(linha.telefone, telefone) ? "A linha não pode enviar para si mesma." :
      destino === "equipe" && mesmoDestino(telefone,c.telefone) ? "O número da equipe é o mesmo do cliente." : null);
    return [{ destino, telefone, cartao, texto, bloqueio }];
  });
  return { problema, gatilho, acoes };
}
