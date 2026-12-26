"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Send, MessagesSquare } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { Textarea } from "@/components/ui/field";
import { chamarChat, erroChat } from "@/lib/chat";
import type { NotaAgente } from "@/lib/types/chat";
import { Nota } from "./notas";

type Trecho = { autor: "cliente" | "loja"; texto: string };
type Resposta = { sugestao: string; decisao?: string; simulouPedido?: boolean; nota?: NotaAgente };

export function Simulador({ disponivel, salvando }: { disponivel?: boolean; salvando: boolean }) {
  const [historico, mostrar] = useState<Trecho[]>([]);
  const [mensagem, escrever] = useState("");
  const [ultima, concluir] = useState<Resposta>();
  const [ocupado, ocupar] = useState(false);
  const [erro, avisar] = useState("");
  const lista = useRef<HTMLDivElement>(null);

  const encerrou = ultima && (ultima.simulouPedido || ultima.decisao !== "continuar");
  const podeEnviar = mensagem.trim() && disponivel && !ocupado && !salvando && !encerrou;

  useEffect(() => {
    if (lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [historico, ocupado]);
  function reiniciar() {
    mostrar([]);
    concluir(undefined);
    escrever("");
    avisar("");
  }
  async function enviar() {
    if (!podeEnviar) return;
    const texto = mensagem.trim();
    const anterior = historico;
    const conversa: Trecho[] = [...anterior, { autor:"cliente", texto }];
    ocupar(true);
    avisar("");
    mostrar(conversa);
    escrever("");
    try {
      const r = await chamarChat<Resposta>({ acao:"sugerir", teste:texto, historicoTeste:anterior.slice(-22) });
      mostrar([...conversa, { autor:"loja", texto:r.sugestao }]);
      if (r.simulouPedido && ultima?.nota) {
        const pendencia = r.decisao === "pedido" ? "Gerar e enviar o link de pagamento por cartão." : "Conferir o Pix no extrato.";
        r.nota = { ...ultima.nota, pendencia };
      }
      concluir(r);
    } catch (e) {
      avisar(erroChat(e));
      mostrar(anterior);
      escrever(texto);
    } finally { ocupar(false); }
  }

  return <aside aria-label="Simulador do agente" className="min-w-0 overflow-hidden rounded-2xl border border-border bg-white ">
    <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold"><MessagesSquare className="size-[18px] text-rosa" /> Testar atendimento</h2>
        <p className="mt-1 text-xs leading-relaxed text-neutro-500">Usa o que está salvo. Não envia WhatsApp nem cria pedidos.</p>
      </div>
      {!encerrou && <IconButton aria-label="Reiniciar teste" disabled={!historico.length || ocupado} onClick={reiniciar}><RotateCcw /></IconButton>}
    </div>
    <div ref={lista} role="log" aria-label="Conversa de teste" aria-live="polite" className="flex h-[clamp(15rem,38dvh,27rem)] flex-col gap-3 overflow-y-auto overscroll-contain bg-neutro-50 p-4">
      {!historico.length && <div className="my-auto">
        <p className="mb-3 text-sm font-semibold">Comece com uma pergunta</p>
        {["Quero 2 de Nutella", "Quais sabores tem hoje?", "Como funciona a entrega?"].map(exemplo =>
          <button type="button" key={exemplo} disabled={!disponivel} onClick={() => { escrever(exemplo); document.getElementById("mensagem-teste")?.focus(); }}
            className="mb-2 block min-h-10 cursor-pointer rounded-xl border border-border bg-white px-3 py-2 text-left text-sm transition-colors hover:border-rosa hover:text-rosa disabled:opacity-50">{exemplo}</button>)}
      </div>}
      {historico.map((m,i) => <div key={i} className={`max-w-[92%] shrink-0 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] ${m.autor === "loja" ? "self-start rounded-bl-sm border border-border bg-white" : "self-end rounded-br-sm bg-berinjela text-white"}`}>
        <span className="sr-only">{m.autor === "loja" ? "Agente" : "Você"}</span>{m.texto}
      </div>)}
      {ocupado && <p className="shrink-0 text-xs text-neutro-500">Preparando resposta…</p>}
    </div>
    <div className="space-y-3 border-t border-border p-4">
      {disponivel === false && <p className="text-sm text-atencao-text">Configure a chave da OpenAI para testar.</p>}
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      {encerrou ? <div role="status" className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{ultima.simulouPedido ? "Simulação concluída" : "A equipe assumiria agora"}</span>
        <IconButton aria-label="Novo teste" tone="secondary" onClick={reiniciar}><RotateCcw /></IconButton>
      </div> : <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); void enviar(); }}>
        <Textarea id="mensagem-teste" aria-label="Mensagem de teste" rows={2} maxLength={1200} value={mensagem}
          onChange={e => escrever(e.target.value)} placeholder="Escreva como cliente…"
          disabled={!disponivel || ocupado} className="resize-none" onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(); }
          }} />
        <IconButton type="submit" tone="primary" size="toque" disabled={!podeEnviar} loading={ocupado} aria-label="Enviar mensagem de teste"><Send /></IconButton>
      </form>}
      {ultima?.nota && !ocupado && <details className="border-t border-border pt-3 text-xs">
        <summary className="min-h-8 cursor-pointer font-semibold">Nota interna da equipe</summary>
        <Nota nota={ultima.nota} />
      </details>}
    </div>
  </aside>;
}
