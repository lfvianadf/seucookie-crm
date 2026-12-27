import { todas } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";
import { EncomendasLista } from "@/components/encomendas-lista";
import { NovaEncomendaModal } from "@/components/nova-encomenda-modal";
import { dataLocal } from "@/lib/competencia";
import { PageHeader } from "@/components/ui/page-header";

export default async function EncomendasPage() {
  const supabase = await createClient();
  const [encomendas, { data: produtos }, { data: boxItens }, { data: embalagens }] =
    await Promise.all([
      todas(supabase
        .from("pedidos")
        .select(
          "id, status, valor_total, observacoes, pedido_embalagens(insumo_id, nome, quantidade, preco_unitario), data_pedido, data_entrega_prevista, clientes(nome, telefone, endereco), pedido_itens(id, produto_id, quantidade, preco_unitario, produtos(nome, tipo_produto), pedido_item_composicao(quantidade)), encomenda_acertos(id, valor_recebido, data, observacoes, encomenda_acerto_itens(produto_id, qtd_entregue, qtd_sobra, destino_sobra, preco_unitario, produtos(nome)))"
        )
        .eq("tipo_venda", "encomenda")
        .order("data_pedido", { ascending: false }).order("id")),
      supabase
        .from("produtos")
        .select(
          "id, nome, preco, capitulo, tipo_produto, qtd_cookies_box, acrescimo_box"
        )
        // produto de encomenda tem disponivel=false sempre (não pode vazar
        // no site) — por isso o filtro aqui é por canal, não por disponivel,
        // ao contrário de /pedidos e do site público
        .eq("arquivado", false).in("canal", ["encomenda", "ambos"]).throwOnError(),
      supabase.from("produto_box_itens").select("box_id, cookie_id").throwOnError(),
      supabase.from("insumos").select("id, nome, estoque_atual, custo_medio_por_unidade")
        .eq("arquivado", false).eq("categoria", "embalagens").eq("unidade_base", "un").order("nome").throwOnError(),
    ]);

  const produtosLista = produtos ?? [];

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

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Encomendas"
        action={
          <NovaEncomendaModal embalagens={embalagens} produtos={produtosLista} boxCookies={boxCookies} />
        }
      />

      <EncomendasLista encomendasIniciais={encomendas} hoje={dataLocal(new Date())} embalagens={embalagens} produtos={produtosLista} />
    </div>
  );
}
