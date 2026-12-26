import { createClient } from "@/lib/supabase/client";
import { formatarTelefone } from "@/lib/telefone";
import type { ClienteChat, Conversa } from "@/lib/types/chat";

export type Integracoes = { openai: boolean; ambiente: boolean; criacaoDireta: boolean };

export async function chamarChat<T = { ok: boolean }>(body: FormData | Record<string, unknown>): Promise<T> {
  const { data, error } = await createClient().functions.invoke<T & { erro?: string; estado?: string }>("chat-whatsapp", { body });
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
  return c.nome || c.cliente_nome || c.nome_whatsapp || exibirTelefone(c.telefone);
}

export function buscaChat(termo: string) {
  const s = termo.trim();
  const texto = /^[+0-9() -]+$/.test(s) ? s.replace(/\D/g, "") : s;
  return `%${texto.replace(/[\\%_]/g, "\\$&")}%`;
}

export function horarioChat(data: string) {
  return new Date(data).toLocaleTimeString("pt-BR", {
    hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza",
  });
}

export function diaChat(data: string) {
  return new Date(data).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" });
}
