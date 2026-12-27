import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types/database";

export const camposPedido = "id, status, origem, updated_at, valor_total, valor_liquido_recebido, pagamento_recebido, link_cartao_enviado_em, observacoes, pedido_embalagens(insumo_id, nome, quantidade, preco_unitario), data_pedido, clientes(id, nome, telefone, endereco), pedido_itens(id, produto_id, quantidade, preco_unitario, produtos(nome, tipo_produto), pedido_item_composicao(quantidade, produtos(nome)))";

// O formulário do Chat e o Kanban usam o mesmo catálogo de pronta entrega.
export async function catalogoVarejo(supabase: SupabaseClient<Database>) {
  const [{ data: produtos }, { data: boxItens }, { data: embalagens }] = await Promise.all([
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
    supabase.from("insumos").select("id, nome, estoque_atual, custo_medio_por_unidade")
      .eq("arquivado", false).eq("categoria", "embalagens").eq("unidade_base", "un").order("nome").throwOnError(),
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

  return { produtos: produtosLista, boxCookies, embalagens };
}
