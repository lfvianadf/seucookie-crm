"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { EtapaReceita } from "@/lib/types/database";

export type IngredienteReceita = { insumo_id: string; quantidade: number; etapa?: EtapaReceita };

export async function criarReceita(params: {
  nome: string;
  rendimento_cookies: number;
  itens: IngredienteReceita[];
}) {
  const { nome, rendimento_cookies, itens } = params;
  if (!nome || !rendimento_cookies || itens.length === 0) {
    throw new Error("Nome, rendimento e ao menos um insumo são obrigatórios.");
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("salvar_receita_crm", {
    p_id: null, p_nome: nome, p_rendimento: rendimento_cookies, p_itens: itens,
  });
  if (error) throw error;
  revalidatePath("/insumos", "layout");
  return { id: data };
}

export async function atualizarReceita(params: {
  id: string;
  nome: string;
  rendimento_cookies: number;
  itens: IngredienteReceita[];
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_receita_crm", {
    p_id: params.id, p_nome: params.nome,
    p_rendimento: params.rendimento_cookies, p_itens: params.itens,
  });
  if (error) throw error;
  revalidatePath("/insumos", "layout");
  return { id: data };
}

/**
 * Copia uma receita com todos os insumos, para servir de ponto de partida
 * de uma variação (mesma massa, troca só o recheio).
 *
 * Lê os itens do banco em vez de recebê-los da tela: assim a cópia sai fiel
 * ao que está salvo, mesmo que a lista exibida esteja desatualizada.
 */
export async function duplicarReceita(id: string) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("receitas")
    .select("nome, rendimento_cookies, receita_insumos(insumo_id, quantidade, etapa)")
    .eq("id", id)
    .single();
  if (error) throw new Error(error.message);

  await criarReceita({
    nome: `${data.nome} (cópia)`,
    rendimento_cookies: data.rendimento_cookies,
    itens: data.receita_insumos,
  });
}

export async function excluirReceita(id: string) {
  const supabase = await createClient();
  await supabase.from("receitas").delete().eq("id", id).throwOnError();
  revalidatePath("/insumos", "layout");
}
