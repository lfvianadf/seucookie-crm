import { IconLink } from "@/components/ui/icon-button";
import { Workflow } from "lucide-react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { PedidosKanban } from "@/components/pedidos-kanban";
import { NovoPedidoModal } from "@/components/novo-pedido-modal";
import { PageHeader } from "@/components/ui/page-header";
import { camposPedido, catalogoVarejo } from "@/lib/pedido-varejo";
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
    .select(camposPedido)
    // encomenda tem tela própria (/encomendas) — este Kanban é só varejo
    .eq("tipo_venda", "varejo")
    .order("data_pedido", { ascending: false }).order("id");

  // A fila do início inclui pendências de meses anteriores.
  if (fila === "pagamento") {
    queryPedidos.eq("status", "entregue").eq("pagamento_recebido", false)
      .or("valor_liquido_recebido.gt.0,and(valor_liquido_recebido.is.null,valor_total.gt.0)");
  } else if (fila) queryPedidos.eq("status", fila);
  else queryPedidos.gte("data_pedido", inicio.toISOString()).lt("data_pedido", fim.toISOString());

  const [pedidos, catalogo, cliente] = await Promise.all([
    todas(queryPedidos),
    catalogoVarejo(supabase),
    clienteId ? supabase.from("clientes").select("id,nome,telefone,endereco").eq("id",clienteId).maybeSingle().throwOnError() : null,
  ]);

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Pedidos"
        action={
          <>
            <IconLink aria-label="Automações" tone="secondary" size="toque" href="/automacoes"><Workflow /></IconLink>
            <NovoPedidoModal key={clienteId} clienteInicial={cliente?.data ?? undefined} {...catalogo} />
          </>
        }
      />

      <PedidosKanban key={fila} fila={fila} mes={mes} pedidosIniciais={pedidos} embalagens={catalogo.embalagens} produtos={catalogo.produtos} />
    </div>
  );
}
