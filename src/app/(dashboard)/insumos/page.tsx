import Link from "next/link";
import { Plus, Receipt } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { InsumoModal } from "@/components/insumo-modal";
import { InsumosLista } from "@/components/insumos-lista";
import { Button } from "@/components/ui/button";
import { CabecalhoOperacional } from "@/components/cabecalho-operacional";

export default async function InsumosPage() {
  const supabase = await createClient();
  const { data: insumos } = await supabase.from("insumos")
    .select("id, nome, categoria, unidade_base, estoque_atual, custo_medio_por_unidade, arquivado")
    .order("nome").throwOnError();

  return (
    <div className="mx-auto max-w-6xl">
      <CabecalhoOperacional aba="Insumos" action={
        <>
          <Link href="/insumos/notas" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border-strong bg-white px-3 text-sm font-medium transition-colors hover:bg-berinjela-50">
            <Receipt className="size-4" />Notas fiscais
          </Link>
          <InsumoModal trigger={<Button className="w-full sm:w-auto"><Plus className="size-4" />Novo insumo</Button>} />
        </>
      } />
      <InsumosLista insumos={insumos} />
    </div>
  );
}
