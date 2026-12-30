"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bell, ChartNoAxesCombined, BookOpen, Bot, MessagesSquare, Smartphone } from "lucide-react";
import { Notificacoes } from "../notificacoes";
import { chamarChat, type Integracoes } from "@/lib/chat";
import type { Atalho, BaseConhecimento, Configuracao, Numero } from "@/lib/types/chat";
import { NumerosWhatsApp } from "./numeros";
import { ConfigurarAgente, PreferenciasChat, BasesConhecimento } from "./configuracao";
import { Indicadores } from "./indicadores";
import { GerenciarAtalhos } from "./atalhos";

const abas = [
  { id: "whatsapp", titulo: "WhatsApp", icon: Smartphone },
  { id: "agente", titulo: "Agente", icon: Bot },
  { id: "bases", titulo: "Bases de conhecimento", icon: BookOpen },
  { id: "chat", titulo: "Chat", icon: MessagesSquare },
  { id: "notificacoes", titulo: "Notificações", icon: Bell },
  { id: "indicadores", titulo: "Indicadores", icon: ChartNoAxesCombined },
];

export function Configuracoes({ config, numeros, bases, atalhos }: {
  config: Configuracao; numeros: (Numero & { credencial_removida: boolean })[];
  bases: BaseConhecimento[]; atalhos: Atalho[];
}) {
  const busca = useSearchParams();
  const ativa = abas.find(a => a.id === busca.get("aba"))?.id ?? "whatsapp";
  const [integracoes, setIntegracoes] = useState<Integracoes | null>(null);
  const [falha, setFalha] = useState(false);
  const [tentativa, tentar] = useState(0);
  const verificar = (ativa === "whatsapp" || ativa === "agente") && !integracoes;
  useEffect(() => {
    if (!verificar) return;
    let atual = true;
    chamarChat<Integracoes>({ acao:"configuracao", comPix:true })
      .then(r => { if (atual) setIntegracoes(r); })
      .catch(() => { if (atual) setFalha(true); });
    return () => { atual = false; };
  }, [tentativa,verificar]);
  function mudar(id: string) {
    if (id !== ativa) window.history.pushState(null, "", "?aba=" + id);
  }
  return <>
    <nav aria-label="Configurações de atendimento" className="mb-5 grid grid-cols-2 gap-1.5 md:grid-cols-3 max-lg:rounded-2xl max-lg:bg-berinjela-100/50 max-lg:p-1.5 lg:flex lg:flex-wrap lg:gap-x-6 lg:border-b lg:border-border-strong">
      {abas.map(({ id, titulo, icon: Icon }) => (
        <a key={id} href={`?aba=${id}`} aria-current={id === ativa ? "page" : undefined}
          onClick={e => {
            if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            mudar(id);
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 px-2 py-2 text-center text-[13px] font-medium text-neutro-500 transition-colors hover:text-berinjela aria-[current=page]:font-bold aria-[current=page]:text-berinjela max-lg:rounded-xl max-lg:aria-[current=page]:bg-white max-lg:aria-[current=page]:shadow-sm md:text-[15px] lg:-mb-px lg:border-b-[3px] lg:border-transparent lg:px-1 lg:aria-[current=page]:border-rosa">
          <Icon className="size-[18px] shrink-0" /> {titulo}
        </a>
      ))}
    </nav>
    {falha && ["agente","whatsapp"].includes(ativa) && <p role="alert" className="mb-4 text-sm text-erro-text">
      Não foi possível verificar as integrações. <button type="button" className="cursor-pointer font-semibold underline"
        onClick={() => { setFalha(false); tentar(n => n+1); }}>Tentar novamente</button></p>}
    {ativa === "whatsapp" && (integracoes || falha
      ? <NumerosWhatsApp iniciais={numeros} criacaoDireta={!!integracoes?.criacaoDireta} gerencia={!!integracoes?.gerencia} />
      : <p role="status" className="text-sm text-neutro-500">Verificando a conexão do WhatsApp…</p>)}
    <div hidden={ativa !== "agente"}>
      <ConfigurarAgente config={config} visivel={ativa === "agente"} integracoes={integracoes} atualizarIntegracoes={setIntegracoes}
        bases={() => mudar("bases")} />
    </div>
    {ativa === "notificacoes" && <Notificacoes />}
    {ativa === "indicadores" && <Indicadores />}
    {ativa === "bases" && <BasesConhecimento bases={bases} />}
    <div hidden={ativa !== "chat"}>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <PreferenciasChat config={config} />
        <div className="min-w-0 rounded-xl border border-border bg-white p-4 sm:p-6"><GerenciarAtalhos atalhos={atalhos} /></div>
      </div>
    </div>
  </>;
}
