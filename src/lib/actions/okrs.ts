"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { dataLocal, periodoDaMeta, referenciaMeta } from "@/lib/competencia";
import type { OkrMetrica } from "@/lib/types/database";

export type ResultadoChave = {
  descricao: string;
  metrica: OkrMetrica;
  alvo: number;
};

type Meta = {
  objetivo: string;
  semana?: string;
  mes?: string;
  ano?: string;
  resultados: (ResultadoChave & { id?: string })[];
};

async function salvar(meta: Meta, id: string | null) {
  const referencia = referenciaMeta(meta);
  if (!id && !referencia) throw new Error("Escolha o período da meta.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_meta_crm", {
    p_id: id,
    p_objetivo: meta.objetivo,
    p_competencia: referencia ? dataLocal(periodoDaMeta(referencia).inicio) : null,
    p_anual: referencia ? !!meta.ano : null,
    p_semanal: referencia ? !!meta.semana : null,
    p_resultados: meta.resultados,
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
