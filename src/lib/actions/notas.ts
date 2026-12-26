"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const NOTAS_BUCKET = "notas-fiscais";

export async function criarNotaFiscal(formData: FormData) {
  const nota = await registrarNotaFiscal(formData);
  redirect(`/insumos/notas/${nota.id}`);
}

export async function registrarNotaFiscal(formData: FormData) {
  const supabase = await createClient();

  const foto = formData.get("foto");
  const dataCompra = String(formData.get("data_compra") ?? "");

  if (!(foto instanceof File) || foto.size === 0) {
    throw new Error("Selecione uma foto da nota.");
  }
  if (!dataCompra) {
    throw new Error("Data da compra é obrigatória.");
  }

  const caminho = `${crypto.randomUUID()}-${foto.name}`;
  const { error: uploadError } = await supabase.storage
    .from(NOTAS_BUCKET)
    .upload(caminho, foto, { contentType: foto.type });

  if (uploadError) throw uploadError;

  const { data: nota, error } = await supabase
    .from("notas_fiscais")
    .insert({
      foto_url: caminho,
      data_compra: dataCompra,
      // a IA preenche isso somando os itens depois de ler a foto — ninguém digita.
      valor_total: 0,
      status: "processando",
    })
    .select()
    .single();

  if (error) throw error;

  const { error: fnError } = await supabase.functions.invoke(
    "parse-nota-fiscal",
    { body: { notaId: nota.id } }
  );

  if (fnError) {
    // a função pode falhar (ex: secret não configurada) — a nota fica
    // "processando" e pode ser reprocessada depois; não trava o cadastro.
    console.error("parse-nota-fiscal falhou:", fnError);
  }

  revalidatePath("/insumos/notas");
  return { id: nota.id, processamento_pendente: !!fnError };
}

export async function reprocessarNota(notaId: string) {
  const supabase = await createClient();
  const { data: validados } = await supabase.from("nota_itens").select("id").eq("nota_id", notaId).eq("validado", true).limit(1).throwOnError();
  if (validados.length) throw new Error("A nota já tem compras validadas. Não é possível reprocessá-la e duplicar entradas.");
  await supabase.from("notas_fiscais").update({ status: "processando" }).eq("id", notaId).throwOnError();
  const { error } = await supabase.functions.invoke("parse-nota-fiscal", { body: { notaId } });
  if (error) throw new Error(error.message);
  revalidatePath(`/insumos/notas/${notaId}`);
}

// recalcula o total da nota como a soma dos itens que sobraram, e fecha a
// nota como confirmada se não houver mais nenhum pendente.
async function recalcularTotalNota(
  supabase: Awaited<ReturnType<typeof createClient>>,
  notaId: string
) {
  const { data: todosItens } = await supabase
    .from("nota_itens")
    .select("valor, validado")
    .eq("nota_id", notaId).throwOnError();

  const valorTotalNota = (todosItens ?? []).reduce(
    (soma, i) => soma + Number(i.valor),
    0
  );
  const pendentes = (todosItens ?? []).filter((i) => !i.validado);

  await supabase
    .from("notas_fiscais")
    .update({
      valor_total: valorTotalNota,
      ...(todosItens?.length && pendentes.length === 0
        ? { status: "confirmada" as const }
        : {}),
    })
    .eq("id", notaId).throwOnError();
}

export async function excluirItemNota(itemId: string, notaId: string) {
  const supabase = await createClient();

  const { data: item } = await supabase.from("nota_itens").select("validado").eq("id", itemId).eq("nota_id", notaId).single().throwOnError();
  if (item.validado) throw new Error("Item já validado. Corrija a compra pelo lote correspondente para preservar o estoque.");
  const { error } = await supabase.from("nota_itens").delete().eq("id", itemId).eq("nota_id", notaId);
  if (error) throw error;

  await recalcularTotalNota(supabase, notaId);

  revalidatePath(`/insumos/notas/${notaId}`);
  revalidatePath("/insumos/notas");
}

export async function validarItemNota(params: {
  itemId: string;
  notaId: string;
  insumoId: string;
  quantidade: number;
  valor: number;
  textoOriginal: string;
}) {
  const { itemId, notaId, insumoId, quantidade, valor } = params;
  if (!Number.isFinite(quantidade) || quantidade <= 0 || !Number.isFinite(valor) || valor < 0) throw new Error("Quantidade ou valor inválido.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("validar_item_nota_crm", {
    p_nota_id: notaId, p_item_id: itemId, p_insumo_id: insumoId, p_quantidade: quantidade, p_valor: valor,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/financeiro");
  revalidatePath(`/insumos/notas/${notaId}`);
  revalidatePath("/insumos", "layout");
}

export async function criarInsumoRapido(nome: string, unidadeBase: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("insumos")
    .insert({
      nome,
      unidade_base: unidadeBase as "g" | "ml" | "un",
      estoque_atual: 0,
      custo_medio_por_unidade: 0,
    })
    .select()
    .single();

  if (error) throw error;
  revalidatePath("/insumos", "layout");
  return data;
}
