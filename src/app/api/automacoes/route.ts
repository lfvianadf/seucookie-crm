import { z } from "zod";
import { dispararAutomacao } from "@/lib/disparar-automacao";

export const runtime = "nodejs";
export const maxDuration = 60;

const evento = z.object({ id: z.uuid(), chave: z.uuid() }).strict();

export async function POST(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > 512) return new Response(null, { status: 400 });
  let tamanho = 0;
  const corpo = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(parte, controle) {
      tamanho += parte.length;
      if (tamanho > 512) controle.error();
      else controle.enqueue(parte);
    },
  }));
  const resultado = evento.safeParse(await new Response(corpo).json().catch(() => null));
  if (!resultado.success) return new Response(null, { status: 400 });
  try {
    await dispararAutomacao(resultado.data.id, resultado.data.chave);
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 403 });
  }
}
