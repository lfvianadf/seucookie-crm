"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, History, MessageCircle, Pencil, Plus, RefreshCw, Smartphone, Stamp, Trash2, Workflow } from "lucide-react";
import { Confirmacao, type Acao } from "./confirmacao";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, BadgeDot, type BadgeTone } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { ativarAutomacao, excluirAutomacao, repetirDisparo, salvarAutomacao } from "@/lib/actions/automacoes";
import { CAMPOS, montarMensagem, validarRegra } from "@/lib/automacoes";
import { cartaoFidelidadeSvg } from "@/lib/cartao-svg";
import { calcularFidelidade } from "@/lib/fidelidade";
import { STATUS_LABEL, STATUS_ORDEM, STATUS_TONE } from "@/lib/pedido-status";
import { ORIGEM_LABEL } from "@/lib/pedido-origem";
import { diaChat, exibirTelefone, horarioChat } from "@/lib/chat";
import type { Automacao, Disparo, Numero, Regra } from "@/lib/types/chat";

const situacao: Record<Disparo["estado"], [string, BadgeTone]> = {
  pendente: ["Na fila", "atencao"], processando: ["Enviando", "atencao"], enviado: ["Enviado", "salvia"],
  falhou: ["Falhou", "erro"], ignorado: ["Ignorado", "neutral"], incerto: ["Conferir no WhatsApp", "atencao"],
};

type Props = { regras: Automacao[]; numeros: Numero[]; disparos: Disparo[] };

export function Automacoes({ regras, numeros, disparos }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [acao, pedirConfirmacao] = useState<Acao | null>(null);
  const [editor, setEditor] = useState<Automacao | "nova" | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [historico, setHistorico] = useState(false);
  const pendentes = disparos.some((d) => d.estado === "pendente" || d.estado === "processando");
  const conectados = numeros.filter((n) => n.estado === "conectado");
  useEffect(() => {
    if (!historico || !pendentes) return;
    const timer = setInterval(() => { if (!document.hidden) router.refresh(); }, 10000);
    return () => clearInterval(timer);
  }, [historico, pendentes, router]);

  async function executar(id: string, acao: () => Promise<string>) {
    setOcupado(id);
    try {
      toast(await acao());
    } catch {
      toast("Não foi possível concluir. Atualize a página e confira o histórico.", "error");
    } finally { setOcupado(""); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Automações"
        action={<Button onClick={() => setEditor("nova")}><Plus className="size-4" /> Nova automação</Button>} />
      <div role="group" aria-label="Automações" className="mb-6 flex items-center gap-5 border-b border-border-strong">
        {[{ nome: "Regras", icon: Workflow }, { nome: "Histórico", icon: History }].map(({ nome, icon: Icon }, i) => (
          <button key={nome} aria-pressed={historico === !!i} onClick={() => setHistorico(!!i)}
            className="-mb-px flex min-h-12 items-center gap-2 border-b-[3px] border-transparent px-1 text-[15px] font-medium text-neutro-500 transition-colors hover:text-berinjela aria-pressed:border-rosa aria-pressed:font-bold aria-pressed:text-berinjela">
            <Icon className="size-[18px]" />{nome}{!i && <span className="text-xs font-medium text-neutro-500">{regras.length}</span>}
          </button>
        ))}
        <Link href="/pedidos" className="ml-auto hidden min-h-11 items-center gap-1 text-sm font-medium hover:underline sm:flex">Ver pedidos <ArrowUpRight className="size-4" /></Link>
      </div>
      {!historico ? (
        <section className="space-y-4">
          {!conectados.length && <Link href="/configuracoes?aba=whatsapp" className="flex items-center gap-3 rounded-xl bg-atencao-bg p-4 text-sm text-atencao-text transition-colors hover:bg-atencao/20">
            <Smartphone className="size-5 shrink-0" />
            <span className="flex-1">Conecte um número de WhatsApp para ativar as regras. Você já pode criar e editar os textos.</span>
            <ArrowRight className="size-4 shrink-0" />
          </Link>}
          <div className="divide-y divide-border rounded-[1.25rem] border border-border bg-white shadow-sm">
            {!regras.length && (
              <div className="flex flex-col items-center px-5 py-12 text-center">
                <div aria-hidden className="mb-5 flex items-center gap-3 text-neutro-400">
                  <span className="grid size-12 place-items-center rounded-2xl bg-rosa/10 text-rosa"><Workflow /></span>
                  <ArrowRight className="size-4" />
                  <span className="grid size-12 place-items-center rounded-2xl bg-salvia-bg text-salvia-text"><MessageCircle /></span>
                </div>
                <h2 className="text-xl font-bold tracking-[-0.03em]">Avise o cliente quando o pedido mudar de etapa</h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-neutro-500">
                  Escolha uma etapa, escreva a mensagem e confira a prévia. Você pode salvar a regra pausada.
                </p>
              </div>
            )}
            {regras.map((r) => {
              const numero = numeros.find((n) => n.id === r.numero_id);
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-4 p-4 sm:p-6">
                  <div className="min-w-0 basis-full md:flex-1">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold tracking-tight wrap-anywhere">{r.nome}</h2>
                      <Badge tone={r.ativa ? "salvia" : "neutral"}><BadgeDot tone={r.ativa ? "salvia" : "neutral"} />{r.ativa ? "Ativa" : "Pausada"}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge tone={STATUS_TONE[r.etapa]}>{STATUS_LABEL[r.etapa]}</Badge>
                      <ArrowRight className="size-3.5 text-neutro-400" />
                      <span className="inline-flex items-center gap-1.5"><MessageCircle className="size-4" />WhatsApp</span>
                      {r.cartao && <span className="inline-flex items-center gap-1.5"><Stamp className="size-4" />Cartão fidelidade</span>}
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm leading-relaxed wrap-anywhere text-neutro-700">{r.mensagem}</p>
                    <p className="mt-2 text-[13px] text-neutro-500">{r.origem ? ORIGEM_LABEL[r.origem] : "Todas as origens"} · {numero ? numero.nome + (numero.estado !== "conectado" ? " (desconectado)" : "") : "Sem número definido"}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button variant="secondary" disabled={!!ocupado} loading={ocupado === r.id}
                      onClick={() => {
                        if (!r.ativa && numero?.estado !== "conectado") { setEditor(r); return; }
                        const alterar = () => void executar(r.id, async () => {
                          await ativarAutomacao(r.id, !r.ativa);
                          return r.ativa ? "Regra pausada." : "Regra ativada.";
                        });
                        if (r.ativa) alterar();
                        else pedirConfirmacao({
                          titulo: "Ativar envios automáticos?", botao: "Ativar envios", confirmar: alterar,
                          texto: `O número ${numero?.nome} enviará a mensagem de “${r.nome}” quando um pedido entrar em “${STATUS_LABEL[r.etapa]}”.`,
                        });
                      }}>{r.ativa ? "Pausar" : "Ativar"}</Button>
                    <IconButton size="toque" aria-label={`Editar ${r.nome}`} onClick={() => setEditor(r)}><Pencil className="size-4" /></IconButton>
                    <IconButton size="toque" tone="destructive" disabled={!!ocupado || r.ativa} title={r.ativa ? "Pause a regra para excluir" : "Excluir regra"}
                      aria-label={`Excluir ${r.nome}`} onClick={() => pedirConfirmacao({
                        titulo: "Excluir regra?", botao: "Excluir regra", destrutiva: true,
                        texto: `A regra “${r.nome}” será excluída. O histórico de envios será preservado.`,
                        confirmar: () => void executar(r.id, async () => {
                          await excluirAutomacao(r.id);
                          return "Regra excluída.";
                        }),
                      })}><Trash2 className="size-4" /></IconButton>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs leading-relaxed text-neutro-500">Cada regra dispara uma vez por pedido de varejo na etapa escolhida. A ativação vale para as próximas entradas nessa etapa.</p>
        </section>
      ) : (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Últimos 50 disparos</h2>
            <IconButton size="toque" aria-label="Atualizar histórico" onClick={() => router.refresh()}><RefreshCw className="size-4" /></IconButton>
          </div>
          <div className="divide-y divide-border rounded-[1.25rem] border border-border bg-white shadow-sm">
            {!disparos.length && <p className="p-8 text-center text-sm text-neutro-500">Nenhum envio automático registrado.</p>}
            {disparos.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="text-sm font-semibold [overflow-wrap:anywhere]">{d.nome}</p>
                  <p className="mt-1 text-xs text-neutro-500">#{d.pedido_id.slice(0,8)} · {STATUS_LABEL[d.etapa]} · {diaChat(d.criado_em)} às {horarioChat(d.criado_em)}</p>
                  {d.erro && <p className="mt-2 text-xs text-neutro-700">{d.erro}</p>}
                </div>
                <Badge tone={situacao[d.estado][1]}>{situacao[d.estado][0]}</Badge>
                {d.conversa_id && <Link href={`/chat?conversa=${d.conversa_id}`} className="inline-flex min-h-11 items-center text-xs font-medium underline">Ver conversa</Link>}
                {(d.estado === "falhou" || d.estado === "pendente") && <Button variant="secondary" disabled={!!ocupado} loading={ocupado === d.id}
                  onClick={() => pedirConfirmacao({
                    titulo: "Tentar o envio agora?", botao: "Tentar envio",
                    texto: `A mensagem de “${d.nome}” será enviada pelo WhatsApp para o pedido #${d.pedido_id.slice(0, 8)}.`,
                    confirmar: () => void executar(d.id, async () => {
                      const retorno = await repetirDisparo(d.id);
                      if (retorno.erro) throw new Error(retorno.erro);
                      return situacao[retorno.estado][0];
                    }),
                  })}>Tentar envio</Button>}
              </div>
            ))}
          </div>
        </section>
      )}
      {acao && <Confirmacao acao={acao} fechar={() => pedirConfirmacao(null)} />}
      {editor && <Editor regra={editor === "nova" ? undefined : editor} numeros={numeros} fechar={() => setEditor(null)} />}
    </div>
  );
}

function Editor({ regra, numeros, fechar }: { regra?: Automacao; numeros: Numero[]; fechar: () => void }) {
  const [dados, setDados] = useState<Regra>({
    nome: regra?.nome ?? "", etapa: regra?.etapa ?? "entregue", origem: regra?.origem ?? null,
    numero_id: regra?.numero_id ?? numeros.find((n) => n.estado === "conectado")?.id ?? null,
    mensagem: regra?.mensagem ?? "Oi, {{nome}}! Temos uma atualização do seu pedido {{pedido}}. {{etapa}}.",
    cartao: regra?.cartao ?? false, ativa: regra?.ativa ?? false,
  });
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const toast = useToast();
  const conectado = numeros.find((n) => n.id === dados.numero_id)?.estado === "conectado";
  const previa = montarMensagem({ ...dados, pedido: "a27fd8b4", total: 39.9, nome: "Ana", saldo: 7 });
  const alterar = (parcial: Partial<Regra>) => { setDados({ ...dados, ...parcial }); setErro(""); };
  return (
    <Modal open onClose={fechar} title={regra ? "Editar automação" : "Nova automação"} maxWidth="max-w-2xl">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const falha = validarRegra(dados);
        if (falha) return setErro(falha);
        if (dados.ativa && !conectado) return setErro("Escolha uma linha conectada ou pause a regra.");
        setSalvando(true);
        try {
          await salvarAutomacao(dados,regra?.id);
          toast(dados.ativa ? "Automação ativa." : "Automação salva e pausada.");
          fechar();
        } catch { setErro("Não foi possível salvar a regra. Confira a linha selecionada."); }
        finally { setSalvando(false); }
      }}>
        <div><Label htmlFor="regra-nome">Nome da regra</Label>
          <Input id="regra-nome" required maxLength={80} placeholder="Ex. Aviso de retirada" value={dados.nome} onChange={(e) => alterar({ nome: e.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="etapa">Quando o pedido entrar em</Label>
            <Select id="etapa" value={dados.etapa} onChange={(e) => alterar({ etapa: e.target.value as Regra["etapa"] })}>
              {STATUS_ORDEM.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </Select>
          </div>
          <div><Label htmlFor="origem">Origem do pedido</Label>
            <Select id="origem" value={dados.origem ?? ""} onChange={(e) => alterar({ origem: (e.target.value || null) as Regra["origem"] })}>
              <option value="">Todas as origens</option>
              {Object.entries(ORIGEM_LABEL).map(([id,nome]) => <option key={id} value={id}>{nome}</option>)}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="numero">Enviar pelo WhatsApp</Label>
          <Select id="numero" value={dados.numero_id ?? ""} onChange={(e) => alterar({ numero_id: e.target.value || null })}>
            <option value="">Escolher número depois</option>
            {numeros.map((n) => <option key={n.id} value={n.id}>{n.nome} · {n.telefone ? exibirTelefone(n.telefone) : n.estado}</option>)}
          </Select>
          {!conectado && <Link href="/configuracoes?aba=whatsapp" className="mt-1.5 inline-block text-xs font-medium underline">Conectar WhatsApp</Link>}
        </div>
        <div>
          <Label htmlFor="mensagem">Mensagem ao cliente</Label>
          <Textarea id="mensagem" rows={3} required maxLength={1000} value={dados.mensagem} onChange={(e) => alterar({ mensagem: e.target.value })} />
          <div className="mt-1 flex flex-wrap gap-1">
            {CAMPOS.map((campo) => <button key={campo} type="button" className="min-h-9 cursor-pointer rounded-lg bg-berinjela-50 px-2 text-xs font-medium hover:bg-berinjela-100" title={campo === "fidelidade" ? "Texto de agradecimento com saldo atual" : campo}
              onClick={() => {
                const el = document.getElementById("mensagem");
                if (!(el instanceof HTMLTextAreaElement)) return;
                const inicio = el.selectionStart, fim = el.selectionEnd;
                const valor = `{{${campo}}}`;
                alterar({ mensagem: dados.mensagem.slice(0,inicio) + valor + dados.mensagem.slice(fim) });
                el.focus();
                requestAnimationFrame(() => el.setSelectionRange(inicio+valor.length,inicio+valor.length));
              }}>{campo === "fidelidade" ? "texto de fidelidade" : campo}</button>)}
          </div>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input className="size-5 accent-berinjela" type="checkbox" checked={dados.cartao} onChange={(e) => alterar({ cartao: e.target.checked })} /> Anexar cartão fidelidade atualizado</label>
        <div className="space-y-2 rounded-xl bg-salvia-bg p-4">
          <p className="text-xs font-semibold text-salvia-text">Prévia com dados de exemplo</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {dados.cartao && <Image unoptimized width={180} height={124} alt="Prévia do cartão fidelidade com sete carimbos"
              className="h-fit shrink-0 rounded-lg shadow-sm" src={"data:image/svg+xml;charset=utf-8," +
                encodeURIComponent(cartaoFidelidadeSvg("Ana", calcularFidelidade(7)))} />}
            <p className="min-w-0 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{previa}</p>
          </div>
        </div>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-berinjela" disabled={!conectado && !dados.ativa} checked={dados.ativa} onChange={(e) => alterar({ ativa: e.target.checked })} /> Ativar envios automáticos
          </label>
          <Button loading={salvando}>{dados.ativa ? "Salvar e ativar" : "Salvar regra pausada"}</Button>
        </div>
      </form>
    </Modal>
  );
}
