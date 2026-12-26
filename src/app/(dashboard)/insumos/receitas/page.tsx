import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ReceitaModal } from "@/components/receita-modal";
import { ReceitasLista } from "@/components/receita-card";
import { Button } from "@/components/ui/button";
import { CabecalhoOperacional } from "@/components/cabecalho-operacional";
import { calcularCustoReceita } from "@/lib/receita-custo";

export default async function ReceitasPage() {
  const supabase = await createClient();
  const [{ data: receitas }, { data: ingredientes }, { data: insumos }] = await Promise.all([
    supabase.from("receitas").select("id, nome, rendimento_cookies, produtos(foto_url)").order("nome").throwOnError(),
    supabase.from("receita_insumos").select("receita_id, insumo_id, quantidade").throwOnError(),
    supabase.from("insumos").select("id, nome, unidade_base, categoria, estoque_atual, custo_medio_por_unidade").order("nome").throwOnError(),
  ]);

  const fichas = receitas.map(({ produtos, ...receita }) => {
    const itens = ingredientes.filter(i => i.receita_id === receita.id);
    return {
      ...receita,
      ...calcularCustoReceita(receita, itens, insumos),
      foto: produtos.find(p => p.foto_url)?.foto_url ?? null,
      itens: itens.map(({ insumo_id, quantidade }) => ({ insumo_id, quantidade })),
    };
  });

  return (
    <div className="mx-auto max-w-6xl">
      <CabecalhoOperacional aba="Receitas" action={
        <ReceitaModal insumos={insumos} trigger={<Button><Plus className="size-4" />Nova receita</Button>} />
      } />
      <ReceitasLista receitas={fichas} insumos={insumos} />
    </div>
  );
}
