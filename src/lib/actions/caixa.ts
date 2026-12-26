"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { competenciaDe, mesValido, type Periodo } from "@/lib/competencia";
import { createClient } from "@/lib/supabase/server";

const valorMonetario = z.number().nonnegative().max(999_999_999_999.99)
  .refine(valor => Number(valor.toFixed(2)) === valor);

export async function consultarCaixa({ inicio, fim }: Periodo, antes?: number) {
  if (!(inicio instanceof Date && fim instanceof Date && inicio < fim) ||
    (antes !== undefined && (!Number.isSafeInteger(antes) || antes < 1))) {
    throw new Error("Confira o período do extrato.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resumo_caixa", {
    p_inicio: inicio.toISOString(), p_fim: fim.toISOString(), p_antes: antes,
  });
  if (error || !data) throw new Error("Não foi possível consultar o caixa.");
  return data;
}

export async function ajustarSaldoCaixa(saldo: number, motivo: string, revisao: number) {
  if (!valorMonetario.safeParse(saldo).success || !z.string().trim().min(3).max(160).safeParse(motivo).success ||
    !Number.isSafeInteger(revisao) || revisao < 1) {
    return { erro: "Confira o saldo e informe o motivo do ajuste." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ajustar_saldo_caixa", {
    p_saldo: saldo, p_motivo: motivo.trim(), p_revisao: revisao,
  });
  if (error) return { erro: error.message };
  revalidatePath("/financeiro");
  return { saldo: data, erro: null };
}

export async function definirRecebimentoPedido(id: string, recebido: boolean, valor: number, versao?: string) {
  if (!z.uuid().safeParse(id).success || typeof recebido !== "boolean" || !valorMonetario.safeParse(valor).success || valor <= 0) {
    return { erro: "Confira o pedido e o valor recebido." };
  }
  const supabase = await createClient();
  // A confirmação vale somente para o valor que o operador viu na ficha.
  const consulta = supabase.from("pedidos").update({ pagamento_recebido: recebido })
    .eq("id", id).eq("tipo_venda", "varejo").neq("status", "cancelado")
    .or(`valor_liquido_recebido.eq.${valor},and(valor_liquido_recebido.is.null,valor_total.eq.${valor})`);
  if (versao) consulta.eq("updated_at", versao);
  const { data, error } = await consulta.select("id,status,pagamento_recebido,updated_at").maybeSingle();
  if (error || !data) return { erro: error?.message ?? "O pedido mudou. Confira o valor e a etapa antes de continuar." };
  revalidatePath("/pedidos");
  revalidatePath("/financeiro");
  return { pedido: data, erro: null };
}

export async function definirPagamentoCusto(custoId: string, mes: string, valor: number, pagamentoId?: string) {
  if (!z.uuid().safeParse(custoId).success || !mesValido(mes) || !valorMonetario.safeParse(valor).success || valor <= 0 ||
      (pagamentoId !== undefined && !z.uuid().safeParse(pagamentoId).success)) {
    return { erro: "Confira o custo, o mês e o valor do pagamento." };
  }
  const supabase = await createClient();
  const pagamentos = supabase.from("caixa_custos_pagos");
  const competencia = competenciaDe(mes);
  const operacao = pagamentoId
    ? pagamentos.delete().eq("id", pagamentoId).eq("custo_id", custoId).eq("competencia", competencia).eq("valor", valor)
    : pagamentos.insert({ custo_id: custoId, competencia, valor });
  const { data, error } = await operacao.select("id").maybeSingle();
  if (error?.code === "23505") return { erro: "Essa competência já foi paga. Atualize o Financeiro." };
  if (error || !data) return { erro: error?.message ?? "O pagamento mudou. Atualize o Financeiro." };
  revalidatePath("/financeiro");
  return { id: data.id, pago: !pagamentoId, erro: null };
}
