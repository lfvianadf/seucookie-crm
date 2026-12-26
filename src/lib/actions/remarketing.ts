"use server";

import { FunctionRegion } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { mesmoDestino } from "../../../supabase/functions/chat-whatsapp/whatsapp";

const envio = z.object({
  confirmado: z.literal(true),
  numeroId: z.uuid(),
  chave: z.string().regex(/^55[1-9]\d{9,10}$/),
  referencia: z.uuid(),
  motivo: z.enum(["compra","interesse","fidelidade"]),
  cliente: z.uuid().nullable(),
  faltam: z.number().int().min(1).max(2).nullable(),
  texto: z.string().trim().min(1).max(1000).refine(t => !t.includes("\0")),
}).strict();

export async function enviarRemarketing(dados: z.input<typeof envio>) {
  const validado = envio.safeParse(dados);
  if (!validado.success) return { erro: "Confira a linha, o cliente e a mensagem." };
  const { chave, numeroId, referencia, motivo, texto, cliente, faltam } = validado.data;
  const db = await createClient();
  // O telefone vem da oportunidade atual, sob a sessão e as permissões da equipe.
  const [alvo, linha] = await Promise.all([
    db.from("chat_oportunidades").select("telefone,cliente_id,faltam")
      .eq("chave",chave).eq("referencia",referencia).eq("motivo",motivo).maybeSingle(),
    db.from("chat_numeros").select("id").eq("id",numeroId).eq("estado","conectado").maybeSingle(),
  ]);
  if (alvo.error || linha.error) return { erro: "Não foi possível conferir os dados. Atualize a lista." };
  if (!alvo.data || alvo.data.cliente_id !== cliente || alvo.data.faltam !== faltam)
    return { erro: "Esta oportunidade mudou ou já foi atendida. Atualize a lista." };
  if (!linha.data) return { erro: "A linha selecionada está desconectada." };

  const region = FunctionRegion.SaEast1;
  const { data: chat, error } = await db.functions.invoke<{ id?: string; telefone?: string }>("chat-whatsapp", {
    region, body: { acao: "abrir", numeroId, telefone: alvo.data.telefone },
  });
  if (error || !chat?.id || !chat.telefone || !mesmoDestino(chat.telefone,chave))
    return { erro: "Não consegui confirmar o número no WhatsApp. Nenhuma mensagem foi enviada." };

  const id = crypto.randomUUID();
  const registro = await db.rpc("chat_registrar_abordagem", {
    p_chave: chave, p_referencia: referencia, p_motivo: motivo, p_conversa: chat.id, p_numero: numeroId, p_id: id,
    p_cliente: cliente, p_faltam: faltam,
  });
  if (!registro.data)
    return { erro: "O contato não está mais disponível para este envio. Atualize a lista e confira o Chat." };

  // Uma única chamada síncrona por clique confirmado. Uma resposta ambígua nunca dispara outra tentativa.
  const { data, error: falha } = await db.functions.invoke<{ id?: string; estado?: string }>("chat-whatsapp", {
    region, body: { acao: "enviar", numeroId, conversaId: chat.id, id, texto },
  });
  if (!falha && data?.id === id && data.estado === "falhou")
    return { erro: "O WhatsApp recusou o envio. Confira a conversa antes de tentar novamente." };
  if (falha || data?.id !== id || !["enviada","entregue","lida"].includes(data.estado ?? ""))
    return { erro: "Envio sem confirmação. Confira a conversa no WhatsApp antes de repetir." };
  return { erro: null };
}
