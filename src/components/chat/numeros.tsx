"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Save, MessagesSquare, Check, CircleHelp, Download, KeyRound, Loader2, Pencil, Plus, Power, QrCode, RefreshCw, Search, Smartphone, Unplug } from "lucide-react";
import { Modal } from "@/components/modal";
import { Badge, BadgeDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { chamarChat, erroChat, exibirTelefone } from "@/lib/chat";
import { createClient } from "@/lib/supabase/client";
import type { Numero } from "@/lib/types/chat";
import { Credencial, lerCredencial } from "./credencial";

type Pareamento = Pick<Numero, "id" | "estado" | "telefone"> & { qrcode: string | null };
type Instancia = { id: string; nome: string; estado: string; final: string | null };
const duracaoSelecao = 120000;
const selecaoExpirada = "Por segurança, a seleção expirou. Busque as instâncias novamente.";

export function NumerosWhatsApp({ iniciais, criacaoDireta, gerencia }: { iniciais: (Numero & { credencial_removida: boolean })[]; criacaoDireta: boolean; gerencia: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [adicionar, setAdicionar] = useState(false);
  const [nomeInicial, setNomeInicial] = useState("");
  const [origem, setOrigem] = useState("instancia");
  const [instancias, setInstancias] = useState<Instancia[]>([]);
  const acesso = useRef<{ servidor: string; token: string; expira: number } | null>(null);
  const escolhendo = instancias.length > 0;
  const buscar = origem === "buscar" && !escolhendo;
  const criar = origem === "admin" || origem === "ambiente";
  const [pareamento, setPareamento] = useState<Pareamento | null>(null);
  const [editando, setEditando] = useState<Numero | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const id = pareamento?.id;
  const estado = pareamento?.estado;

  useEffect(() => {
    if (!escolhendo) return;
    function expirar() {
      if (!acesso.current) return;
      acesso.current = null;
      setInstancias([]);
      setErro(selecaoExpirada);
    }
    const timer = setTimeout(expirar, duracaoSelecao);
    window.addEventListener("pagehide", expirar);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", expirar);
      acesso.current = null;
    };
  }, [escolhendo]);

  useEffect(() => {
    if (!id || estado !== "conectando") return;
    let ativo = true;
    let tentativas = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function conferir() {
      if (!ativo) return;
      try {
        const r = await chamarChat<Pareamento>({ acao: "status", numeroId: id });
        if (!ativo) return;
        setPareamento((p) => ({ ...r, qrcode: r.qrcode || p?.qrcode || null }));
        if (r.estado !== "conectando") {
          router.refresh();
          return;
        }
      } catch {
        if (ativo) setErro("Não foi possível verificar a conexão. Tente atualizar.");
      }
      if (++tentativas < 25 && ativo) timer = setTimeout(conferir, 4000);
      else if (ativo) setPareamento((p) => p && { ...p, estado: "desconectado" });
    }
    timer = setTimeout(conferir, 4000);
    return () => { ativo = false; clearTimeout(timer); };
  }, [id, estado, router]);

  async function operar(acao: string, numeroId?: string, form?: FormData) {
    setErro("");
    setOcupado(numeroId || "novo");
    try {
      if (acao === "renomear" && numeroId && form) {
        await createClient().from("chat_numeros").update({ nome: String(form.get("nome")).trim() })
          .eq("id", numeroId).select("id").single().throwOnError();
        setEditando(null);
        toast("Nome atualizado.");
      } else if (acao === "sincronizar") {
        const { total } = await chamarChat<{ total: number }>({ acao, numeroId });
        toast(total === 1 ? "Uma mensagem importada." : `${total} mensagens importadas.`);
      } else if (acao === "removerAcesso") {
        const r = await chamarChat<{ webhookRemovido: boolean }>({ acao, numeroId });
        toast("Token removido do cofre. Automações da linha pausadas.");
        if (!r.webhookRemovido) setErro("O acesso foi removido. A UAZAPI não confirmou a exclusão do webhook do CRM. Confira o painel da instância.");
      } else {
        const r = await chamarChat<Pareamento>({ acao, numeroId, ...(form && Object.fromEntries(form)) });
        if (acao === "status" && r.estado !== "conectando") toast(`WhatsApp ${r.estado}.`, "info");
        else if (acao === "desconectar") toast("Linha desconectada. O histórico foi preservado.");
        else {
          setAdicionar(false);
          setPareamento(r);
        }
      }
    } catch (e) {
      setErro(erroChat(e));
    } finally {
      setOcupado("");
      router.refresh();
    }
  }

  function mudarOrigem(valor: string) {
    acesso.current = null;
    setInstancias([]);
    setOrigem(valor);
    setErro("");
  }

  function fechar() {
    setAdicionar(false);
    setNomeInicial("");
    setEditando(null);
    setPareamento(null);
    mudarOrigem("instancia");
  }

  async function cadastrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    const elemento = e.currentTarget;
    const form = new FormData(elemento);
    if (escolhendo) {
      if (!acesso.current || Date.now() >= acesso.current.expira) {
        mudarOrigem("buscar");
        return setErro(selecaoExpirada);
      }
      form.set("servidor", acesso.current.servidor);
      form.set("token", acesso.current.token);
      form.set("final", instancias.find(i => i.id === form.get("instanciaId"))?.final ?? "");
      acesso.current = null;
    } else if (origem !== "ambiente") {
      const token = lerCredencial(elemento);
      if (!token) return setErro("Cole o token da UAZAPI no campo indicado. O preenchimento automático de senhas está bloqueado.");
      if (buscar) {
        const servidor = String(form.get("servidor"));
        setOcupado("busca");
        setErro("");
        try {
          const r = await chamarChat<{ instancias: Instancia[] }>({ acao: "listarInstancias", servidor, token });
          if (!elemento.isConnected) return;
          acesso.current = { servidor, token, expira: Date.now() + duracaoSelecao };
          setInstancias(r.instancias);
        } catch (erro) {
          if (elemento.isConnected) setErro(erroChat(erro));
        } finally {
          setOcupado("");
        }
        return;
      }
      form.set("token", token);
    }
    await operar("adicionar", undefined, form);
    if (escolhendo) setInstancias([]);
  }

  const formulario = (
    <form method="post" className="min-w-0 space-y-4" onSubmit={cadastrar}>
      <div>
        <Label htmlFor="linha-nome">Nome da linha</Label>
        <Input id="linha-nome" name="nome" defaultValue={nomeInicial} placeholder="Ex. Principal" required={!buscar} maxLength={60} />
      </div>
      <div>
        <Label htmlFor="linha-origem">Como conectar</Label>
        <Select id="linha-origem" name="origem" value={origem} disabled={!!ocupado} onChange={(e) => mudarOrigem(e.target.value)}>
          <option value="instancia">Usar token da instância</option>
          <option value="buscar">Buscar com admin token</option>
          {criacaoDireta && <option value="ambiente">Criar no servidor configurado</option>}
          <option value="admin">Criar instância na UAZAPI</option>
        </Select>
      </div>
      {origem !== "ambiente" && <>
        <div>
          <Label htmlFor="linha-url">URL do servidor UAZAPI</Label>
          <Input id="linha-url" type="url" autoCapitalize="none" autoComplete="url" spellCheck={false} name="servidor" required readOnly={escolhendo || !!ocupado} placeholder="https://seuservidor.uazapi.com" />
        </div>
        {escolhendo ? <div>
          <Label htmlFor="linha-instancia">Instância da loja</Label>
          <Select autoFocus id="linha-instancia" name="instanciaId" required disabled={!!ocupado} defaultValue="" aria-describedby="linha-ajuda">
            <option value="" disabled>Selecione a instância</option>
            {instancias.map(i => <option key={i.id} value={i.id}>{i.nome}{i.final && ` · final ${i.final}`} · {i.estado}</option>)}
          </Select>
          <p id="linha-ajuda" role="status" className="mt-2 text-xs leading-relaxed text-neutro-500">
            {instancias.length === 1 ? "Uma instância encontrada." : `${instancias.length} instâncias encontradas.`} Confira a linha do Seu Cookie antes de conectar.
          </p>
        </div> : <div>
          <Label htmlFor="linha-token">{origem === "instancia" ? "Token da instância" : "Token de administração"}</Label>
          <Credencial key={origem} id="linha-token" required ajuda="linha-ajuda" placeholder={origem === "instancia" ? "Cole o token desta instância" : "Cole o admin token do servidor"} />
          <p id="linha-ajuda" className="mt-2 text-xs leading-relaxed text-neutro-500">
            {criar ? "Uma nova instância pode consumir uma vaga do seu plano. Se a linha já existe, escolha Buscar com admin token." :
              buscar ? "A busca apenas lista as instâncias deste servidor. O CRM não salva o admin token." :
                "Use o token da linha no painel da UAZAPI. O CRM o guarda no cofre do servidor."}
          </p>
        </div>}
      </>}
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" loading={ocupado === "novo" || ocupado === "busca"} disabled={!!ocupado} className="w-full sm:w-auto">
          {buscar ? <><Search className="size-4" /> Buscar instâncias</> : criar ? <><Plus className="size-4" /> Criar instância</> : <><QrCode className="size-4" /> Conectar número</>}
        </Button>
        {!criar && <Button type="button" variant="ghost" disabled={!!ocupado} className="w-full sm:w-auto"
          onClick={() => mudarOrigem(origem === "instancia" || escolhendo ? "buscar" : "instancia")}>
          {escolhendo ? "Trocar servidor ou token" : buscar ? "Tenho o token da instância" : "Tenho o admin token"}
        </Button>}
      </div>
    </form>
  );

  return (
    <section className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Números de WhatsApp</h2>
          <p className="mt-1 text-sm text-neutro-500">{gerencia ? "Cada número da UAZAPI tem seu próprio histórico no Chat." : "A administração da loja gerencia as conexões com a UAZAPI."}</p>
        </div>
        {gerencia && iniciais.length > 0 && <IconButton aria-label="Adicionar número" tone="primary" size="toque" aria-haspopup="dialog" onClick={() => { setErro(""); setNomeInicial(""); setOrigem("instancia"); setAdicionar(true); }}><Plus /></IconButton>}
      </div>
      {!iniciais.length && !gerencia ? <p className="text-sm text-neutro-500">Nenhum número disponível.</p> : !iniciais.length ? (
        <div className="grid gap-6 rounded-xl border border-border bg-white p-5 sm:p-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
          {formulario}
          <div className="rounded-xl bg-berinjela-50 p-5 sm:p-6">
            <Smartphone className="mb-5 size-8 text-berinjela" strokeWidth={1.5} />
            <h3 className="font-semibold">{criar ? "Pareamento pelo celular" : origem === "buscar" ? "Escolha uma linha existente" : "Qual token usar?"}</h3>
            <ol className="mt-4 space-y-4 text-sm leading-relaxed text-neutro-700">
              {(origem === "instancia" ? [
                "Abra a instância da loja na UAZAPI. Copie a URL do servidor e o token dessa linha.",
                "Se você tem a chave do servidor, clique em “Tenho o admin token” e escolha a instância.",
                "Dê um nome à linha e clique em “Conectar número”. Se o WhatsApp já estiver pareado, é só abrir o Chat.",
              ] : origem === "buscar" ? [
                "Copie a URL e o admin token do mesmo servidor da UAZAPI.",
                "Clique em “Buscar instâncias”. Confira o nome e, se disponível, o final do telefone da loja.",
                "Selecione a instância e clique em “Conectar número”. Só o token da linha escolhida vai para o cofre.",
              ] : [
                "Escolha um nome para a linha, preencha os dados e clique em Criar instância.",
                "No WhatsApp do celular, abra Dispositivos conectados e toque em Conectar dispositivo.",
                "Leia o QR Code nesta tela. Quando a linha estiver conectada, abra o Chat.",
              ]).map((item, i) =>
                <li key={item} className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold">{i + 1}</span>{item}</li>
              )}
            </ol>
            <p className="mt-5 flex gap-2 border-t border-border pt-4 text-xs leading-relaxed text-neutro-500">
              <CircleHelp className="mt-0.5 size-4 shrink-0" /> O CRM configura o recebimento de mensagens e preserva os outros webhooks da instância.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border bg-white">
          {iniciais.map((n) => (
            <div key={n.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-berinjela-50"><Smartphone className="size-5" /></span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1"><h3 className="truncate font-semibold">{n.nome}</h3>
                    <IconButton aria-label={`Renomear ${n.nome}`} onClick={() => { setErro(""); setEditando(n); }}><Pencil className="size-3.5" /></IconButton>
                  </div>
                  <p className="mb-2 text-sm text-neutro-500">{n.telefone ? exibirTelefone(n.telefone) : "Aguardando pareamento"}</p>
                  <Badge tone={n.estado === "conectado" ? "salvia" : "neutral"}><BadgeDot tone={n.estado === "conectado" ? "salvia" : "neutral"} />{n.credencial_removida ? "Acesso removido" : n.estado}</Badge>
                </div>
              </div>
              {gerencia && (n.credencial_removida ?
                <IconButton aria-label="Informar novo token" tone="secondary" size="toque" aria-haspopup="dialog" onClick={() => { setNomeInicial(n.nome); setOrigem("instancia"); setErro(""); setAdicionar(true); }}><KeyRound /></IconButton> :
                <div className="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-end max-sm:border-t max-sm:border-border max-sm:pt-2">
                <IconButton size="toque" title="Verificar conexão" aria-label={`Verificar conexão de ${n.nome}`} disabled={!!ocupado} onClick={() => operar("status", n.id)}>
                  <RefreshCw className={`size-4 ${ocupado === n.id ? "animate-spin" : ""}`} />
                </IconButton>
                {n.estado === "conectado" ? <>
                  <IconButton aria-label="Importar mensagens recentes" size="toque" disabled={!!ocupado} onClick={() => operar("sincronizar", n.id)}><Download /></IconButton>
                  <IconButton size="toque" tone="destructive" title="Desconectar" aria-label={`Desconectar ${n.nome}`} disabled={!!ocupado}
                    onClick={() => { if (confirm(`Desconectar ${n.nome} do WhatsApp? Isso encerra a sessão da instância também em outros sistemas. O CRM mantém o histórico e o token para reconexão.`)) void operar("desconectar", n.id); }}>
                    <Power className="size-4" />
                  </IconButton>
                </> : <IconButton aria-label="Conectar" tone="primary" size="toque" disabled={!!ocupado} onClick={() => operar("conectar", n.id)}><QrCode /></IconButton>}
                <IconButton aria-label="Remover acesso" tone="destructive" size="toque" disabled={!!ocupado} onClick={() => { if (confirm(`Remover o acesso do CRM a ${n.nome}? Isso apaga o token do cofre e pausa as automações da linha. O histórico e a conexão do WhatsApp em outros sistemas serão preservados.`)) void operar("removerAcesso",n.id); }}><Unplug /></IconButton>
              </div>)}
            </div>
          ))}
        </div>
      )}
      {gerencia && iniciais.length > 0 && <p className="text-xs leading-relaxed text-neutro-500">Para trocar o token, use Adicionar número com a mesma instância. A importação verifica as 100 mensagens mais recentes e ignora grupos e duplicatas.</p>}
      {erro && iniciais.length > 0 && !adicionar && !editando && !pareamento && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <Modal open={adicionar} onClose={fechar} title="Adicionar número">{formulario}</Modal>
      <Modal open={!!editando} onClose={fechar} title="Renomear linha">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void operar("renomear", editando?.id, new FormData(e.currentTarget)); }}>
          <Label htmlFor="editar-linha">Nome da linha</Label>
          <Input id="editar-linha" name="nome" defaultValue={editando?.nome} maxLength={60} required />
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <IconButton aria-label="Salvar nome" tone="primary" size="toque" type="submit" loading={!!ocupado}><Save /></IconButton>
        </form>
      </Modal>
      <Modal open={!!pareamento} onClose={fechar} title={estado === "conectado" ? "WhatsApp conectado" : "Parear WhatsApp"} maxWidth="max-w-sm">
        <div className="flex flex-col items-center gap-4 text-center text-sm" aria-live="polite">
          {estado === "conectado" ? <>
            <Check className="size-10 rounded-full bg-salvia-bg p-2 text-salvia-text" />
            {pareamento?.telefone && exibirTelefone(pareamento.telefone)}
            <IconButton aria-label="Abrir chat" tone="primary" size="toque" onClick={() => router.push("/chat")}><MessagesSquare /></IconButton>
          </> : estado === "conectando" ? <>
            {pareamento?.qrcode ? <Image unoptimized src={pareamento.qrcode} alt="QR Code de pareamento do WhatsApp" width={260} height={260} /> : <Loader2 className="size-8 animate-spin" />}
            <p>Abra <strong>Dispositivos conectados</strong> no WhatsApp e leia o QR Code com o celular.</p>
            <p className="text-xs text-neutro-500">Aguardando confirmação…</p>
          </> : <>
            <p>O pareamento expirou. Gere um novo código para continuar.</p>
            <IconButton aria-label="Gerar novo QR Code" tone="primary" size="toque" loading={!!ocupado} onClick={() => operar("conectar", id)}><QrCode /></IconButton>
          </>}
          {erro && <p role="alert" className="text-erro-text">{erro}</p>}
        </div>
      </Modal>
    </section>
  );
}
