import { createClient } from "@/lib/supabase/server";
import { Chat } from "@/components/chat/chat";
import { z } from "zod";

export default async function ChatPage({ searchParams }: {
  searchParams: Promise<{ conversa?: string; cliente?: string }>;
}) {
  const params = await searchParams;
  const db = await createClient();
  const { data: config, error } = await db.from("chat_agente").select("*").maybeSingle();
  if (!config) return <p role="alert">{error ? "Não foi possível abrir o chat." : "Acesso restrito à equipe de atendimento."}</p>;
  const cliente = z.uuid().safeParse(params.cliente).data;
  let conversa = z.uuid().safeParse(params.conversa).data;
  if (cliente && !conversa) {
    const { data } = await db.from("chat_caixa").select("id").eq("cliente_id", cliente)
      .order("atividade", { ascending: false }).limit(1).maybeSingle();
    conversa = data?.id;
  }
  const [numeros, atalhos] = await Promise.all([
    db.from("chat_numeros").select("id,nome,estado,telefone").order("nome").throwOnError(),
    db.from("chat_atalhos").select("*").order("codigo").throwOnError(),
  ]);
  return <Chat key={conversa ?? cliente ?? "inicio"} config={config} numeros={numeros.data} atalhos={atalhos.data} conversaInicial={conversa} clienteInicial={cliente} />;
}
