import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ClipboardList,
  Factory,
  ArrowUpRight,
  Cookie,
  AlertTriangle,
  PackageCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { VendasDiarias } from "@/components/vendas-diarias";
import { todas } from "@/lib/supabase/todas";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { SeletorMes } from "@/components/seletor-mes";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/pedido-status";
import { ESTOQUE_BAIXO } from "@/lib/estoque";
import { temAcertoRegistrado } from "@/lib/encomenda";
import { formatarMoeda } from "@/lib/formatacao";
import { producoesNoPeriodo } from "@/lib/financeiro";
import { mesAtual, intervaloDoMes, datasDoPeriodo, mesValido, instanteProducao, dataLocal } from "@/lib/competencia";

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
    varejoDoMes,
    pendenciasLista,
    producoesLista,
    { data: produtos },
  ] = await Promise.all([
    todas(supabase
      .from("pedidos")
      .select("id, status, tipo_venda, valor_total, valor_liquido_recebido, data_pedido, clientes(nome)")
      .eq("tipo_venda", "varejo")
      .neq("status", "cancelado")
      .gte("data_pedido", inicio.toISOString())
      .lt("data_pedido", fim.toISOString())
      .order("data_pedido", { ascending: false }).order("id")),
    todas(supabase
      .from("pedidos")
      .select("id, status, tipo_venda, encomenda_acertos(id)")
      .or("and(tipo_venda.eq.varejo,status.in.(novo,em_producao)),and(tipo_venda.eq.encomenda,status.eq.entregue)").order("id")),
    producoesNoPeriodo(supabase, { inicio, fim }),
    supabase
      .from("produtos")
      .select("id, nome, qtd_estoque, tipo_produto")
      .eq("tipo_produto", "cookie")
      .is("codigo_natal", null)
      .order("qtd_estoque", { ascending: true }).throwOnError(),
  ]);

  const pedidosNovos = pendenciasLista.filter(
    (p) => p.tipo_venda === "varejo" && p.status === "novo"
  ).length;
  const pedidosEmProducao = pendenciasLista.filter(
    (p) => p.tipo_venda === "varejo" && p.status === "em_producao"
  ).length;

  const dias = Array<number>(Math.round((+fim - +inicio) / 86_400_000)).fill(0);
  for (const p of varejoDoMes) {
    const dia = Number(dataLocal(new Date(p.data_pedido)).slice(-2));
    dias[dia - 1] += Number(p.valor_liquido_recebido ?? p.valor_total);
  }
  const faturamentoMes = dias.reduce((soma, v) => soma + v, 0);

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

      <div className="mb-5 grid gap-4 lg:grid-cols-2 lg:gap-5">
        <section className="min-w-0 rounded-[1.35rem] bg-berinjela p-5 text-white shadow-sm sm:px-7 sm:py-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white/85">Vendas no varejo</h2>
            <Link href={"/financeiro?" + new URLSearchParams(datasDoPeriodo({ inicio, fim }))} prefetch={false}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg text-[13px] font-semibold text-white hover:underline focus-visible:outline-white">
              Financeiro <ArrowUpRight className="size-4" />
            </Link>
          </div>
          <p className="text-3xl font-bold tracking-[-0.045em] wrap-anywhere sm:text-[2.35rem] sm:leading-tight">{formatarMoeda(faturamentoMes)}</p>
          <p className="mt-1.5 text-sm text-white/80">
            {varejoDoMes.length} {varejoDoMes.length === 1 ? "pedido" : "pedidos"}
            {varejoDoMes.length > 0 && ` · Ticket médio de ${formatarMoeda(faturamentoMes / varejoDoMes.length)}`}
          </p>
          <VendasDiarias dias={dias} key={mes} />
        </section>
        <section className="flex min-w-0 flex-col overflow-hidden rounded-[1.35rem] border border-border bg-white shadow-sm">
          <Link href={`/insumos?aba=producoes&mes=${mes}`} prefetch={false}
            className="group flex items-center gap-3 border-b border-border bg-salvia-bg p-5 transition-colors hover:bg-salvia/20 focus-visible:-outline-offset-4 sm:px-6">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-salvia-text"><Cookie className="size-6" strokeWidth={1.6} /></span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold tracking-tight text-salvia-text">{cookiesMes.toLocaleString("pt-BR")} {cookiesMes === 1 ? "cookie produzido" : "cookies produzidos"}</h2>
              <p className="text-[13px] text-salvia-text">{producoesLista.length} {producoesLista.length === 1 ? "fornada" : "fornadas"} no mês</p>
            </div>
            <ArrowUpRight className="size-4 text-salvia-text" />
          </Link>
          <div className="flex flex-1 flex-col px-5 py-3 sm:px-6">
            <h2 className="mb-1 text-base font-bold tracking-[-0.025em]">Fila de agora</h2>
            {[
              { nome: "Pedidos recebidos", valor: pedidosNovos, icone: ClipboardList, href: "/pedidos?etapa=novo" },
              { nome: "Em produção", valor: pedidosEmProducao, icone: Factory, href: "/pedidos?etapa=em_producao" },
              { nome: "Encomendas a acertar", valor: encomendasPendentes, icone: PackageCheck, href: "/encomendas?filtro=acertos" },
            ].map(({ nome, valor, icone: Icone, href }) => (
              <Link key={nome} href={href} prefetch={false} className="group flex min-h-11 flex-1 items-center gap-3 border-b border-border py-2 text-sm font-medium last:border-0 hover:text-rosa">
                <Icone className="size-[17px] shrink-0 text-neutro-500" />
                <span className="flex-1">{nome}</span>
                <span className={`text-base font-bold ${valor ? "text-berinjela" : "text-neutro-400"}`}>{valor}</span>
                <ArrowUpRight className="size-4 text-neutro-400 group-hover:text-rosa" />
              </Link>
            ))}
          </div>
        </section>
      </div>

      {precisaAssar.length > 0 && (
        <div className="mb-5 rounded-[1.25rem] border border-border bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-3 px-5 pt-4">
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${zerados > 0 ? "text-erro" : "text-atencao"}`}
                strokeWidth={1.75}
              />
              <h2 className="text-base font-bold tracking-tight text-berinjela">
                Estoque baixo
              </h2>
            </div>
            <Link
              href="/insumos?aba=producoes&nova=1" aria-haspopup="dialog" prefetch={false}
              className="shrink-0 text-[13px] font-semibold text-rosa hover:underline"
            >
              Registrar produção
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 px-5 pt-3 pb-5">
            {precisaAssar.map((produto) => (
              <span
                key={produto.id}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[13px] font-medium ${
                  produto.qtd_estoque <= 0
                    ? "bg-erro-bg text-erro-text"
                    : "bg-atencao-bg text-atencao-text"
                }`}
              >
                {produto.nome}
                <span className="font-bold">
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
                  href={`/pedidos?mes=${mes}&pedido=${pedido.id}`} aria-haspopup="dialog" prefetch={false}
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
              href={`/insumos?aba=producoes&mes=${mes}`}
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
                  href={`/insumos?aba=producoes&mes=${mes}&fornada=${producao.id}`} aria-haspopup="dialog" prefetch={false}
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
