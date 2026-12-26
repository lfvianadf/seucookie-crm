import { Boxes, Calculator, Pencil, Plus, Wallet, Wrench } from "lucide-react";
import { CustoMensalModal } from "@/components/custo-mensal-modal";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";
import { mesAtual, rotuloMes } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/formatacao";
import { resumirMaquinario, valorCompraCentavos } from "@/lib/maquinario";
import { createClient } from "@/lib/supabase/server";

export default async function MaquinarioPage() {
  const supabase = await createClient();
  const compras = [];
  // O inventário e a média incluem também as compras além da primeira página da API.
  const porPagina = 500;
  for (let inicio = 0; ; inicio += porPagina) {
    const { data } = await supabase.from("custos_mensais")
      .select("id, descricao, valor, competencia, tipo, parcelas, unidades_maquinario")
      .not("unidades_maquinario", "is", null)
      .order("competencia", { ascending: false }).order("id")
      .range(inicio, inicio + porPagina - 1)
      .throwOnError();
    for (const compra of data) {
      if (compra.unidades_maquinario !== null) {
        compras.push({ ...compra, unidades_maquinario: compra.unidades_maquinario });
      }
    }
    if (data.length < porPagina) break;
  }
  const { total, unidades, media } = resumirMaquinario(compras);

  return (
    <div>
      <PageHeader title="Maquinário" description="Patrimônio pelo valor de compra dos equipamentos."
        action={<CustoMensalModal mes={mesAtual()} maquinario trigger={
          <Button><Plus className="size-4" /> Cadastrar equipamento</Button>
        } />} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatTile label="Patrimônio total" value={formatarMoeda(total)} icon={Wallet} tone="destaque" />
        <StatTile label="Equipamentos" value={String(unidades)} icon={Boxes} />
        <StatTile label="Valor médio por unidade" value={unidades ? formatarMoeda(media) : "—"} icon={Calculator} />
      </div>
      <h2 className="mb-4 text-lg font-bold tracking-[-0.03em] text-berinjela">Equipamentos cadastrados</h2>
      {compras.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-white shadow-sm">
          {compras.map((compra) => (
            <li key={compra.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-4 sm:px-5">
              <div className="min-w-0 grow basis-40">
                <p className="mb-1 text-[15px] font-semibold wrap-anywhere text-berinjela">{compra.descricao}</p>
                <p className="text-xs text-neutro-500">{rotuloMes(compra.competencia.slice(0, 7))} · {compra.unidades_maquinario} un.</p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-sm font-semibold tabular-nums text-berinjela">{formatarMoeda(valorCompraCentavos(compra) / 100)}</p>
                <p className="text-xs text-neutro-500">{compra.parcelas ? `${compra.parcelas} × ${formatarMoeda(compra.valor)}` : "À vista"}</p>
              </div>
              <CustoMensalModal mes={compra.competencia.slice(0, 7)} custoExistente={compra} maquinario trigger={
                <IconButton size="toque" aria-label={`Editar ${compra.descricao}`}><Pencil className="size-4" /></IconButton>
              } />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={Wrench} title="Nenhum equipamento cadastrado." />
      )}
    </div>
  );
}
