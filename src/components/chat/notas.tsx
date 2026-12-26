"use client";

import { IconButton } from "@/components/ui/icon-button";
import { useState } from "react";
import { LockKeyhole, Sparkles } from "lucide-react";
import { chamarChat, diaChat, erroChat, horarioChat } from "@/lib/chat";
import type { Mensagem, NotaAgente } from "@/lib/types/chat";

const rotulos = { interesse: "Interesse", pedido: "Pedido", valor: "Valor citado", pendencia: "A confirmar" };

export function Nota({ nota, data }: { nota: NotaAgente; data?: string }) {
  return <div className="space-y-2.5 rounded-xl border border-border bg-[#fdf8ee] p-3">
    <p className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-neutro-700">
      <span className="flex items-center gap-1"><Sparkles className="size-3.5" /> Agente</span>
      {data && <time dateTime={data}>{diaChat(data).slice(0,5)} · {horarioChat(data)}</time>}
    </p>
    <dl className="space-y-2 text-[13px] leading-relaxed [overflow-wrap:anywhere]">
      {Object.entries(rotulos).map(([chave, titulo]) => {
        const texto = nota[chave as keyof NotaAgente];
        return texto && <div key={chave}>
          <dt className="text-xs font-semibold text-neutro-700">{titulo}</dt>
          <dd>{texto}</dd>
        </div>;
      })}
    </dl>
  </div>;
}

export function NotasInternas({ mensagens, habilitado, atualizar }: {
  mensagens: Mensagem[]; habilitado: boolean; atualizar: () => void;
}) {
  const [gerando, setGerando] = useState(false);
  const [falha, setFalha] = useState("");
  const [atual, ...anteriores] = mensagens.filter(m => m.nota_agente).reverse();
  const ultima = mensagens.findLast(m => !m.apagada_em && !m.via_kanban && ["recebida","enviada","entregue","lida"].includes(m.estado));
  if (!atual && (!habilitado || !ultima)) return null;

  async function gerarNota() {
    if (!ultima || gerando) return;
    setFalha("");
    setGerando(true);
    try {
      await chamarChat({ acao: "gerarNota", conversaId: ultima.conversa_id, mensagemId: ultima.id });
      atualizar();
    } catch (e) {
      setFalha(erroChat(e));
    } finally { setGerando(false); }
  }

  return <section aria-label="Notas internas" className="space-y-2 border-t border-border pt-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold"><LockKeyhole className="size-3.5" />Notas internas</h3>
      {habilitado && ultima && !ultima.nota_agente &&
        <IconButton aria-label={atual ? "Gerar nova nota" : "Resumir conversa"} tone="secondary" loading={gerando} onClick={gerarNota}><Sparkles /></IconButton>}
    </div>
    <p className="text-xs leading-relaxed text-neutro-500">Visível apenas para a equipe.</p>
    {atual?.nota_agente && <Nota nota={atual.nota_agente} data={atual.criada_em} />}
    {falha && <p role="alert" className="text-xs leading-relaxed text-erro-text">{falha}</p>}
    {anteriores.length > 0 && <details className="space-y-2">
      <summary className="min-h-10 cursor-pointer py-2.5 text-xs font-semibold">Notas anteriores ({anteriores.length})</summary>
      {anteriores.map(m => <Nota key={m.id} nota={m.nota_agente!} data={m.criada_em} />)}
    </details>}
  </section>;
}
