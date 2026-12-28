import { Operacional } from "@/components/operacional";
import { todas } from "@/lib/supabase/todas";
import { createClient } from "@/lib/supabase/server";

export default async function LayoutOperacional({ children }: { children: React.ReactNode }) {
  const db = await createClient();
  const [{ data: insumos }, { data: receitas }, { data: produtos }, producoes] = await Promise.all([
    db.from("insumos").select("id,nome,unidade_base,categoria,estoque_atual,custo_medio_por_unidade,arquivado").order("nome").throwOnError(),
    db.from("receitas").select("id,nome,rendimento_cookies,receita_insumos(receita_id,insumo_id,quantidade,etapa)").order("nome").throwOnError(),
    db.from("produtos").select("id,nome,receita_id,foto_url,arquivado,tipo_produto").order("nome").throwOnError(),
    todas(db.from("producoes").select("id,produto_id,receita_id,data,quantidade_produzida").order("data", { ascending: false }).order("id")),
  ]);

  return (
    <Operacional insumos={insumos} receitas={receitas} produtos={produtos} producoes={producoes}>
      {children}
    </Operacional>
  );
}
