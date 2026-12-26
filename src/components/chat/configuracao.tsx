"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Bot, Cookie, ClipboardList, MapPin, Pause, Pencil, Play, Plus, Save, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { erroChat, type Integracoes } from "@/lib/chat";
import type { BaseConhecimento, Configuracao } from "@/lib/types/chat";
import { Modal } from "@/components/modal";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { ConexoesAgente } from "./conexoes-agente";
import { Simulador } from "./simulador";

const painel = "space-y-5 rounded-xl border border-border bg-white p-4 sm:p-6";
const niveisGPT = [
  { nivel: "Econômico", uso: "Para perguntas simples e frequentes.", modelos: { "gpt-6-luna": "GPT-6 Luna", "gpt-5.4-nano": "GPT-5.4 nano" } },
  { nivel: "Equilibrado", uso: "Para o dia a dia de vendas e dúvidas sobre o cardápio.", modelos: { "gpt-5.4-mini": "GPT-5.4 mini", "gpt-6.1-terra": "GPT-6.1 Terra" } },
  { nivel: "Avançado", uso: "Para pedidos com vários detalhes e regras de atendimento.", modelos: { "gpt-6.2-sol": "GPT-6.2 Sol", "gpt-5.4": "GPT-5.4" } },
  { nivel: "Máximo", uso: "Para situações complexas. Pode custar mais por resposta.", modelos: { "gpt-6.3-astra": "GPT-6.3 Astra" } },
];

function Opcao({ nome, titulo, detalhe, marcada }: { nome: string; titulo: string; detalhe: string; marcada: boolean }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{titulo}</span>
        <span className="mt-1 block text-xs leading-relaxed text-neutro-500">{detalhe}</span>
      </span>
      <input type="checkbox" name={nome} defaultChecked={marcada} className="mt-1 size-5 shrink-0 cursor-pointer accent-berinjela" />
    </label>
  );
}

export function useSalvar() {
  const router = useRouter();
  const toast = useToast();
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  async function salvar(acao: () => Promise<void>, mensagem = "Configuração salva.") {
    setSalvando(true);
    setErro("");
    try {
      await acao();
      toast(mensagem);
      router.refresh();
    } catch (e) {
      setErro(erroChat(e));
    } finally {
      setSalvando(false);
    }
  }
  return { salvando, salvar, erro, setErro };
}

async function atualizar(dados: Partial<Configuracao>) {
  await createClient().from("chat_agente").update(dados).eq("id", true).select("id").single().throwOnError();
}

export function PreferenciasChat({ config, compacto = false }: { config: Configuracao; compacto?: boolean }) {
  const { salvar, salvando, erro } = useSalvar();
  return (
    <form className={compacto ? "space-y-4" : `${painel} max-w-2xl`} onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      void salvar(() => atualizar({
        enviar_enter: form.has("enviar_enter"), marcar_lida: form.has("marcar_lida"),
        previa_links: form.has("previa_links"), assinatura: String(form.get("assinatura")).trim(),
      }));
    }}>
      {!compacto && <h2 className="text-lg font-semibold">Preferências da equipe</h2>}
      <Opcao nome="enviar_enter" titulo="Enviar com Enter" marcada={config.enviar_enter}
        detalhe="No computador, use Shift + Enter para pular uma linha. No celular, use o botão de envio." />
      <Opcao nome="marcar_lida" titulo="Marcar como lida ao abrir" marcada={config.marcar_lida}
        detalhe="Atualiza os contadores da caixa de entrada para toda a equipe." />
      <Opcao nome="previa_links" titulo="Mostrar prévias dos links" marcada={config.previa_links}
        detalhe="Solicita uma prévia ao WhatsApp quando você envia um link no texto." />
      <div>
        <Label htmlFor="assinatura">Assinatura das mensagens manuais</Label>
        <Input name="assinatura" id="assinatura" defaultValue={config.assinatura} maxLength={100} placeholder="Ex. Equipe Seu Cookie" />
        <p className="mt-2 text-xs text-neutro-500">Deixe em branco para enviar sem assinatura.</p>
      </div>
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <div className="flex justify-end"><IconButton aria-label="Salvar preferências" tone="primary" size="toque" type="submit" loading={salvando}><Save /></IconButton></div>
    </form>
  );
}

export function ConfigurarAgente({ config, integracoes, atualizarIntegracoes, bases, visivel }: {
  config: Configuracao; integracoes: Integracoes | null; atualizarIntegracoes: (dados: Integracoes) => void;
  bases: () => void; visivel: boolean;
}) {
  const { salvar, salvando, erro } = useSalvar();
  const [modelo, setModelo] = useState(config.modelo);
  const nivel = niveisGPT.find(n => Object.hasOwn(n.modelos, modelo));
  const [ativo, definirAtivo] = useState(config.ativo);
  const [alterado, alterar] = useState(false);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(21rem,1fr)]">
      <div className="min-w-0 space-y-5">
        <form className="divide-y divide-border rounded-2xl border border-border bg-white" onChange={() => alterar(true)}
          onSubmit={e => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            void salvar(async () => {
              await atualizar({
                nome: String(form.get("nome")).trim(), modelo, ativo, notas_internas: form.has("notas_internas"),
                repasse: String(form.get("repasse")).trim(), atendimento: String(form.get("atendimento")).trim(),
              });
              alterar(false);
            }, "Agente atualizado.");
          }}>
          <div className="flex items-center justify-between gap-4 p-4 sm:px-6 sm:py-5">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Bot className="size-5 text-rosa" /> Agente de vendas</h2>
              <p className="mt-1 max-w-md text-[13px] leading-relaxed text-neutro-500">{ativo ?
                "Aguarda 10 segundos de silêncio no WhatsApp, confere o estoque e registra o pedido após a confirmação." :
                "As novas conversas ficam com a equipe."}</p>
            </div>
            <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-xs font-semibold">
              <span>{ativo ? "Ativo" : "Pausado"}</span>
              <input type="checkbox" role="switch" aria-label="Atendimento automático" checked={ativo}
                onChange={e => definirAtivo(e.target.checked)} className="relative h-6 w-10 cursor-pointer appearance-none rounded-full bg-neutro-300 transition-colors after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-white after:shadow-sm after:transition-transform checked:bg-salvia checked:after:translate-x-4" />
            </label>
          </div>
          <fieldset disabled={salvando} className="min-w-0 space-y-5 p-4 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="agente-nome">Nome do agente</Label><Input id="agente-nome" name="nome" defaultValue={config.nome} maxLength={60} required /></div>
              <div><Label htmlFor="modelo">Modelo GPT</Label>
                <Select id="modelo" name="modelo" aria-describedby="nivel-modelo" value={modelo} onChange={(e) => setModelo(e.target.value)}>
                  {!niveisGPT.some(n => Object.hasOwn(n.modelos, config.modelo)) && <option value={config.modelo}>{config.modelo} (atual)</option>}
                  {niveisGPT.map(n => <optgroup key={n.nivel} label={n.nivel}>
                    {Object.entries(n.modelos).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
                  </optgroup>)}
                </Select>
              </div>
              <p id="nivel-modelo" className="text-xs leading-relaxed text-neutro-500 sm:col-span-2">
                {nivel && <><strong className="font-semibold text-berinjela">{nivel.nivel}</strong> · {nivel.uso} </>}A disponibilidade depende da sua conta OpenAI.
              </p>
            </div>
            <div>
              <Label htmlFor="atendimento">Instruções e tom de voz</Label>
              <Textarea rows={7} id="atendimento" name="atendimento" required defaultValue={config.atendimento} maxLength={4000} />
            </div>
            <div>
              <Label htmlFor="repasse">Mensagem ao chamar a equipe</Label>
              <Textarea id="repasse" name="repasse" rows={2} required maxLength={300} defaultValue={config.repasse} />
              <p className="mt-1 text-xs leading-relaxed text-neutro-500">Enviada quando o cliente pede um atendente ou o agente precisa de ajuda.</p>
            </div>
            <Opcao nome="notas_internas" titulo="Notas internas" marcada={config.notas_internas}
              detalhe="Só a equipe vê o interesse, os itens, o valor e o que falta resolver." />
          </fieldset>
          {erro && <p role="alert" className="px-5 py-3 text-sm text-erro-text">{erro}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 p-4 sm:px-6">
            <button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold hover:text-rosa" onClick={bases}>
              <BookOpen className="size-4" /> Bases de conhecimento <ArrowRight className="size-4" />
            </button>
            <div className="flex items-center gap-3">
              {alterado && <span role="status" className="text-xs text-atencao-text">Alterações não salvas</span>}
              <IconButton type="submit" size="toque" tone="primary" aria-label="Salvar agente" loading={salvando}><Save /></IconButton>
            </div>
          </div>
        </form>
      </div>
      <div className="min-w-0 space-y-5">
        <Simulador disponivel={integracoes?.openai} salvando={salvando} />
        <section className="rounded-2xl border border-border bg-white px-4 py-3 sm:px-5">
          <h3 className="pt-1 pb-2 text-base font-semibold">Conexões e pagamento</h3>
          {visivel && <ConexoesAgente dados={integracoes} atualizar={atualizarIntegracoes} />}
          <p className="border-t border-border py-2.5 text-xs leading-relaxed text-neutro-500">No cartão, a equipe recebe o pedido para gerar o link. Confira os pagamentos no banco antes de marcar como recebidos.</p>
        </section>
      </div>
    </div>
  );
}

const fontes = {
  retirada: { nome: "Endereço de retirada", icone: MapPin, detalhe: "Escreva somente o endereço. Ele aparece no resumo do pedido. Só um endereço pode estar ativo." },
  cardapio: { nome: "Cardápio", icone: Cookie, detalhe: "Consulta preços, disponibilidade e sabores das caixas de varejo a cada resposta." },
  pedidos: { nome: "Pedidos", icone: ClipboardList, detalhe: "Com o telefone confirmado, usa os cinco últimos pedidos de varejo para identificar a compra sem pedir o código." },
  texto: { nome: "Texto livre", icone: BookOpen, detalhe: "Usa as informações escritas nesta base." },
};

export function BasesConhecimento({ bases }: { bases: BaseConhecimento[] }) {
  const { salvar, salvando, erro, setErro } = useSalvar();
  const [edicao, setEdicao] = useState<BaseConhecimento | null>(null);

  function editar(b: BaseConhecimento) {
    setErro("");
    setEdicao(b);
  }

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Bases de conhecimento</h2>
          <p className="mt-1 text-sm text-neutro-500">O agente usa apenas as bases ativas e suas fontes vinculadas.</p>
        </div>
        <IconButton aria-label="Nova base" tone="primary" size="toque" onClick={() => editar({ id: "", titulo: "", ativa: true, fonte: "texto", conteudo: "" })}><Plus /></IconButton>
      </div>
      {!!bases.length && <div className="divide-y divide-border rounded-xl border border-border bg-white">
        {bases.map((base) => {
          const fonte = fontes[base.fonte];
          const Icon = fonte.icone;
          return (
            <div key={base.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
              <span className="hidden size-11 shrink-0 items-center justify-center rounded-xl bg-berinjela-50 sm:flex"><Icon className="size-5" /></span>
              <div className="min-w-0 basis-full sm:flex-1">
                <div className="mb-1.5 flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold [overflow-wrap:anywhere]">{base.titulo}</h3>
                  <Badge tone={base.ativa ? "salvia" : "neutral"}>{base.ativa ? "Ativa" : "Pausada"}</Badge>
                </div>
                <p className="text-xs font-medium text-neutro-500">{fonte.nome}</p>
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-neutro-500 [overflow-wrap:anywhere]">{base.conteudo}</p>
              </div>
              <div className="flex items-center gap-1">
                <IconButton aria-label={(base.ativa ? "Pausar " : "Ativar ") + base.titulo} size="toque" disabled={salvando} onClick={() => salvar(async () => {
                  await createClient().from("chat_bases").update({ ativa: !base.ativa }).eq("id", base.id).select("id").single().throwOnError();
                }, base.ativa ? "Base pausada." : "Base ativada.")}>{base.ativa ? <Pause /> : <Play />}</IconButton>
                <IconButton size="toque" aria-label={`Editar ${base.titulo}`} onClick={() => editar(base)}><Pencil className="size-4" /></IconButton>
                <IconButton size="toque" disabled={salvando} tone="destructive" aria-label={`Excluir ${base.titulo}`} onClick={() => {
                  if (confirm(`Excluir a base “${base.titulo}”?`)) void salvar(async () => {
                    await createClient().from("chat_bases").delete().eq("id",base.id).select("id").single().throwOnError();
                  }, "Base excluída.");
                }}><Trash2 className="size-4" /></IconButton>
              </div>
            </div>
          );
        })}
      </div>}
      {erro && !edicao && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <Modal open={!!edicao} onClose={() => setEdicao(null)} title={edicao?.id ? "Editar base" : "Nova base de conhecimento"}>
        {edicao && <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          const { id, ...campos } = edicao;
          void salvar(async () => {
            const tabela = createClient().from("chat_bases");
            const valores = { ...campos, titulo: campos.titulo.trim(), conteudo: campos.conteudo.trim() };
            const consulta = id ? tabela.update(valores).eq("id",id) : tabela.insert(valores);
            await consulta.select("id").single().throwOnError();
            setEdicao(null);
          }, "Base salva.");
        }}>
          <div><Label htmlFor="titulo">Título</Label>
            <Input id="titulo" value={edicao.titulo} onChange={(e) => setEdicao({ ...edicao, titulo: e.target.value })} required maxLength={100} />
          </div>
          <div><Label htmlFor="fonte">Fonte de dados</Label>
            <Select id="fonte" value={edicao.fonte} onChange={(e) => setEdicao({ ...edicao, fonte: e.target.value as BaseConhecimento["fonte"] })}>
              {Object.entries(fontes).map(([id, f]) => <option value={id} key={id}>{f.nome}</option>)}
            </Select>
            <p className="mt-1.5 text-xs leading-relaxed text-neutro-500">{fontes[edicao.fonte].detalhe}</p>
          </div>
          <div><Label htmlFor="conteudo-base">Conteúdo e orientações</Label>
            <Textarea id="conteudo-base" rows={8} required maxLength={edicao.fonte === "retirada" ? 200 : 8000} value={edicao.conteudo} onChange={(e) => setEdicao({ ...edicao, conteudo: e.target.value })} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-berinjela" checked={edicao.ativa}
            onChange={(e) => setEdicao({ ...edicao, ativa: e.target.checked })} />Usar nas respostas do agente</label>
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <div className="flex justify-end"><IconButton aria-label="Salvar base" tone="primary" size="toque" type="submit" loading={salvando} disabled={!edicao.titulo.trim() || !edicao.conteudo.trim()}><Save /></IconButton></div>
        </form>}
      </Modal>
    </section>
  );
}
