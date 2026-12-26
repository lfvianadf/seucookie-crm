import { createClient } from "@/lib/supabase/server";
import { ProducaoModal } from "@/components/producao-modal";
import { ProducoesLista } from "@/components/producoes-lista";
import { CabecalhoOperacional } from "@/components/cabecalho-operacional";

export default async function ProducaoPage() {
  const supabase = await createClient();
  const [{ data: producoes }, { data: receitas }, { data: produtos }] = await Promise.all([
    supabase.from("producoes").select("*, receitas(nome), produtos(nome, foto_url)")
      .order("data", { ascending: false }).throwOnError(),
    supabase.from("receitas").select("id, nome, rendimento_cookies").order("nome").throwOnError(),
    supabase.from("produtos").select("id, nome, receita_id").order("nome").throwOnError(),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <CabecalhoOperacional aba="Produções" action={<ProducaoModal receitas={receitas} produtos={produtos} />} />
      <ProducoesLista producoes={producoes} receitas={receitas} produtos={produtos} />
    </div>
  );
}
