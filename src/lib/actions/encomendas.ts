"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { EncomendaDestinoSobra } from "@/lib/types/database";

export type SobraAcerto = {
  produtoId: string;
  qtdEntregue: number;
  qtdSobra: number;
  destino: EncomendaDestinoSobra;
  precoUnitario: number;
};

// O banco confirma acerto, sobras, perdas e entrada de caixa em uma transação.
export async function registrarAcerto(params: {
  pedidoId: string;
  sobras: SobraAcerto[];
  valorRecebido: number;
  data?: string;
  observacoes?: string;
}) {
  const { pedidoId, sobras, valorRecebido, data, observacoes } = params;

  if (!pedidoId) throw new Error("Pedido não informado.");
  if (sobras.length === 0) {
    throw new Error("Informe ao menos um item entregue.");
  }
  if (!Number.isFinite(valorRecebido) || valorRecebido < 0) {
    throw new Error("Valor recebido inválido.");
  }
  for (const s of sobras) {
    if (!Number.isInteger(s.qtdEntregue) || s.qtdEntregue < 1 ||
        !Number.isInteger(s.qtdSobra) || s.qtdSobra < 0 || s.qtdSobra > s.qtdEntregue) {
      throw new Error("Confira as quantidades entregues e as sobras.");
    }
  }

  const supabase = await createClient();

  const { error } = await supabase.rpc("registrar_acerto_crm", {
    p_pedido: pedidoId, p_valor: valorRecebido, p_data: data ?? null,
    p_obs: observacoes?.trim() || null, p_itens: sobras,
  });
  if (error) throw new Error(error.message);
  revalidarEncomendas();
}

export async function excluirAcerto(acertoId: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("desfazer_acerto_crm", { p_acerto: acertoId });
  if (error) throw new Error(error.message);
  revalidarEncomendas();
}

// acerto mexe no estoque do produto, no lucro do mês e na pendência
// "a receber" do dashboard
function revalidarEncomendas() {
  revalidatePath("/encomendas");
  revalidatePath("/financeiro");
  revalidatePath("/produtos");
  revalidatePath("/");
  revalidatePath("/clientes");
}
