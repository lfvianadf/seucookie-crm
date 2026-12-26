"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { anoValido, competenciaDe, mesValido } from "@/lib/competencia";
import type { OkrMetrica } from "@/lib/types/database";

export type ResultadoChave = {
  descricao: string;
  metrica: OkrMetrica;
  alvo: number;
};

type Meta = {
  objetivo: string;
  mes?: string;
  ano?: string;
  resultados: (ResultadoChave & { id?: string })[];
};

async function salvar({ objetivo, mes, ano, resultados }: Meta, id: string | null) {
  if ((mes !== undefined && !mesValido(mes)) || (ano !== undefined && !anoValido(ano)) ||
      (mes && ano) || (!id && !mes && !ano)) {
    throw new Error("Escolha um mês ou um ano.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_meta_crm", {
    p_id: id,
    p_objetivo: objetivo,
    p_competencia: ano ? ano + "-01-01" : mes ? competenciaDe(mes) : null,
    p_anual: ano ? true : mes ? false : null,
    p_resultados: resultados,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/okrs");
  return { id: data };
}

export async function criarOkr(params: Meta) {
  return salvar(params, null);
}

export async function atualizarOkr(params: Meta & { id: string }) {
  if (!params.id) throw new Error("Selecione a meta.");
  return salvar(params, params.id);
}

export async function atualizarProgressoManual(id: string, progresso: number) {
  if (!Number.isFinite(progresso) || progresso < 0 || progresso > 9999999999.99) {
    throw new Error("Informe um progresso válido.");
  }
  const supabase = await createClient();
  await supabase.from("okr_resultados")
    .update({ progresso_manual: progresso })
    .eq("id", id).eq("metrica", "manual").select("id").single().throwOnError();
  revalidatePath("/okrs");
}

export async function excluirOkr(id: string) {
  const supabase = await createClient();
  await supabase.from("okrs").delete().eq("id", id).select("id").single().throwOnError();
  revalidatePath("/okrs");
}
