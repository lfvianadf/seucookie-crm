import { consultarAutomacoes } from "@/lib/actions/automacoes";
import { Automacoes } from "@/components/automacoes";
import { createClient } from "@/lib/supabase/server";

export default async function AutomacoesPage() {
  const db = await createClient();
  const { data } = await db.from("chat_equipe").select("usuario_id").maybeSingle();
  if (!data) return <p role="alert">Acesso restrito à equipe de atendimento.</p>;
  return <Automacoes {...await consultarAutomacoes()} />;
}
