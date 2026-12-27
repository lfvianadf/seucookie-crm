import Link from "next/link";
import { MousePointerClick, ShoppingBag, Target, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { dataLocal, periodoDasDatas } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/formatacao";
import type { MetricasSite } from "@/lib/types/database";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { GeradorDeLink } from "./gerador-de-link";

const acoes: Record<string, string> = {
  cardapio: "Ir ao cardápio", combos: "Ir às caixas", encomendas: "Ir às encomendas",
  inicio: "Voltar ao início", conheca: "Conheça", foto: "Ampliar foto", adicionar: "Adicionar cookie",
  diminuir: "Diminuir quantidade", sabor_caixa: "Ajustar sabores da caixa", adicionar_caixa: "Adicionar caixa",
  abrir_carrinho: "Abrir carrinho", carrinho: "Ações no carrinho", whatsapp: "Abrir WhatsApp",
  orcamento: "Pedir orçamento no WhatsApp", instagram: "Abrir Instagram", galeria: "Navegar pelas fotos",
  voltar: "Voltar ao cardápio", outro: "Outros botões e links",
};
const meios: Record<string, string> = {
  paid_social: "Anúncio", social: "Rede social", busca: "Busca", referencia: "Referência", mensagem: "Mensagem",
};
const painel = "min-w-0 rounded-[1.2rem] border border-border bg-white p-4 shadow-sm sm:p-6";
const titulo = "text-lg font-bold tracking-tight text-berinjela";
const nota = "text-[13px] leading-relaxed text-neutro-500";
const numero = (n: number) => n.toLocaleString("pt-BR");
const quantidade = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;
const taxa = (n: number, total: number) => total ? (n / total).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—";

type Filtros = { inicio?: string; fim?: string; campanha?: string };

export default async function PaginaMetricas({ searchParams }: { searchParams: Promise<Filtros> }) {
  const params = await searchParams;
  const agora = new Date();
  const inicio = params.inicio ?? dataLocal(new Date(+agora - 29 * 86400000));
  const fim = params.fim ?? dataLocal(agora);
  const campanha = params.campanha || null;
  const periodo = periodoDasDatas(inicio, fim);
  if (!periodo || +periodo.fim - +periodo.inicio > 366 * 86400000 ||
    (campanha && (typeof campanha !== "string" || !/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(campanha)))) {
    return <p role="alert">Confira a campanha e selecione um período de até 366 dias. <Link href="/metricas" className="underline">Ver últimos 30 dias</Link></p>;
  }
  const db = await createClient();
  const { data, error } = await db.rpc("metricas_site", { p_inicio: inicio, p_fim: fim, p_campanha: campanha });
  if (!data || error) return <p role="alert">{error?.code === "42501" ? "Acesso restrito à equipe da loja." : "Não foi possível carregar as métricas. Tente atualizar a página."}</p>;
  return (
    <>
      <PageHeader title="Métricas do site" description="Veja as visitas com medição autorizada e os pedidos de cada campanha." action={<GeradorDeLink />} />
      <form action="/metricas" method="get" className="mb-6 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_1.3fr_auto]">
        <div className="min-w-0">
          <Label htmlFor="inicio">De</Label>
          <Input id="inicio" name="inicio" type="date" className="max-sm:px-2" defaultValue={inicio} required />
        </div>
        <div className="min-w-0">
          <Label htmlFor="fim">Até</Label>
          <Input id="fim" name="fim" type="date" className="max-sm:px-2" defaultValue={fim} required />
        </div>
        <div className="min-w-0 max-sm:col-span-2">
          <Label htmlFor="campanha">Campanha</Label>
          <Select id="campanha" name="campanha" defaultValue={campanha ?? ""}>
            <option value="">Todas as visitas</option>
            {campanha && !data.campanhas.includes(campanha) && <option>{campanha}</option>}
            {data.campanhas.map(c => <option key={c}>{c}</option>)}
          </Select>
        </div>
        <Button variant="secondary" type="submit" className="max-sm:col-span-2">Aplicar filtros</Button>
      </form>
      <Relatorio dados={data} />
    </>
  );
}

function Relatorio({ dados: m }: { dados: MetricasSite }) {
  const etapas: [string, number][] = [
    ["Interagiram com a loja", m.interacoes], ["Adicionaram ao carrinho", m.carrinhos],
    ["Tentaram finalizar", m.checkout], ["Fizeram um pedido válido", m.compradores],
  ];
  return (
    <div className="space-y-5 tabular-nums">
      <section aria-label="Resumo das visitas" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile label="Visitantes" icon={Users} tone="destaque" value={numero(m.visitantes)} hint={`${quantidade(m.visitas, "visita", "visitas")} · ${quantidade(m.paginas, "página vista", "páginas vistas")}`} />
        <StatTile label="Cliques" icon={MousePointerClick} value={numero(m.cliques)} hint={quantidade(m.interacoes, "visitante interagiu", "visitantes interagiram")} />
        <StatTile label="Abandono de carrinho" icon={ShoppingBag} value={numero(m.abandonos)} hint={`${numero(m.ativos)} ainda em atividade`} />
        <StatTile label="Conversão" icon={Target} value={taxa(m.compradores, m.visitantes)} hint={m.visitantes ? quantidade(m.compradores, "visitante comprou", "visitantes compraram") : "Sem visitas medidas"} />
      </section>
      <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <section className={painel}>
          <h2 className={titulo}>Da visita ao pedido</h2>
          {m.visitantes ? (
            <>
              <p className={nota}>Percentual dos visitantes que chegaram a cada etapa.</p>
              <ul className="mt-5 space-y-4">
                {etapas.map(([rotulo, n]) => <li key={rotulo}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span>{rotulo}</span>
                    <span className="shrink-0"><b>{numero(n)}</b> <span className="ml-2 inline-block min-w-12 text-right text-neutro-500">{taxa(n, m.visitantes)}</span></span>
                  </div>
                  <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-berinjela-50">
                    <div className="h-full rounded-full bg-rosa" style={{ width: `${n / m.visitantes * 100}%` }} />
                  </div>
                </li>)}
              </ul>
            </>
          ) : (
            <div className="mt-6 space-y-2">
              <h3 className="font-semibold text-berinjela">Nenhuma visita medida neste filtro</h3>
              <p className="max-w-prose text-sm leading-relaxed text-neutro-500">O relatório começa quando alguém permite a medição na loja. Os acessos anteriores à instalação ficam sem origem.</p>
              <p className="max-w-prose text-sm leading-relaxed text-neutro-500">Use “Criar link de campanha” antes de divulgar a próxima oferta. O nome aparece no filtro após a primeira visita medida pelo link.</p>
            </div>
          )}
        </section>
        <section className={painel}>
          <h2 className={titulo}>Pedidos do site</h2>
          <p className={nota}>Todos os pedidos criados no período, inclusive sem medição. O filtro de campanha vale apenas para as visitas.</p>
          <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
            <strong className="text-2xl tracking-tight text-berinjela">{formatarMoeda(m.loja.valor)}</strong>
            <span className="text-sm">{quantidade(m.loja.pedidos, "válido", "válidos")}</span>
          </div>
          <p className={nota}>{quantidade(m.loja.entregues, "entregue", "entregues")} · {quantidade(m.loja.cancelados, "cancelado", "cancelados")}</p>
          {m.visitantes > 0 && <div className="mt-4 border-t border-border pt-4">
            <h3 className="text-sm font-semibold">Das visitas selecionadas</h3>
            <p className="mt-1 text-lg font-bold">{formatarMoeda(m.valor)}</p>
            <p className={nota}>{quantidade(m.pedidos, "pedido válido", "pedidos válidos")} · {quantidade(m.cancelados, "cancelado", "cancelados")}</p>
          </div>}
        </section>
      </div>
      <details className="group border-y border-border py-1">
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold after:content-['+'] group-open:after:content-['−']">Como ler os números</summary>
        <ul className={`${nota} mt-2 list-disc space-y-2 pl-4`}>
          <li>Visitantes são navegadores que permitiram a medição. O código dura 90 dias. Uma nova campanha ou 30 minutos sem atividade iniciam outra visita.</li>
          <li>As datas seguem o horário de Natal. A origem do pedido é a da visita em que ele foi enviado. Um visitante pode aparecer em mais de um canal ou dia.</li>
          <li>Interação inclui clicar, rolar a página ou usar o carrinho. Os cliques contam botões e links. Só adicionar um produto ou uma caixa pronta conta como adição.</li>
          <li>Abandono conta quem adicionou algo, ficou 30 minutos sem atividade e não fez nenhum pedido nas visitas selecionadas. Um pedido cancelado não conta como abandono.</li>
          <li>Conversão é a parcela de visitantes com pedido registrado e não cancelado. Abrir o WhatsApp por si só não conta. Os valores são de pedidos e podem incluir pagamentos pendentes.</li>
        </ul>
      </details>
      {m.visitantes > 0 && <>
        <section className={painel}>
          <h2 className={titulo}>Canais e campanhas</h2>
          <p className={nota}>Cada linha reúne uma origem, uma campanha e uma publicação. Acesso direto inclui links sem origem identificável.</p>
          <ul className="mt-2 divide-y divide-border">
            {m.canais.map(c => (
              <li key={JSON.stringify([c.origem,c.meio,c.campanha,c.conteudo])} className="grid items-center gap-4 py-5 last:pb-1 xl:grid-cols-[1fr_3fr]">
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="font-bold text-berinjela">{c.campanha || "Sem campanha"}</h3>
                  <p className={nota}><span className="capitalize">{c.origem}</span>{c.meio !== "direto" && ` · ${Object.hasOwn(meios, c.meio) ? meios[c.meio] : c.meio}`}</p>
                  {c.conteudo && <p className={nota}>{c.conteudo}</p>}
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm min-[370px]:grid-cols-3 sm:grid-cols-6">
                  {[
                    ["Visitantes",numero(c.visitantes)], ["Cliques",numero(c.cliques)], ["Carrinhos",numero(c.carrinhos)],
                    ["Pedidos",numero(c.pedidos)], ["Conversão",taxa(c.compradores, c.visitantes)], ["Valor",formatarMoeda(c.valor)],
                  ].map(([nome, valor]) => <div key={nome} className="min-w-0">
                    <dt className={nota}>{nome}</dt><dd className="mt-0.5 font-bold wrap-anywhere">{valor}</dd>
                  </div>)}
                </dl>
              </li>
            ))}
          </ul>
        </section>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Tabela titulo="Cliques na loja" colunas={["Ação", "Visitantes", "Cliques"]}
            linhas={m.acoes.map(a => [acoes[a.alvo] ?? "Outros", numero(a.visitantes), numero(a.cliques)])} />
          <Tabela titulo="Produtos no carrinho" colunas={["Produto", "Visitantes", "Adições"]}
            linhas={m.produtos.map(p => [p.nome, numero(p.visitantes), numero(p.adicoes)])} />
        </div>
        <section className={painel}>
          <h2 className={titulo}>Por dia de visita</h2>
          <table className="mt-3 w-full text-right text-sm">
            <caption className="sr-only">Visitas e vendas por dia</caption>
            <thead className="text-xs text-neutro-500 max-sm:sr-only">
              <tr>{["Data", "Visitantes", "Cliques", "Carrinhos", "Pedidos", "Valor"].map(c =>
                <th key={c} scope="col" className="py-2 font-semibold first:text-left">{c}</th>)}</tr>
            </thead>
            <tbody className="max-sm:block">
              {m.dias.map(d => (
                <tr key={d.dia} className="border-t border-border max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-3 max-sm:py-2 max-sm:text-left">
                  <th scope="row" className="py-2 text-left font-semibold whitespace-nowrap">{d.dia.split("-").reverse().join("/")}</th>
                  {[
                    ["Visitantes",numero(d.visitantes)], ["Cliques",numero(d.cliques)], ["Carrinhos",numero(d.carrinhos)],
                    ["Pedidos",numero(d.pedidos)], ["Valor",formatarMoeda(d.valor)],
                  ].map(([label, valor]) => <td key={label} className="py-2">
                    <span className="block text-xs text-neutro-500 sm:hidden">{label}</span>{valor}
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>}
    </div>
  );
}

function Tabela({ titulo: nome, colunas, linhas }: { titulo: string; colunas: string[]; linhas: string[][] }) {
  return (
    <section className={painel}>
      <h2 className={titulo}>{nome}</h2>
      {linhas.length ? (
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={nome}>
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-neutro-500">
              <tr>{colunas.map(c => <th key={c} scope="col" className="py-2 pl-2 font-semibold first:pl-0 first:text-left">{c}</th>)}</tr>
            </thead>
            <tbody>
              {linhas.map(([label, ...valores]) => <tr key={label} className="border-t border-border">
                <th scope="row" className="py-3 text-left font-medium wrap-anywhere">{label}</th>
                {valores.map((v, i) => <td key={colunas[i+1]} className="py-3 pl-2 whitespace-nowrap">{v}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : <p className={`${nota} mt-2`}>Sem registros para os filtros selecionados.</p>}
    </section>
  );
}
