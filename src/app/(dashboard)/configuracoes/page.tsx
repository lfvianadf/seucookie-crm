import Link from "next/link";
import { BookOpen, Bot, MessagesSquare, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { NumerosWhatsApp } from "@/components/chat/numeros";
import { ConfigurarAgente, PreferenciasChat, BasesConhecimento } from "@/components/chat/configuracao";
import { GerenciarAtalhos } from "@/components/chat/atalhos";
import type { Integracoes } from "@/lib/chat";

const abas = [
  { id: "whatsapp", titulo: "WhatsApp", icon: Smartphone },
  { id: "agente", titulo: "Agente", icon: Bot },
  { id: "bases", titulo: "Bases de conhecimento", icon: BookOpen },
  { id: "chat", titulo: "Chat", icon: MessagesSquare },
];

export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba } = await searchParams;
  const ativa = abas.find((a) => a.id === aba)?.id ?? "whatsapp";
  const db = await createClient();
  const { data: config, error } = await db.from("chat_agente").select("*").maybeSingle();
  if (!config) return <p role="alert">{error ? "Configurações indisponíveis." : "Acesso restrito à equipe de atendimento."}</p>;

  const [numeros, bases, integracoes, atalhos] = await Promise.all([
    ativa === "whatsapp" ? db.from("chat_numeros").select("id,nome,estado,telefone,credencial_removida").order("nome").throwOnError() : null,
    ativa === "bases" ? db.from("chat_bases").select("*").order("titulo").throwOnError() : null,
    ["agente","whatsapp"].includes(ativa) ? db.functions.invoke<Integracoes>("chat-whatsapp", { body: { acao: "configuracao" } }) : null,
    ativa === "chat" ? db.from("chat_atalhos").select("*").order("codigo").throwOnError() : null,
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Configurações" action={
        <Link href="/chat" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border-strong bg-white px-4 text-sm font-medium hover:bg-berinjela-50">
          <MessagesSquare className="size-4" /> Abrir chat
        </Link>
      } />
      <nav aria-label="Configurações de atendimento" className="mb-6 grid grid-cols-2 gap-1.5 max-md:rounded-2xl max-md:bg-berinjela-100/50 max-md:p-1.5 md:flex md:flex-wrap md:gap-x-6 md:border-b md:border-border-strong">
        {abas.map(({ id, titulo, icon: Icon }) => (
          <Link key={id} href={`/configuracoes?aba=${id}`} aria-current={id === ativa ? "page" : undefined}
            prefetch={false} className="inline-flex min-h-12 items-center justify-center gap-2 px-2 py-2 text-center text-[13px] font-medium text-neutro-500 transition-colors hover:text-berinjela aria-[current=page]:font-bold aria-[current=page]:text-berinjela max-md:rounded-xl max-md:aria-[current=page]:bg-white max-md:aria-[current=page]:shadow-sm md:-mb-px md:border-b-[3px] md:border-transparent md:px-1 md:text-[15px] md:aria-[current=page]:border-rosa">
            <Icon className="size-[18px] shrink-0" /> {titulo}
          </Link>
        ))}
      </nav>
      {integracoes?.error && <p role="alert" className="mb-4 text-sm text-erro-text">Não foi possível consultar as credenciais. Atualize a página para tentar novamente.</p>}
      {numeros && <NumerosWhatsApp iniciais={numeros.data} criacaoDireta={!!integracoes?.data?.criacaoDireta} gerencia={!!integracoes?.data?.gerencia} />}
      {ativa === "agente" && <ConfigurarAgente config={config} integracoes={integracoes?.data ?? null} />}
      {bases && <BasesConhecimento bases={bases.data} />}
      {atalhos && <div className="grid items-start gap-5 lg:grid-cols-2">
        <PreferenciasChat config={config} />
        <div className="min-w-0 rounded-xl border border-border bg-white p-4 sm:p-6"><GerenciarAtalhos atalhos={atalhos.data} /></div>
      </div>}
    </div>
  );
}
