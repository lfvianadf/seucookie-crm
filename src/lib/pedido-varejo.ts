import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types/database";
import { todas } from "./supabase/todas";

export const camposCustos = "pedido_custos_receita(produto_id, custo_unitario, sugestoes_finalizacao), pedido_embalagens(id, insumo_id, nome, quantidade, preco_unitario), pedido_embalagens_historico(revisao, criado_em, depois), pedido_finalizacoes(id, insumo_id, nome, unidade_base, quantidade, preco_unitario), pedido_finalizacoes_historico(revisao, criado_em, depois)";
export const camposPedido = `id, status, origem, updated_at, valor_total, valor_liquido_recebido, pagamento_recebido, link_cartao_enviado_em, observacoes, ${camposCustos}, data_pedido, clientes(id, nome, telefone, endereco), pedido_itens(id, produto_id, quantidade, preco_unitario, produtos(nome, tipo_produto, canal, codigo_natal), pedido_item_composicao(cookie_produto_id, quantidade, produtos(nome)))` as const;

export function catalogoEmbalagens(supabase: SupabaseClient<Database>) {
  return supabase.from("insumos")
    .select("id, nome, estoque_atual, custo_medio_por_unidade, insumo_lotes(quantidade_restante, preco_unitario)")
    .eq("arquivado", false).eq("categoria", "embalagens").eq("unidade_base", "un").order("nome")
    .gt("insumo_lotes.quantidade_restante", 0)
    .order("data", { referencedTable: "insumo_lotes" })
    .order("created_at", { referencedTable: "insumo_lotes" })
    .order("id", { referencedTable: "insumo_lotes" }).throwOnError();
}

export function catalogoFinalizacoes(supabase: SupabaseClient<Database>) {
  return todas(supabase.from("insumos").select("id, nome, unidade_base, estoque_atual")
    .eq("arquivado", false).neq("categoria", "custos").neq("categoria", "embalagens")
    .order("nome").order("id"));
}

// O formulário do Chat e o Kanban usam o mesmo catálogo de pronta entrega.
export async function catalogoVarejo(supabase: SupabaseClient<Database>) {
  const [{ data: produtos }, { data: boxItens }, { data: embalagens }, finalizacoes] = await Promise.all([
    supabase
      .from("produtos")
      .select(
        "id, nome, preco, capitulo, tipo_produto, qtd_cookies_box, acrescimo_box"
      )
      .eq("arquivado", false)
      .eq("disponivel", true)
      .is("codigo_natal", null)
      // canal já garante que produto de encomenda não aparece aqui, mesmo
      // que disponivel esteja errado — não depende só do RLS do site
      .in("canal", ["varejo", "ambos"])
      .order("capitulo", { ascending: true })
      .order("nome", { ascending: true }).throwOnError(),
    supabase.from("produto_box_itens").select("box_id, cookie_id").throwOnError(),
    catalogoEmbalagens(supabase),
    catalogoFinalizacoes(supabase),
  ]);

  const produtosLista = produtos ?? [];

  // pra cada box, a lista de cookies que podem ir dentro — cruza com os
  // dados de produtos que já temos (evita join ambíguo: produto_box_itens
  // tem duas FKs pra produtos, uma pra box outra pro cookie).
  const boxCookies: Record<
    string,
    { id: string; nome: string; preco: number; acrescimo_box: number }[]
  > = {};
  for (const item of boxItens ?? []) {
    const cookie = produtosLista.find((p) => p.id === item.cookie_id);
    if (!cookie) continue;
    (boxCookies[item.box_id] ??= []).push({
      id: cookie.id,
      nome: cookie.nome,
      preco: cookie.preco,
      acrescimo_box: cookie.acrescimo_box,
    });
  }

  return { produtos: produtosLista, boxCookies, embalagens, finalizacoes };
}
