"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { COLUNAS_DISPAROS, validarRegra } from "@/lib/automacoes";
import { dispararAutomacao } from "@/lib/disparar-automacao";
import type { Regra } from "@/lib/types/chat";

async function equipe() {
  const db = await createClient();
  const { data } = await db.from("chat_equipe").select("usuario_id").maybeSingle().throwOnError();
  if (!data) throw new Error("Acesso restrito à equipe de atendimento.");
  return db;
}

export async function consultarAutomacoes(pedidoId?: string) {
  const db = await equipe();
  let historico = db.from("chat_disparos").select(COLUNAS_DISPAROS).order("criado_em", { ascending: false }).limit(50);
  if (pedidoId) historico = historico.eq("pedido_id", z.uuid().parse(pedidoId));
  const [regras, numeros, disparos] = await Promise.all([
    db.from("chat_automacoes").select("*").order("criada_em").throwOnError(),
    db.from("chat_numeros").select("id,nome,telefone,estado").order("nome").throwOnError(),
    historico.throwOnError(),
  ]);
  return { regras: regras.data, numeros: numeros.data, disparos: disparos.data };
}

export async function salvarAutomacao(dados: Regra, id?: string) {
  const db = await equipe();
  const regra = z.object({
    nome: z.string().trim().min(1).max(80),
    etapa: z.enum(["novo","em_producao","pronto","saiu_entrega","entregue","cancelado"]),
    origem: z.enum(["site","manual","ifood","whatsapp"]).nullable(),
    numero_id: z.uuid().nullable(),
    mensagem: z.string().trim().min(1).max(1000),
    cartao: z.boolean(),
    ativa: z.boolean(),
  }).strict().parse(dados);
  const erro = validarRegra(regra);
  if (erro) throw new Error(erro);
  const tabela = db.from("chat_automacoes");
  const query = id ? tabela.update(regra).eq("id", z.uuid().parse(id)) : tabela.insert(regra);
  const { data } = await query.select().single().throwOnError();
  revalidatePath("/automacoes");
  return data;
}

export async function ativarAutomacao(id: string, ativa: boolean) {
  const db = await equipe();
  const { data, error } = await db.from("chat_automacoes")
    .update({ ativa: z.boolean().parse(ativa) }).eq("id", z.uuid().parse(id)).select().single();
  if (error) throw new Error("Confira se a regra existe e se o número escolhido está conectado.");
  revalidatePath("/automacoes");
  return data;
}

export async function excluirAutomacao(id: string) {
  const db = await equipe();
  const { data } = await db.from("chat_automacoes").delete().eq("id", z.uuid().parse(id))
    .eq("ativa", false).select("id").maybeSingle().throwOnError();
  if (!data) throw new Error("Confira o identificador e pause a regra antes de excluir.");
  revalidatePath("/automacoes");
  return data;
}

export async function repetirDisparo(id: string) {
  await equipe();
  const retorno = await dispararAutomacao(z.uuid().parse(id));
  revalidatePath("/automacoes");
  return retorno;
}
