"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { COLUNAS_DISPAROS, validarRegra } from "@/lib/automacoes";
import { dispararAutomacao } from "@/lib/disparar-automacao";
import type { Regra } from "@/lib/types/chat";

async function equipe() {
  const db = await createClient();
  const { data } = await db.from("chat_equipe").select("usuario_id,gerencia_integracoes").maybeSingle().throwOnError();
  if (!data) throw new Error("Acesso restrito à equipe de atendimento.");
  return { db, gerencia:data.gerencia_integracoes };
}

export async function consultarAutomacoes(pedidoId?: string) {
  const { db, gerencia } = await equipe();
  let historico = db.from("chat_disparos").select(COLUNAS_DISPAROS).order("criado_em", { ascending: false }).limit(50);
  if (pedidoId) historico = historico.eq("pedido_id", z.uuid().parse(pedidoId));
  const [regras, numeros, disparos, destinos] = await Promise.all([
    db.from("chat_automacoes").select("*").order("criada_em").throwOnError(),
    db.from("chat_numeros").select("id,nome,telefone,estado").order("nome").throwOnError(),
    historico.throwOnError(),
    db.from("chat_destinos_internos").select("id,nome,telefone").order("nome").throwOnError(),
  ]);
  return { gerencia, destinos: destinos.data, regras: regras.data, numeros: numeros.data, disparos: disparos.data };
}

export async function salvarAutomacao(dados: Regra, id?: string) {
  const { db } = await equipe();
  const regra = z.object({
    nome: z.string().trim().min(1).max(80),
    etapa: z.enum(["novo","em_producao","pronto","saiu_entrega","entregue","cancelado"]),
    origem: z.enum(["site","manual","ifood","whatsapp"]).nullable(),
    numero_id: z.uuid().nullable(),
    ao_criar: z.boolean(),
    mensagem: z.string().trim().min(1).max(1000).nullable(),
    mensagem_interna: z.string().trim().min(1).max(1000).nullable(),
    aviso_interno: z.string().trim().min(1).max(1000).nullable(),
    destino_id: z.uuid().nullable(),
    posicoes: z.partialRecord(z.enum(["gatilho","cliente","aviso","equipe"]),z.object({
      x:z.number().int().min(0).max(1800), y:z.number().int().min(0).max(1400),
    }).strict()).optional(),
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
  const { db } = await equipe();
  const { data, error } = await db.from("chat_automacoes")
    .update({ ativa: z.boolean().parse(ativa) }).eq("id", z.uuid().parse(id)).select().single();
  if (error) throw new Error("Confira se a regra existe e se o número escolhido está conectado.");
  revalidatePath("/automacoes");
  return data;
}

export async function excluirAutomacao(id: string) {
  const { db } = await equipe();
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

export async function autorizarDestino(nome: string, telefone: string) {
  const { db, gerencia } = await equipe();
  if (!gerencia) throw new Error("Somente a administração pode autorizar números internos.");
  const destino = { nome:z.string().trim().min(1).max(60).parse(nome), telefone:z.string().regex(/^55[1-9]\d{9,10}$/).parse(telefone) };
  const { data } = await db.from("chat_destinos_internos").insert(destino).select().single().throwOnError();
  revalidatePath("/automacoes");
  return data;
}

export async function removerDestino(id: string) {
  const { db, gerencia } = await equipe();
  if (!gerencia) throw new Error("Somente a administração pode remover números internos.");
  await db.from("chat_destinos_internos").delete().eq("id",z.uuid().parse(id)).select("id").single().throwOnError();
  revalidatePath("/automacoes");
}
