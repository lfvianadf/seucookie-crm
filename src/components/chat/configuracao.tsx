"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, BookOpen, Bot, Cookie, ClipboardList, KeyRound, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { chamarChat, erroChat, type Integracoes } from "@/lib/chat";
import type { BaseConhecimento, Configuracao, NotaAgente } from "@/lib/types/chat";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { Credencial, lerCredencial } from "./credencial";
import { Nota } from "./notas";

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
      <Button loading={salvando}>Salvar preferências</Button>
    </form>
  );
}

export function ConfigurarAgente({ config, integracoes }: { config: Configuracao; integracoes: Integracoes | null }) {
  const { salvar, salvando, erro, setErro } = useSalvar();
  const [pergunta, setPergunta] = useState("");
  const [resposta, setResposta] = useState("");
  const [simularContinuo, setSimularContinuo] = useState(false);
  const [destino, setDestino] = useState("");
  const [nota, setNota] = useState<NotaAgente>();
  const [testando, setTestando] = useState(false);
  const [falha, setFalha] = useState("");
  const [temChave, setTemChave] = useState(!!integracoes?.openai);
  const [modo, setModo] = useState(!config.ativo ? "pausado" : !config.automatico ? "sugestoes" : config.continuo ? "continuo" : "automatico");
  const [modelo, setModelo] = useState(config.modelo);
  const nivel = niveisGPT.find(n => Object.hasOwn(n.modelos, modelo));

  async function testar() {
    setTestando(true);
    setFalha("");
    setResposta("");
    try {
      const r = await chamarChat<{ sugestao: string; decisao?: string; nota?: NotaAgente }>({ acao: "sugerir", teste: pergunta, simularContinuo });
      setResposta(r.sugestao);
      setNota(r.nota);
      setDestino(r.decisao === "continuar" ? "O agente continuaria atendendo" :
        r.decisao || simularContinuo || (config.ativo && config.automatico) ? "A conversa iria para a equipe" : "Sugestão para a equipe revisar");
    } catch (e) { setFalha(erroChat(e)); }
    finally { setTestando(false); }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
      <form method="post" className={painel} onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const chave = lerCredencial(e.currentTarget);
        if (chave === null) return setErro("O preenchimento automático foi bloqueado. Cole a chave da OpenAI no campo da API.");
        void salvar(async () => {
          await atualizar({
            nome: String(form.get("nome")).trim(), modelo,
            ativo: modo !== "pausado", automatico: modo === "automatico" || modo === "continuo", continuo: modo === "continuo",
            notas_internas: form.has("notas_internas"),
            repasse: String(form.get("repasse")).trim() || config.repasse, atendimento: String(form.get("atendimento")).trim(),
          });
          if (chave) {
            await chamarChat({ acao: "chave", chave });
            setTemChave(true);
          }
        });
      }}>
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Bot className="size-5" /> Agente de atendimento</h2>
        <div>
          <Label htmlFor="modo">Modo de atendimento</Label>
          <Select id="modo" value={modo} onChange={(e) => setModo(e.target.value)}>
            <option value="automatico">Responder e repassar</option>
            <option value="continuo">Atender até precisar da equipe</option>
            <option value="sugestoes">Apenas sugerir respostas</option>
            <option value="pausado">Agente pausado</option>
          </Select>
          <p className="mt-2 text-xs leading-relaxed text-neutro-500">
            {modo === "automatico" ? "O agente responde uma vez e chama a equipe. Você pode devolver a conversa ao agente a qualquer momento." :
              modo === "continuo" ? "O agente mantém o diálogo. Chama a equipe quando o cliente pede, precisa fechar um pedido ou falta informação para responder." :
              modo === "sugestoes" ? "A equipe começa cada conversa. O agente só envia mensagens se você passar uma conversa para ele no Chat." :
              "Os atendimentos voltam para a equipe. O agente fica sem enviar respostas ou dar sugestões."}
          </p>
        </div>
        <div hidden={modo === "pausado"}>
          <Label htmlFor="repasse">Aviso de repasse ao cliente</Label>
          <Textarea id="repasse" name="repasse" rows={2} required={modo !== "pausado"} maxLength={300} defaultValue={config.repasse} />
          <p className="mt-1 text-xs leading-relaxed text-neutro-500">Enviado quando o atendimento passa à equipe. Se o cliente pedir um atendente ou enviar só um anexo, recebe apenas este aviso.</p>
        </div>
        <Opcao nome="notas_internas" titulo="Notas internas do agente" marcada={config.notas_internas}
          detalhe="Registra interesse, pedido, valor mencionado e pendências na ficha da conversa. Só a equipe vê essas notas." />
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
        <div className="space-y-2 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium"><KeyRound className="size-4" /> API da OpenAI</h3>
            <Badge tone={temChave ? "salvia" : "atencao"}>{temChave ? "Chave salva" : "Sem chave"}</Badge>
          </div>
          {integracoes && !integracoes.gerencia && <p className="text-xs text-neutro-500">Somente a administração da loja pode alterar a chave.</p>}
          {integracoes?.gerencia && !integracoes.ambiente && <>
            <Label htmlFor="chave">{temChave ? "Substituir chave" : "Chave da API"}</Label>
            <Credencial id="chave" placeholder="sk-…" ajuda="chave-ajuda" />
            <p id="chave-ajuda" className="text-xs leading-relaxed text-neutro-500">A chave fica criptografada no cofre. Depois de salva, você pode substituí-la ou removê-la. O CRM nunca exibe a chave salva.</p>
            {temChave && <button type="button" disabled={salvando} className="min-h-9 cursor-pointer text-xs font-medium text-erro-text underline" onClick={() => {
              if (confirm("Remover a chave e interromper as respostas e sugestões do agente?")) void salvar(async () => {
                await chamarChat({ acao: "chave", remover: true });
                setTemChave(false);
              }, "Chave removida.");
            }}>Remover chave</button>}
          </>}
        </div>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <Button loading={salvando}>Salvar agente</Button>
      </form>
      <div className={painel}>
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="size-4 text-rosa" /> Testar resposta</h2>
          <p className="mt-2 text-sm leading-relaxed text-neutro-500">Usa o modo salvo e as bases ativas. O teste não consulta pedidos pessoais nem envia mensagens.</p>
          {!temChave && <p className="mt-3 rounded-lg bg-atencao-bg p-3 text-xs leading-relaxed text-atencao-text">Salve a chave da OpenAI para testar o agente. Sem a chave, as conversas vão direto para a equipe.</p>}
        </div>
        <div>
          <Label htmlFor="pergunta">Mensagem de teste</Label>
          <Textarea id="pergunta" value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={1200} rows={3}
            placeholder="Quais sabores posso escolher para a caixa?" />
        </div>
        {!config.continuo && <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-berinjela" checked={simularContinuo} disabled={testando}
            onChange={e => { setSimularContinuo(e.target.checked); setResposta(""); }} />
          Simular conversa passada ao agente
        </label>}
        <Button variant="secondary" loading={testando} onClick={testar} disabled={!pergunta.trim() || !temChave || salvando}>Gerar resposta</Button>
        {falha && <p role="alert" className="text-sm text-erro-text">{falha}</p>}
        {resposta && <div role="status" className="rounded-xl bg-salvia-bg p-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
          <p className="whitespace-pre-wrap">{resposta}</p>
          <p className="mt-3 border-t border-salvia-text/20 pt-2 text-xs font-semibold text-salvia-text">{destino}</p>
        </div>}
        {resposta && nota && <div className="space-y-2">
          <p className="text-xs font-semibold">Prévia da nota interna · Só para a equipe</p>
          <Nota nota={nota} />
        </div>}
        <Link href="/configuracoes?aba=bases" className="flex min-h-11 items-center justify-between gap-2 border-t border-border pt-3 text-sm font-medium hover:underline">
          Editar bases de conhecimento <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

const fontes = {
  cardapio: { nome: "Cardápio", icone: Cookie, detalhe: "Consulta preços, disponibilidade e sabores das caixas de varejo a cada resposta." },
  pedidos: { nome: "Pedidos", icone: ClipboardList, detalhe: "Consulta os três últimos pedidos de varejo quando o telefone confere com o cadastro vinculado." },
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bases de conhecimento</h2>
          <p className="mt-1 text-sm text-neutro-500">O agente usa apenas as bases ativas e suas fontes vinculadas.</p>
        </div>
        <Button onClick={() => editar({ id: "", titulo: "", ativa: true, fonte: "texto", conteudo: "" })}><Plus className="size-4" /> Nova base</Button>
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
                <Button variant="ghost" disabled={salvando} onClick={() => salvar(async () => {
                  await createClient().from("chat_bases").update({ ativa: !base.ativa }).eq("id", base.id).select("id").single().throwOnError();
                }, base.ativa ? "Base pausada." : "Base ativada.")}>{base.ativa ? "Pausar" : "Ativar"}</Button>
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
            <Textarea id="conteudo-base" rows={8} required maxLength={8000} value={edicao.conteudo} onChange={(e) => setEdicao({ ...edicao, conteudo: e.target.value })} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5 accent-berinjela" checked={edicao.ativa}
            onChange={(e) => setEdicao({ ...edicao, ativa: e.target.checked })} />Usar nas respostas do agente</label>
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <Button loading={salvando} disabled={!edicao.titulo.trim() || !edicao.conteudo.trim()}>Salvar base</Button>
        </form>}
      </Modal>
    </section>
  );
}
