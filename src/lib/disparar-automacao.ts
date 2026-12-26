import "server-only";
import sharp from "sharp";
import { createClient as supabase } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { montarMensagem, type DadosDisparo } from "@/lib/automacoes";
import { cartaoFidelidadeSvg } from "@/lib/cartao-svg";
import { calcularFidelidade } from "@/lib/fidelidade";
import type { Disparo } from "@/lib/types/chat";

type Resultado = Pick<Disparo, "estado" | "erro">;

export async function dispararAutomacao(id: string, chave?: string): Promise<Resultado> {
  // O serviço usa uma chave de um único disparo. A repetição manual usa a sessão do operador.
  const client = chave ? supabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) : await createClient();
  const rota = chave ? "chat-whatsapp/automacao" : "chat-whatsapp";
  const { data, error } = await client.functions.invoke<DadosDisparo | Resultado>(rota, {
    body: { acao: "preparar", id, chave },
  });
  if (error || !data) throw new Error("Não foi possível verificar o disparo.");
  if ("estado" in data) return data;
  if ("erro" in data) throw new Error("Disparo indisponível.");

  const body = new FormData();
  body.set("acao", "disparar");
  body.set("id", id);
  if (chave) body.set("chave", chave);
  body.set("texto", montarMensagem(data));
  if (data.cartao) {
    const svg = cartaoFidelidadeSvg(data.nome, calcularFidelidade(Number(data.saldo)));
    const png = await sharp(Buffer.from(svg)).resize(1800, 1240).png().toBuffer();
    body.set("arquivo", new Blob([new Uint8Array(png)], { type: "image/png" }), "cartao-fidelidade.png");
  }
  const resultado = await client.functions.invoke<Resultado>(rota, { body });
  if (resultado.error || !resultado.data?.estado) throw new Error("Confira o histórico antes de repetir.");
  return resultado.data;
}
