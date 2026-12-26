import { createClient } from "@/lib/supabase/server";
import { Chat } from "@/components/chat/chat";
import { z } from "zod";

export default async function ChatPage({ searchParams }: {
  searchParams: Promise<{ conversa?: string; cliente?: string }>;
}) {
  const [params, db] = await Promise.all([searchParams, createClient()]);
  const cliente = z.uuid().safeParse(params.cliente).data;
  const conversa = z.uuid().safeParse(params.conversa).data;
  const [config, numeros, atalhos, recente] = await Promise.all([
    db.from("chat_agente").select("*").maybeSingle(),
    db.from("chat_numeros").select("id,nome,estado,telefone").order("nome"),
    db.from("chat_atalhos").select("*").order("codigo"),
    cliente && !conversa ? db.from("chat_caixa").select("id").eq("cliente_id", cliente)
      .order("atividade", { ascending: false }).limit(1).maybeSingle() : null,
  ]);
  if (!config.data || !numeros.data || !atalhos.data || recente?.error)
    return <p role="alert">{[config, numeros, atalhos, recente].some(r => r?.error)
      ? "Não foi possível abrir o chat." : "Acesso restrito à equipe de atendimento."}</p>;
  const inicial = conversa ?? recente?.data?.id;
  return <Chat key={inicial ?? cliente ?? "inicio"} config={config.data} numeros={numeros.data}
    atalhos={atalhos.data} conversaInicial={inicial} clienteInicial={cliente} />;
}
