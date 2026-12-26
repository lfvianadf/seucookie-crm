import { Workflow } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { PedidosKanban } from "@/components/pedidos-kanban";
import { NovoPedidoModal } from "@/components/novo-pedido-modal";
import { PageHeader } from "@/components/ui/page-header";
import { todas } from "@/lib/supabase/todas";
import { mesAtual, intervaloDoMes, mesValido } from "@/lib/competencia";

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; novo?: string; etapa?: string }>;
}) {
  const { mes: mesParam, novo, etapa } = await searchParams;
  const fila = z.enum(["novo", "em_producao", "pronto", "saiu_entrega", "pagamento"]).safeParse(etapa).data;
  const clienteId = z.uuid().safeParse(novo).data;
  const mes = mesValido(mesParam) ? mesParam : mesAtual();
  const { inicio, fim } = intervaloDoMes(mes);

  const supabase = await createClient();

  const queryPedidos = supabase
    .from("pedidos")
    .select(
      "id, status, origem, valor_total, valor_liquido_recebido, pagamento_recebido, observacoes, pedido_embalagens(insumo_id, nome, quantidade, preco_unitario), data_pedido, clientes(nome, telefone, endereco), pedido_itens(id, produto_id, quantidade, preco_unitario, produtos(nome, tipo_produto), pedido_item_composicao(quantidade, produtos(nome)))"
    )
    // encomenda tem tela própria (/encomendas) — este Kanban é só varejo
    .eq("tipo_venda", "varejo")
    .order("data_pedido", { ascending: false }).order("id");

  // A fila do início inclui pendências de meses anteriores.
  if (fila === "pagamento") {
    queryPedidos.eq("status", "entregue").eq("pagamento_recebido", false)
      .or("valor_liquido_recebido.gt.0,and(valor_liquido_recebido.is.null,valor_total.gt.0)");
  } else if (fila) queryPedidos.eq("status", fila);
  else queryPedidos.gte("data_pedido", inicio.toISOString()).lt("data_pedido", fim.toISOString());

  const [pedidos, { data: produtos }, { data: boxItens }, { data: embalagens }, cliente] =
    await Promise.all([
      todas(queryPedidos),
      supabase
        .from("produtos")
        .select(
          "id, nome, preco, capitulo, tipo_produto, qtd_cookies_box, acrescimo_box"
        )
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
      clienteId ? supabase.from("clientes").select("id,nome,telefone,endereco").eq("id",clienteId).maybeSingle().throwOnError() : null,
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

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Pedidos"
        action={
          <>
            <Link href="/automacoes" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-white px-3 text-sm font-medium transition-colors hover:bg-berinjela-50">
              <Workflow className="size-4" /> Automações
            </Link>
            <NovoPedidoModal key={clienteId} clienteInicial={cliente?.data ?? undefined} embalagens={embalagens} produtos={produtosLista} boxCookies={boxCookies} />
          </>
        }
      />

      <PedidosKanban key={fila} fila={fila} mes={mes} pedidosIniciais={pedidos} embalagens={embalagens} produtos={produtosLista} />
    </div>
  );
}
