import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ClipboardList,
  Factory,
  Wallet,
  Cookie,
  AlertTriangle,
  PackageCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { StatTile } from "@/components/ui/stat-tile";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { SeletorMes } from "@/components/seletor-mes";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/pedido-status";
import { ESTOQUE_BAIXO } from "@/lib/estoque";
import { temAcertoRegistrado } from "@/lib/encomenda";
import { formatarMoeda } from "@/lib/formatacao";
import { producoesNoPeriodo } from "@/lib/financeiro";
import { mesAtual, intervaloDoMes, datasDoPeriodo, mesValido, instanteProducao } from "@/lib/competencia";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { mes: mesParam } = await searchParams;
  const mes = mesValido(mesParam) ? mesParam : mesAtual();
  const { inicio, fim } = intervaloDoMes(mes);

  const supabase = await createClient();

  // pendências (recebidos, em produção, encomendas a acertar, estoque
  // baixo) são sempre do AGORA, não do mês navegado — são coisas que
  // exigem ação hoje, independente de qual mês você está olhando pra trás
  const [
    { data: pedidosDoMes },
    { data: pendencias },
    producoesLista,
    { data: produtos },
  ] = await Promise.all([
    supabase
      .from("pedidos")
      .select("id, status, tipo_venda, valor_total, valor_liquido_recebido, data_pedido, clientes(nome)")
      .eq("tipo_venda", "varejo")
      .neq("status", "cancelado")
      .gte("data_pedido", inicio.toISOString())
      .lt("data_pedido", fim.toISOString())
      .order("data_pedido", { ascending: false }),
    supabase
      .from("pedidos")
      .select("id, status, tipo_venda, encomenda_acertos(id)")
      .neq("status", "cancelado"),
    producoesNoPeriodo(supabase, { inicio, fim }),
    supabase
      .from("produtos")
      .select("id, nome, qtd_estoque, tipo_produto")
      .eq("tipo_produto", "cookie")
      .is("codigo_natal", null)
      .order("qtd_estoque", { ascending: true }),
  ]);

  const varejoDoMes = pedidosDoMes ?? [];
  const pendenciasLista = pendencias ?? [];

  const pedidosNovos = pendenciasLista.filter(
    (p) => p.tipo_venda === "varejo" && p.status === "novo"
  ).length;
  const pedidosEmProducao = pendenciasLista.filter(
    (p) => p.tipo_venda === "varejo" && p.status === "em_producao"
  ).length;

  const faturamentoMes = varejoDoMes.reduce(
    (soma, p) => soma + Number(p.valor_liquido_recebido ?? p.valor_total),
    0
  );

  const cookiesMes = producoesLista.reduce(
    (soma, p) => soma + p.quantidade_produzida,
    0
  );

  // entregue e ainda sem acerto — temAcertoRegistrado trata o embed vindo
  // como objeto, array ou null (ver comentário na função)
  const encomendasPendentes = pendenciasLista.filter(
    (p) =>
      p.tipo_venda === "encomenda" &&
      p.status === "entregue" &&
      !temAcertoRegistrado(p.encomenda_acertos)
  ).length;

  const pedidosRecentes = varejoDoMes.slice(0, 6);
  const producaoRecente = producoesLista.slice(0, 6);

  // o que exige ação hoje: cookie sem estoque nenhum ou perto de acabar.
  // Já vem ordenado do banco pelo menor estoque, então o mais urgente
  // aparece primeiro sem precisar reordenar aqui.
  const precisaAssar = (produtos ?? []).filter(
    (p) => p.qtd_estoque <= ESTOQUE_BAIXO
  );
  const zerados = precisaAssar.filter((p) => p.qtd_estoque <= 0).length;

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Dashboard" action={
        <Suspense fallback={<div className="h-11" />}>
          <SeletorMes mes={mes} />
        </Suspense>
      } />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          label="Vendas no varejo"
          value={formatarMoeda(faturamentoMes)}
          href={"/financeiro?" + new URLSearchParams(datasDoPeriodo({ inicio, fim }))}
          icon={Wallet}
          tone="destaque"
          hint="líquido quando informado"
        />
        <StatTile
          label="Cookies produzidos"
          value={cookiesMes.toLocaleString("pt-BR")}
          icon={Cookie}
          hint="no mês"
          href={`/insumos/producao?mes=${mes}`}
        />
        <StatTile
          label="Pedidos recebidos"
          value={String(pedidosNovos)}
          icon={ClipboardList}
          hint="aguardando produção agora"
          href="/pedidos"
          tone={pedidosNovos > 0 ? "atencao" : "neutral"}
        />
        <StatTile
          label="Em produção"
          value={String(pedidosEmProducao)}
          icon={Factory}
          hint="pedidos na fila agora"
          href="/pedidos"
        />
      </div>

      {encomendasPendentes > 0 && (
        <div className="mb-4">
          <StatTile
            label="Encomendas a acertar"
            value={String(encomendasPendentes)}
            icon={PackageCheck}
            hint="entregues, aguardando acerto"
            href="/encomendas"
            tone="atencao"
          />
        </div>
      )}

      {precisaAssar.length > 0 && (
        <div className="mb-4 rounded-xl border border-border bg-white">
          <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${zerados > 0 ? "text-erro" : "text-atencao"}`}
                strokeWidth={1.75}
              />
              <h2 className="truncate text-sm font-semibold text-berinjela">
                Precisa assar
              </h2>
            </div>
            <Link
              href="/insumos/producao"
              className="shrink-0 text-[13px] font-semibold text-rosa hover:underline"
            >
              registrar produção
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            {precisaAssar.map((produto) => (
              <span
                key={produto.id}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                  produto.qtd_estoque <= 0
                    ? "bg-erro-bg text-erro-text"
                    : "bg-atencao-bg text-atencao-text"
                }`}
              >
                {produto.nome}
                <span className="opacity-70">
                  {produto.qtd_estoque <= 0 ? "esgotado" : produto.qtd_estoque}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 className="text-lg font-bold tracking-[-0.03em] text-berinjela">
              Pedidos recentes
            </h2>
            <Link
              href={`/pedidos?mes=${mes}`}
              className="text-[13px] font-semibold text-rosa hover:underline"
            >
              Ver todos
            </Link>
          </div>
          {pedidosRecentes.length ? (
            <div className="divide-y divide-border">
              {pedidosRecentes.map(pedido => (
                <Link
                  key={pedido.id}
                  href={`/pedidos?mes=${mes}&q=%23${pedido.id.slice(0, 8)}`}
                  className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-berinjela-50/60 sm:px-5"
                >
                  <Avatar nome={pedido.clientes?.nome ?? "Cliente"} className="size-10 text-sm max-[368px]:hidden" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-berinjela group-hover:underline">
                      {pedido.clientes?.nome ?? "Cliente avulso"}
                    </p>
                    <p className="text-xs text-neutro-500">
                      {new Date(pedido.data_pedido).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 min-[440px]:flex-row min-[440px]:items-center min-[440px]:gap-3 lg:max-xl:flex-col lg:max-xl:items-end lg:max-xl:gap-1">
                    <span className="text-sm font-medium text-berinjela">
                      {formatarMoeda(pedido.valor_total)}
                    </span>
                    <Badge tone={STATUS_TONE[pedido.status]}>
                      {STATUS_LABEL[pedido.status]}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-neutro-500">
              Nenhum pedido ainda.
            </p>
          )}
        </div>

        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-4 py-4 sm:px-5">
            <h2 className="text-lg font-bold tracking-[-0.03em] text-berinjela">
              Produção recente
            </h2>
            <Link
              href={`/insumos/producao?mes=${mes}`}
              className="text-[13px] font-semibold text-rosa hover:underline"
            >
              Ver todas
            </Link>
          </div>
          {producaoRecente.length ? (
            <div className="divide-y divide-border">
              {producaoRecente.map(producao => (
                <Link
                  key={producao.id}
                  href={`/insumos/producao/${producao.id}`}
                  className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-berinjela-50/60 sm:px-5"
                >
                  <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-berinjela-50 text-neutro-500">
                    {producao.produtos?.foto_url ? <Image src={producao.produtos.foto_url} alt="" fill sizes="40px" className="object-cover" />
                      : <Cookie className="size-5" strokeWidth={1.5} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-berinjela group-hover:underline">
                      {producao.produtos?.nome ?? producao.receitas?.nome ?? "—"}
                    </p>
                    <p className="text-xs text-neutro-500">
                      {instanteProducao(producao.data).toLocaleDateString("pt-BR", { timeZone: "America/Fortaleza" })}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-salvia-text">
                    +{producao.quantidade_produzida} {producao.quantidade_produzida === 1 ? "cookie" : "cookies"}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-neutro-500">
              Nenhuma produção registrada ainda.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
