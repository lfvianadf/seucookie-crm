"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { temAcertoRegistrado } from "@/lib/encomenda";
import { camposRecebimento, totalComDesconto } from "@/lib/pagamento";
import { encontrarOuCriarCliente } from "@/lib/actions/clientes";
import type { PedidoOrigem, PedidoStatus, PedidoTipoVenda } from "@/lib/types/database";

export type ItemCarrinho = {
  produto_id: string;
  quantidade: number;
  preco_unitario: number;
  // só pra itens tipo_produto = 'box': quais cookies (e quantas unidades de
  // cada) foram escolhidos pra ir dentro dessa box especificamente. É isso
  // que desconta o estoque de verdade — a box em si não tem estoque próprio.
  composicao?: { cookieProdutoId: string; quantidade: number }[];
};

export async function criarPedidoManual(params: {
  clienteNome: string;
  clienteTelefone: string;
  clienteEndereco?: string;
  itens: ItemCarrinho[];
  embalagens?: { insumo_id: string; quantidade: number }[];
  observacoes?: string;
  tipoVenda?: PedidoTipoVenda;
  dataEntregaPrevista?: string;
  origem?: PedidoOrigem;
  valorLiquidoRecebido?: number | null;
}) {
  const {
    clienteNome,
    clienteTelefone,
    clienteEndereco,
    itens,
    observacoes,
    tipoVenda = "varejo",
    dataEntregaPrevista,
    origem = "manual",
    valorLiquidoRecebido,
  } = params;

  if (!clienteNome || !clienteTelefone || itens.length === 0) {
    throw new Error("Cliente e ao menos um item são obrigatórios.");
  }

  const supabase = await createClient();
  const cliente = await encontrarOuCriarCliente(
    clienteNome,
    clienteTelefone,
    clienteEndereco
  );

  const argumentos = {
    p_cliente_id: cliente.id, p_itens: itens,
    p_observacoes: observacoes ?? null, p_tipo_venda: tipoVenda,
    p_data_entrega: dataEntregaPrevista ?? null, p_origem: origem,
    p_valor_liquido: valorLiquidoRecebido ?? null,
  };
  const { data: pedidoId, error } = params.embalagens?.length
    ? await supabase.rpc("criar_pedido_com_embalagens", { ...argumentos, p_embalagens: params.embalagens })
    : await supabase.rpc("criar_pedido_crm", argumentos);
  if (error) throw new Error(error.message);
  const { data: pedido, error: leituraError } = await supabase.from("pedidos").select().eq("id", pedidoId).single();
  if (leituraError) throw new Error(`Pedido ${pedidoId} criado, mas não foi possível ler os detalhes. Consulte-o antes de repetir.`);

  revalidatePath("/clientes");
  revalidatePath("/okrs");
  revalidatePath(tipoVenda === "encomenda" ? "/encomendas" : "/pedidos");
  revalidatePath("/");
  revalidatePath("/financeiro");
  revalidatePath("/insumos", "layout");

  return pedido;
}

/**
 * Wrapper fino sobre criarPedidoManual — evita duplicar a lógica de
 * composição de box só pra fixar tipoVenda='encomenda'.
 */
export async function criarEncomenda(params: {
  clienteNome: string;
  clienteTelefone: string;
  clienteEndereco?: string;
  itens: ItemCarrinho[];
  embalagens?: { insumo_id: string; quantidade: number }[];
  observacoes?: string;
  dataEntregaPrevista?: string;
}) {
  return criarPedidoManual({ ...params, tipoVenda: "encomenda" });
}

export async function atualizarStatusPedido(id: string, status: PedidoStatus, versao?: string) {
  const supabase = await createClient();
  const consulta = supabase.from("pedidos").update({ status }).eq("id", id);
  // Evita que uma ficha antiga reverta um pagamento ou uma etapa de outro atendente.
  if (versao) consulta.eq("updated_at",versao);
  const { data, error } = await consulta.select(`tipo_venda,${camposRecebimento}`).single();
  if (error) throw error;
  revalidatePath("/clientes");
  revalidatePath("/okrs");
  revalidatePath(data?.tipo_venda === "encomenda" ? "/encomendas" : "/pedidos");
  revalidatePath("/produtos");
  revalidatePath("/");
  revalidatePath("/financeiro");
  revalidatePath("/insumos", "layout");
  if (versao) return data;
}

export async function atualizarPedido(params: {
  pedidoId: string;
  versao?: string;
  itens: (ItemCarrinho & { id?: string })[];
  observacoes?: string;
  dataEntregaPrevista?: string | null;
}) {
  const { pedidoId, itens, observacoes, dataEntregaPrevista } = params;

  if (itens.length === 0) {
    throw new Error("O pedido precisa de ao menos um item.");
  }

  for (const item of itens) {
    if (!Number.isInteger(item.quantidade) || item.quantidade <= 0 || !Number.isFinite(item.preco_unitario) || item.preco_unitario < 0) {
      throw new Error("Quantidade ou preço inválido.");
    }
  }
  const supabase = await createClient();

  const { data: pedido } = await supabase.from("pedidos")
    .select("desconto, updated_at, pedido_itens(id, produto_id, quantidade, preco_unitario)")
    .eq("id", pedidoId).single().throwOnError();
  const itensAtuais = pedido.pedido_itens;

  const idsRecebidos = itens.flatMap((item) => item.id ? [item.id] : []);
  if (new Set(idsRecebidos).size !== idsRecebidos.length) throw new Error("Um item não pode aparecer duas vezes na edição.");
  for (const item of itens.filter((i) => i.id)) {
    const atual = itensAtuais.find((i) => i.id === item.id);
    if (!atual || atual.produto_id !== item.produto_id) throw new Error("O item não pertence ao pedido ou teve seu produto alterado.");
  }

  // A edição grava o cabeçalho antes das linhas. Rejeite a mistura antes da primeira escrita.
  if (itens.some(item => !item.id || item.quantidade > (itensAtuais.find(i => i.id === item.id)?.quantidade ?? 0))) {
    const { data: anteriores } = await supabase.from("pedido_custos_receita").select("produto_id")
      .eq("pedido_id", pedidoId).is("sugestoes_finalizacao", null).limit(1).throwOnError();
    if (anteriores.length) throw new Error("Registre as unidades adicionais em um novo pedido.");
  }

  const valorTotal = itens.reduce(
    (soma, item) => soma + item.quantidade * item.preco_unitario,
    0
  );

  const dadosAtualizados: {
    valor_total: number;
    observacoes: string | null;
    data_entrega_prevista?: string | null;
  } = {
    valor_total: totalComDesconto(valorTotal, pedido.desconto),
    observacoes: observacoes || null,
  };
  // undefined = campo não fazia parte da edição (pedido de varejo não tem
  // data de entrega); null explícito, se algum dia usado, limparia a data
  if (dataEntregaPrevista !== undefined) {
    dadosAtualizados.data_entrega_prevista = dataEntregaPrevista;
  }

  const consulta = supabase.from("pedidos").update(dadosAtualizados).eq("id", pedidoId)
    .eq("updated_at", params.versao ?? pedido.updated_at);
  const { data: alterado, error: updateError } = await consulta.select("updated_at,link_cartao_enviado_em").maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!alterado) throw new Error("O pedido mudou. Confira a ficha antes de editar.");

  // reconcilia por id do item (não por produto_id) — um pedido pode ter
  // duas boxes com o mesmo produto_id e composições diferentes, então
  // produto_id não identifica um item de forma única. Boxes não são
  // editáveis aqui (composição fica intocada); só cookies podem ser
  // adicionados/alterados/removidos na edição.
  const idsAtuais = new Set(itensAtuais.map((i) => i.id));
  const idsNovos = new Set(itens.filter((i) => i.id).map((i) => i.id));

  const paraRemover = itensAtuais.filter((i) => !idsNovos.has(i.id));
  const paraInserir = itens.filter((i) => !i.id);
  const paraAtualizar = itens.filter((i) => i.id && idsAtuais.has(i.id));

  if (paraRemover.length > 0) {
    const { error } = await supabase
      .from("pedido_itens")
      .delete()
      .in(
        "id",
        paraRemover.map((i) => i.id)
      );
    if (error) throw error;
  }

  for (const item of paraAtualizar) {
    const existente = (itensAtuais ?? []).find((i) => i.id === item.id)!;
    if (
      existente.quantidade !== item.quantidade ||
      existente.preco_unitario !== item.preco_unitario
    ) {
      const { error } = await supabase
        .from("pedido_itens")
        .update({ quantidade: item.quantidade, preco_unitario: item.preco_unitario })
        .eq("id", item.id!);
      if (error) throw error;
    }
  }

  if (paraInserir.length > 0) {
    const { error } = await supabase.from("pedido_itens").insert(
      paraInserir.map((item) => ({
        pedido_id: pedidoId,
        produto_id: item.produto_id,
        quantidade: item.quantidade,
        preco_unitario: item.preco_unitario,
      }))
    );
    if (error) throw error;
  }

  // serve tanto pedido de varejo quanto encomenda — revalida as duas telas
  revalidatePath("/clientes");
  revalidatePath("/okrs");
  revalidatePath("/pedidos");
  revalidatePath("/encomendas");
  revalidatePath("/financeiro");
  if (params.versao) return alterado;
}

export async function excluirPedido(id: string) {
  const supabase = await createClient();
  const { data: pedido } = await supabase
    .from("pedidos")
    .select("tipo_venda, encomenda_acertos(id)")
    .eq("id", id)
    .single().throwOnError();
  if (temAcertoRegistrado(pedido.encomenda_acertos)) throw new Error("Desfaça o acerto da encomenda antes de excluir o pedido.");
  const { error } = await supabase.from("pedidos").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/clientes");
  revalidatePath("/okrs");
  revalidatePath(pedido?.tipo_venda === "encomenda" ? "/encomendas" : "/pedidos");
  revalidatePath("/");
  revalidatePath("/financeiro");
  revalidatePath("/insumos", "layout");
}

function revalidarConsumos() {
  revalidatePath("/pedidos");
  revalidatePath("/encomendas");
  revalidatePath("/financeiro");
  revalidatePath("/okrs");
  revalidatePath("/insumos", "layout");
}

export async function salvarFinalizacoesPedido(pedidoId: string, finalizacoes: { insumo_id: string; quantidade: number }[], revisao: number) {
  const itens = z.array(z.object({
    insumo_id: z.uuid(),
    quantidade: z.number().positive().max(999_999_999.999).refine(q => Number(q.toFixed(3)) === q),
  })).max(100).safeParse(finalizacoes);
  if (!z.uuid().safeParse(pedidoId).success || !itens.success || !Number.isSafeInteger(revisao) || revisao < 0) {
    return { erro: "Confira o pedido, os insumos e as quantidades." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_finalizacoes_pedido", {
    p_pedido: pedidoId, p_finalizacoes: itens.data, p_revisao: revisao,
  });
  if (error) return { erro: error.message };
  revalidatePath("/produtos");
  revalidarConsumos();
  return { erro: null };
}

export async function salvarEmbalagensPedido(pedidoId: string, embalagens: { insumo_id: string; quantidade: number }[], revisao: number) {
  if (!Number.isSafeInteger(revisao) || revisao < 0) return { erro: "Atualize a ficha do pedido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_embalagens_pedido", {
    p_pedido: pedidoId, p_embalagens: embalagens, p_revisao: revisao,
  });
  if (error) return { erro: error.message };
  revalidarConsumos();
  return { erro: null };
}

export async function enviarPedidoFormulario(params: Parameters<typeof criarPedidoManual>[0],
  chat?: { clienteId: string; abertos: string[] }) {
  try {
    if (chat) {
      const supabase = await createClient();
      const { data, error } = await supabase.rpc("chat_criar_pedido", {
        p_cliente: chat.clienteId, p_abertos: chat.abertos, p_itens: params.itens,
        p_embalagens: params.embalagens ?? [], p_observacoes: params.observacoes ?? null,
      });
      if (error) return { erro: error.message };
      for (const rota of ["/pedidos","/clientes","/okrs","/financeiro","/"]) revalidatePath(rota);
      revalidatePath("/insumos", "layout");
      return { erro: null, id: data };
    }
    const pedido = await criarPedidoManual(params);
    return { erro: null, id: pedido.id };
  } catch (error) {
    return { erro: error instanceof Error ? error.message : "Não foi possível salvar o pedido." };
  }
}

export async function marcarLinkCartao(id: string, anterior: string | null, valor: number) {
  const supabase = await createClient();
  const acesso = await supabase.from("chat_equipe").select("usuario_id").maybeSingle();
  if (!acesso.data) return { erro: "Acesso restrito à equipe de atendimento." };
  const consulta = supabase.from("pedidos")
    .update({ link_cartao_enviado_em: anterior ? null : new Date().toISOString() })
    .eq("id", id).eq("tipo_venda", "varejo").in("origem", ["whatsapp","site"])
    .neq("status", "cancelado").eq("pagamento_recebido", false).eq("valor_total", valor)
    .like("observacoes", "%WhatsApp · % · Enviar link do cartão%");
  if (anterior) consulta.eq("link_cartao_enviado_em", anterior);
  else consulta.is("link_cartao_enviado_em", null);
  const { data, error } = await consulta.select("link_cartao_enviado_em,updated_at").maybeSingle();
  if (error || !data) return { erro: "O pedido mudou. Atualize a ficha e confira o pagamento." };
  revalidatePath("/pedidos");
  return { erro: null, pedido: data };
}
