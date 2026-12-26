import { MessagesSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { IconLink } from "@/components/ui/icon-button";
import { Configuracoes } from "@/components/chat/configuracoes";

export default async function ConfiguracoesPage() {
  const db = await createClient();
  const [config, numeros, bases, atalhos] = await Promise.all([
    db.from("chat_agente").select("*").maybeSingle(),
    db.from("chat_numeros").select("id,nome,estado,telefone,credencial_removida").order("nome"),
    db.from("chat_bases").select("*").order("titulo"),
    db.from("chat_atalhos").select("*").order("codigo"),
  ]);
  if (!config.data || !numeros.data || !bases.data || !atalhos.data)
    return <p role="alert">{[config, numeros, bases, atalhos].some(r => r.error)
      ? "Configurações indisponíveis." : "Acesso restrito à equipe de atendimento."}</p>;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Configurações" action={
        <IconLink href="/chat" aria-label="Abrir chat" tone="secondary" size="toque"><MessagesSquare /></IconLink>
      } />
      <Configuracoes config={config.data} numeros={numeros.data} bases={bases.data} atalhos={atalhos.data} />
    </div>
  );
}
