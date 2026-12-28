"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { competenciaDe, mesValido, type Periodo } from "@/lib/competencia";
import { camposRecebimento, FORMAS_PAGAMENTO, type FormaPagamento } from "@/lib/pagamento";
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

export async function definirRecebimentoPedido({ id, recebido, valor, versao, formaPagamento, desconto = 0, entregar = false }: {
  id: string;
  recebido: boolean;
  valor: number;
  versao?: string;
  formaPagamento?: FormaPagamento;
  desconto?: number;
  entregar?: boolean;
}) {
  if (!z.uuid().safeParse(id).success || typeof recebido !== "boolean" || !valorMonetario.safeParse(valor).success || valor <= 0) {
    return { erro: "Confira o pedido e o valor recebido." };
  }
  if (recebido && (typeof formaPagamento !== "string" || !Object.hasOwn(FORMAS_PAGAMENTO, formaPagamento))) {
    return { erro: "Informe a forma de pagamento para confirmar o recebimento." };
  }
  if (!valorMonetario.safeParse(desconto).success || desconto >= valor) {
    return { erro: "Confira o desconto. Ele precisa ser menor que o valor a receber." };
  }
  if (!recebido && (formaPagamento !== undefined || desconto || entregar)) {
    return { erro: "Para desfazer o recebimento, omita a forma de pagamento, o desconto e a entrega." };
  }
  if (typeof entregar !== "boolean" || ((entregar || desconto > 0) && !versao) ||
      (versao !== undefined && !z.iso.datetime({ offset: true }).safeParse(versao).success)) {
    return { erro: "Consulte o pedido e use a versão atual (updated_at) para registrar a entrega ou o desconto." };
  }
  const supabase = await createClient();
  // Uma única gravação para o valor conferido, inclusive ao receber e entregar juntos.
  const consulta = supabase.from("pedidos").update({
    pagamento_recebido: recebido,
    forma_pagamento: formaPagamento ?? null,
    ...(desconto > 0 && { desconto }),
    ...(entregar && { status: "entregue" as const }),
  }).eq("id", id).eq("tipo_venda", "varejo")
    .or(`valor_liquido_recebido.eq.${valor},and(valor_liquido_recebido.is.null,valor_total.eq.${valor})`);
  if (!entregar) consulta.neq("status", "cancelado");
  if (versao) consulta.eq("updated_at", versao);
  const { data, error } = await consulta.select(`id,${camposRecebimento}`).maybeSingle();
  if (error || !data) return { erro: error?.message ?? "O pedido mudou. Confira o valor e a etapa antes de continuar." };
  revalidatePath("/pedidos");
  revalidatePath("/financeiro");
  if (entregar || desconto > 0 || !recebido) {
    for (const rota of ["/clientes", "/okrs", "/metricas", "/"]) revalidatePath(rota);
  }
  if (entregar) {
    revalidatePath("/produtos");
    revalidatePath("/insumos", "layout");
  }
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
