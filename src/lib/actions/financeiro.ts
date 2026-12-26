"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { competenciaDe, mesValido } from "@/lib/competencia";
import type { TipoCusto } from "@/lib/types/database";

// o banco exige parcelas em 'parcelado' e null nos outros dois
function lerParcelas(formData: FormData, tipo: TipoCusto) {
  if (tipo !== "parcelado") return null;
  const parcelas = Number(formData.get("parcelas") ?? 0);
  if (!Number.isInteger(parcelas) || parcelas < 2) {
    throw new Error("Informe em quantas parcelas, no mínimo 2.");
  }
  return parcelas;
}

function lerUnidadesMaquinario(formData: FormData, tipo: TipoCusto, valor: number) {
  const campo = formData.get("unidades_maquinario");
  if (campo === null) return undefined;
  if (campo === "") return null;
  const unidades = Number(campo);
  if (!Number.isSafeInteger(unidades) || unidades < 1 || unidades > 2147483647) {
    throw new Error("Informe um número inteiro positivo de equipamentos.");
  }
  if (tipo === "recorrente" || valor <= 0) {
    throw new Error("Informe um valor de compra positivo, à vista ou parcelado.");
  }
  return unidades;
}

export async function criarCustoMensal(formData: FormData) {
  const descricao = String(formData.get("descricao") ?? "").trim();
  const valor = Number(formData.get("valor") ?? 0);
  const mes = String(formData.get("mes") ?? "");
  const tipo = (String(formData.get("tipo") ?? "unica") || "unica") as TipoCusto;
  const parcelas = lerParcelas(formData, tipo);

  if (!descricao || !Number.isFinite(valor) || valor < 0 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
    throw new Error("Descrição, valor e mês são obrigatórios.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("custos_mensais").insert({
    descricao,
    valor,
    competencia: competenciaDe(mes),
    tipo,
    parcelas,
    unidades_maquinario: lerUnidadesMaquinario(formData, tipo, valor),
    // coluna legada, mantida em sincronia enquanto existir
    recorrente: tipo === "recorrente",
  }).select("id").single();

  if (error) throw new Error(error.message);
  revalidatePath("/financeiro");
  revalidatePath("/okrs");
  revalidatePath("/maquinario");
  return data;
}

export async function atualizarCustoMensal(id: string, formData: FormData) {
  const descricao = String(formData.get("descricao") ?? "").trim();
  const valor = Number(formData.get("valor") ?? 0);
  const tipo = (String(formData.get("tipo") ?? "unica") || "unica") as TipoCusto;
  const parcelas = lerParcelas(formData, tipo);

  if (!descricao || !Number.isFinite(valor) || valor < 0) {
    throw new Error("Descrição e valor são obrigatórios.");
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("custos_mensais")
    .update({
      descricao,
      valor,
      tipo,
      parcelas,
      unidades_maquinario: lerUnidadesMaquinario(formData, tipo, valor),
      recorrente: tipo === "recorrente",
      // Editar uma cobrança encerrada não deve reativá-la.
      encerrado_em: tipo === "recorrente" ? undefined : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/financeiro");
  revalidatePath("/okrs");
  revalidatePath("/maquinario");
}

/**
 * Para de repetir um custo recorrente a partir do mês informado, sem apagar
 * o histórico — ele continua aparecendo nos meses em que de fato existiu.
 */
export async function encerrarCustoMensal(id: string, mes: string) {
  if (!mesValido(mes)) throw new Error("Mês inválido.");
  const supabase = await createClient();
  await supabase.from("custos_mensais")
    .update({ encerrado_em: competenciaDe(mes) })
    .eq("id", id).eq("tipo", "recorrente")
    .lte("competencia", competenciaDe(mes))
    .select("id").single().throwOnError();
  revalidatePath("/financeiro");
  revalidatePath("/okrs");
}

export async function excluirCustoMensal(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("custos_mensais").delete().eq("id", id);
  if (error?.code === "23503") throw new Error("Desfaça os pagamentos deste custo antes de excluí-lo.");
  if (error) throw new Error(error.message);
  revalidatePath("/financeiro");
  revalidatePath("/okrs");
  revalidatePath("/maquinario");
}
