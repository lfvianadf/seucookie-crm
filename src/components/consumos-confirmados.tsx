import { ChevronDown } from "lucide-react";
import { agruparEmbalagens, type ConsumoEmbalagem, type RevisaoEmbalagens } from "@/lib/embalagens";
import { custoEmbalagens } from "@/lib/margem-pedido";
import { formatarMoeda } from "@/lib/formatacao";
import type { UnidadeBase } from "@/lib/types/database";

type Consumo = ConsumoEmbalagem & { unidade_base?: UnidadeBase };

export function ListaConfirmada({ consumos, finalizacao }: { consumos: Consumo[]; finalizacao?: boolean }) {
  if (!consumos.length) return <p className="text-sm">{finalizacao ? "Sem finalização" : "Sem embalagem"}</p>;
  return (
    <ul className="space-y-1 text-sm text-neutro-700">
      {agruparEmbalagens(consumos).map(({ insumo_id, quantidade }) => {
        const itens = consumos.filter(c => c.insumo_id === insumo_id);
        const custo = custoEmbalagens(itens);
        return <li key={insumo_id} className="flex justify-between gap-2">
          <span className="wrap-anywhere">{quantidade.toLocaleString("pt-BR")} {itens[0].unidade_base ?? "×"} {itens[0].nome}</span>
          <span className="shrink-0">{custo == null ? "Pendente" : formatarMoeda(custo)}</span>
        </li>;
      })}
    </ul>
  );
}

export function HistoricoConsumos({ historico, finalizacao }: { historico: RevisaoEmbalagens[]; finalizacao?: boolean }) {
  if (!historico.length) return null;
  return (
    <details className="group text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium text-rosa [&::-webkit-details-marker]:hidden">
        Histórico de {finalizacao ? "finalizações" : "embalagens"} ({historico.length}) <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
      </summary>
      <ol className="divide-y divide-border">
        {historico.map(h => <li key={h.revisao} className="space-y-1 py-2">
          <p className="text-xs font-semibold text-neutro-500">{h.revisao === 1 ? "Confirmação" : "Correção"} · {new Date(h.criado_em).toLocaleString("pt-BR", { timeZone: "America/Fortaleza" })}</p>
          <ListaConfirmada consumos={h.depois} finalizacao={finalizacao} />
        </li>)}
      </ol>
    </details>
  );
}
