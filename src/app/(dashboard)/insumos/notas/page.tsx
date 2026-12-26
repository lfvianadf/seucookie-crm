import Link from "next/link";
import { Receipt, ChevronRight, Clock, CheckCircle2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ModalNotas } from "@/components/modal-notas";
import { formatarMoeda } from "@/lib/formatacao";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { NOTA_STATUS_LABEL, NOTA_STATUS_TONE } from "@/lib/nota-status";
import type { NotaFiscalStatus } from "@/lib/types/database";

const STATUS_ICON: Record<NotaFiscalStatus, typeof Clock> = {
  processando: Clock,
  aguardando_validacao: Clock,
  confirmada: CheckCircle2,
};

export default async function NotasFiscaisPage() {
  const supabase = await createClient();
  const { data: notas } = await supabase
    .from("notas_fiscais")
    .select("*")
    .order("created_at", { ascending: false }).throwOnError();

  return (
    <ModalNotas titulo="Notas fiscais" lista>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutro-500">{notas.length} {notas.length === 1 ? "nota registrada" : "notas registradas"}</p>
        <Link href="/insumos/notas/nova" prefetch={false} scroll={false} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rosa px-4 text-sm font-semibold text-white transition-colors hover:bg-rosa-hover">
          <Plus className="size-4" />Nova nota
        </Link>
      </div>
      {notas.length ? (
        <div className="overflow-hidden rounded-xl border border-border bg-white">
          {notas.map((nota, i) => {
            const StatusIcon = STATUS_ICON[nota.status];
            return (
              <Link
                key={nota.id}
                href={`/insumos/notas/${nota.id}`} scroll={false} prefetch={false}
                className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-4 transition-colors duration-150 hover:bg-berinjela-50/60 ${
                  i > 0 ? "border-t border-border" : ""
                }`}
              >
                <div className="hidden size-10 sm:flex items-center justify-center rounded-full bg-berinjela-50 text-neutro-500">
                  <Receipt className="h-4.5 w-4.5" strokeWidth={1.75} />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-berinjela">
                    {new Date(nota.data_compra).toLocaleDateString("pt-BR", {
                      day: "2-digit", timeZone: "UTC",
                      month: "long",
                      year: "numeric",
                    })}
                  </p>
                  <p className="text-xs text-neutro-500">
                    {formatarMoeda(nota.valor_total)}
                  </p>
                </div>

                <Badge tone={NOTA_STATUS_TONE[nota.status]} className="justify-self-start">
                  <StatusIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {NOTA_STATUS_LABEL[nota.status]}
                </Badge>

                <ChevronRight
                  className="size-4 text-neutro-500 max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1"
                  strokeWidth={1.75}
                />
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Receipt}
          title="Nenhuma nota enviada ainda."
        />
      )}
    </ModalNotas>
  );
}
