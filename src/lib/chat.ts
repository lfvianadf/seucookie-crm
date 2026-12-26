import { nomeContato } from "../../supabase/functions/chat-whatsapp/whatsapp";
import { FunctionRegion } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { textoParaBusca } from "@/lib/formatacao";
import { formatarTelefone, normalizarTelefone } from "@/lib/telefone";
import type { ClienteChat, Conversa } from "@/lib/types/chat";

export type Integracoes = { openai: boolean; ambiente: boolean; criacaoDireta: boolean; gerencia: boolean; pix?: { nome: string; final: string } | null };

export async function chamarChat<T = { ok: boolean }>(body: FormData | Record<string, unknown>): Promise<T> {
  const acao = body instanceof FormData ? body.get("acao") : body.acao;
  if (acao === "pix" || acao === "chave" || acao === "adicionar" || acao === "listarInstancias") {
    const destino = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    if (!window.isSecureContext || (destino.protocol !== "https:" && !["localhost","127.0.0.1"].includes(destino.hostname)))
      throw new Error("Abra o CRM por uma conexão HTTPS para cadastrar credenciais.");
  }
  const { data, error } = await createClient().functions.invoke<T & { erro?: string; estado?: string }>("chat-whatsapp", {
    body, region: FunctionRegion.SaEast1,
  });
  if (error || !data) throw new Error("Falha ao acessar o atendimento. Confira a conexão.");
  if (data.erro && !data.estado) throw new Error(data.erro);
  return data;
}

export function erroChat(erro: unknown) {
  return erro instanceof Error && erro.name === "Error" ? erro.message : "Não foi possível concluir. Tente novamente.";
}

export function exibirTelefone(telefone: string) {
  return /^55\d{10,11}$/.test(telefone) ? formatarTelefone(telefone) : "+" + telefone;
}

export function nomeConversa(c: Conversa | ClienteChat) {
  return nomeContato(c.nome, c.cliente_nome, c.nome_whatsapp) || exibirTelefone(c.telefone);
}

const acentos: Record<string, string> = {
  a: "[aáàâãä]", e: "[eéèêë]", i: "[iíìîï]", o: "[oóòôõö]", u: "[uúùûü]", c: "[cç]", n: "[nñ]",
};

// Escape os sinais digitados antes de incluir as variantes acentuadas no filtro.
export function buscaChat(termo: string) {
  const texto = textoParaBusca(termo).replace(/\s+/g, " ");
  if (/^[+0-9(). -]+$/.test(texto) && /\d/.test(texto)) return normalizarTelefone(texto);
  return texto.slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[aeioucn]/g, letra => acentos[letra]);
}

export function horarioChat(data: string) {
  return new Date(data).toLocaleTimeString("pt-BR", {
    hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza",
  });
}

export function diaChat(data: string) {
  return new Date(data).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
}
