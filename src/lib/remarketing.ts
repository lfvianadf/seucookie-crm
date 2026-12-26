import { personalizarAtalho } from "./atalhos-chat";
import { META_FIDELIDADE } from "./fidelidade";
import type { Oportunidade, RegraRemarketing } from "./types/chat";
import { linkCardapio } from "../../supabase/functions/chat-whatsapp/cardapio";
import { nomeContato } from "../../supabase/functions/chat-whatsapp/whatsapp";

type Motivo = Oportunidade["motivo"];

export const nomesMotivos = {
  compra: "Compra sem conclusão", interesse: "Interesse recente", fidelidade: "Perto da cortesia",
};

export function modeloPadrao(motivo: Motivo) {
  const convite = motivo === "compra" ? "Quer retomar seu pedido? Posso conferir os sabores disponíveis e ajudar você a finalizar por aqui." :
    motivo === "interesse" ? "Ainda está pensando em pedir cookies? Posso te mostrar o cardápio de hoje e ajudar a escolher um sabor." :
    "{{progresso}} para você completar o cartão e ganhar um de cortesia. Quer ver os sabores de hoje?";
  return "Oi, {{nome}}! Aqui é da Seu Cookie. " + convite + "\n\nSe preferir não receber esses avisos, responda PARAR.";
}

export function mensagemRemarketing(modelo: string, alvo: Pick<Oportunidade,"nome" | "faltam">) {
  const primeiro = nomeContato(alvo.nome)?.split(" ")[0];
  const nome = primeiro && /^[\p{L}'-]{2,24}$/u.test(primeiro) ? primeiro : null;
  const texto = personalizarAtalho(modelo,nome).replaceAll("{{cardapio}}",linkCardapio);
  const n = alvo.faltam;
  if (!n) return texto;
  return texto.replaceAll("{{faltam}}",String(n)).replaceAll("{{carimbos}}",String(META_FIDELIDADE-n))
    .replaceAll("{{progresso}}",n===1 ? "Falta só 1 cookie" : "Faltam só "+n+" cookies");
}

export function validarCriterios(r: RegraRemarketing) {
  const cartao = r.motivo === "fidelidade";
  if (!Number.isInteger(r.horas_inativas) || r.horas_inativas < 1 || r.horas_inativas > 720)
    return "Informe de 1 a 720 horas sem atividade.";
  if (!Number.isInteger(r.dias_recontato) || r.dias_recontato < 1 || r.dias_recontato > 365)
    return "Use de 1 a 365 dias entre contatos.";
  if (r.dias_historico === null ? !cartao : !Number.isInteger(r.dias_historico) || r.dias_historico < 1 || r.dias_historico > 365)
    return "Escolha um período de busca de 1 a 365 dias.";
  if (r.dias_historico !== null && r.horas_inativas >= r.dias_historico*24)
    return "O tempo sem atividade precisa ser menor que o período da busca.";
  if (cartao !== (r.max_faltam !== null) || (cartao && r.termos.length)) return "Confira os critérios de fidelidade.";
  const termos = r.termos.map(t => t.trim()).filter(Boolean);
  if (termos.length>20 || termos.some(t => t.length < 2 || t.length>60))
    return "Use até 20 termos, cada um com 2 a 60 caracteres.";
  if (!cartao && !r.usar_cliente && !r.usar_agente && !termos.length)
    return "Selecione uma fonte de interesse ou informe uma palavra-chave.";
  const texto = r.mensagem?.trim() ?? "";
  if (!texto || texto.length>1000) return "Escreva uma mensagem de até 1.000 caracteres.";
  const campos = cartao ? /\{\{(nome|cardapio|carimbos|faltam|progresso)\}\}/g : /\{\{(nome|cardapio)\}\}/g;
  if (/[{}]/.test(texto.replace(campos,""))) return "Use apenas os campos disponíveis para este tipo de oportunidade.";
  if (!personalizarAtalho(texto,null).trim()) return "Inclua texto para os contatos que não têm nome.";
  if (mensagemRemarketing(texto,{nome:"Ana",faltam:r.max_faltam}).length>1000)
    return "A prévia passa de 1.000 caracteres. Encurte a mensagem.";
}
