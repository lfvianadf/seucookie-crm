import { createClient } from "@/lib/supabase/server";
import { CentralPendencias } from "@/components/chat/pendencias";

export default async function PendenciasPage() {
  const db = await createClient();
  const { data, error } = await db.from("chat_equipe").select("usuario_id").maybeSingle();
  if (!data) return <p role="alert">{error ? "Não foi possível verificar o acesso." : "Acesso restrito à equipe de atendimento."}</p>;
  return <CentralPendencias />;
}
