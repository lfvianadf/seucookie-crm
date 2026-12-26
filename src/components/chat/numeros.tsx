"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CircleHelp, Download, Loader2, Pencil, Plus, Power, QrCode, RefreshCw, Smartphone } from "lucide-react";
import { Modal } from "@/components/modal";
import { Badge, BadgeDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { chamarChat, erroChat, exibirTelefone } from "@/lib/chat";
import { createClient } from "@/lib/supabase/client";
import type { Numero } from "@/lib/types/chat";

type Pareamento = Pick<Numero, "id" | "estado" | "telefone"> & { qrcode: string | null };

export function NumerosWhatsApp({ iniciais, criacaoDireta }: { iniciais: Numero[]; criacaoDireta: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [adicionar, setAdicionar] = useState(false);
  const [origem, setOrigem] = useState(criacaoDireta ? "ambiente" : "instancia");
  const [pareamento, setPareamento] = useState<Pareamento | null>(null);
  const [editando, setEditando] = useState<Numero | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const id = pareamento?.id;
  const estado = pareamento?.estado;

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

  function fechar() {
    setAdicionar(false);
    setEditando(null);
    setPareamento(null);
    setErro("");
  }

  const formulario = (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      void operar("adicionar", undefined, new FormData(e.currentTarget));
    }}>
      <div>
        <Label htmlFor="linha-nome">Nome da linha</Label>
        <Input id="linha-nome" name="nome" placeholder="Ex. Vendas" required maxLength={60} />
      </div>
      <div>
        <Label htmlFor="linha-origem">Como conectar</Label>
        <Select id="linha-origem" name="origem" value={origem} onChange={(e) => setOrigem(e.target.value)}>
          {criacaoDireta && <option value="ambiente">Criar no servidor configurado</option>}
          <option value="instancia">Usar instância existente</option>
          <option value="admin">Criar instância na UAZAPI</option>
        </Select>
      </div>
      {origem !== "ambiente" && <>
        <div>
          <Label htmlFor="linha-url">Servidor UAZAPI</Label>
          <Input id="linha-url" type="url" autoComplete="off" name="servidor" required placeholder="https://seuservidor.uazapi.com" />
        </div>
        <div>
          <Label htmlFor="linha-token">{origem === "admin" ? "Token de administração" : "Token da instância"}</Label>
          <Input key={origem} id="linha-token" type="password" name="token" autoComplete="new-password" required maxLength={512} />
          <p className="mt-2 text-xs leading-relaxed text-neutro-500">
            {origem === "admin" ? "O token de administração só é usado para criar a instância. A criação pode consumir uma vaga do seu plano." :
              "Use uma instância dedicada à loja. Os outros webhooks serão preservados."}
          </p>
        </div>
      </>}
      {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <Button type="submit" loading={ocupado === "novo"} disabled={!!ocupado}><QrCode className="size-4" /> Conectar número</Button>
    </form>
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Números de WhatsApp</h2>
          <p className="mt-1 text-sm text-neutro-500">Cada linha mantém seu histórico na caixa de entrada.</p>
        </div>
        {iniciais.length > 0 && <Button onClick={() => { setErro(""); setAdicionar(true); }}><Plus className="size-4" /> Adicionar número</Button>}
      </div>
      {!iniciais.length ? (
        <div className="grid gap-6 rounded-xl border border-border bg-white p-5 sm:p-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
          {formulario}
          <div className="rounded-xl bg-berinjela-50 p-5 sm:p-6">
            <QrCode className="mb-5 size-8 text-berinjela" strokeWidth={1.5} />
            <h3 className="font-semibold">Pareamento pelo celular</h3>
            <ol className="mt-4 space-y-4 text-sm leading-relaxed text-neutro-700">
              {["Informe os dados da sua conta UAZAPI e clique em Conectar número.", "No WhatsApp do celular, abra Dispositivos conectados e toque em Conectar dispositivo.", "Leia o QR Code nesta tela. Quando a linha estiver conectada, abra o Chat."].map((item, i) =>
                <li key={item} className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold">{i + 1}</span>{item}</li>
              )}
            </ol>
            <p className="mt-5 flex gap-2 border-t border-border pt-4 text-xs leading-relaxed text-neutro-500">
              <CircleHelp className="mt-0.5 size-4 shrink-0" /> Se a instância já estiver conectada, as novas mensagens chegam assim que a configuração terminar.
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
                  <Badge tone={n.estado === "conectado" ? "salvia" : "neutral"}><BadgeDot tone={n.estado === "conectado" ? "salvia" : "neutral"} />{n.estado}</Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <IconButton size="toque" title="Verificar conexão" aria-label={`Verificar conexão de ${n.nome}`} disabled={!!ocupado} onClick={() => operar("status", n.id)}>
                  <RefreshCw className={`size-4 ${ocupado === n.id ? "animate-spin" : ""}`} />
                </IconButton>
                {n.estado === "conectado" ? <>
                  <Button variant="secondary" disabled={!!ocupado} onClick={() => operar("sincronizar", n.id)}><Download className="size-4" /> Importar recentes</Button>
                  <IconButton size="toque" tone="destructive" title="Desconectar" aria-label={`Desconectar ${n.nome}`} disabled={!!ocupado}
                    onClick={() => { if (confirm(`Desconectar ${n.nome}? O histórico fica salvo. Os envios desta linha serão interrompidos.`)) void operar("desconectar", n.id); }}>
                    <Power className="size-4" />
                  </IconButton>
                </> : <Button disabled={!!ocupado} onClick={() => operar("conectar", n.id)}><QrCode className="size-4" /> Conectar</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {iniciais.length > 0 && <p className="text-xs text-neutro-500">A importação verifica as 100 mensagens mais recentes da instância. Grupos e mensagens já salvas são ignorados.</p>}
      {erro && iniciais.length > 0 && !adicionar && !editando && !pareamento && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      <Modal open={adicionar} onClose={fechar} title="Adicionar número">{formulario}</Modal>
      <Modal open={!!editando} onClose={fechar} title="Renomear linha">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void operar("renomear", editando?.id, new FormData(e.currentTarget)); }}>
          <Label htmlFor="editar-linha">Nome da linha</Label>
          <Input id="editar-linha" name="nome" defaultValue={editando?.nome} maxLength={60} required />
          {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
          <Button loading={!!ocupado}>Salvar nome</Button>
        </form>
      </Modal>
      <Modal open={!!pareamento} onClose={fechar} title={estado === "conectado" ? "WhatsApp conectado" : "Parear WhatsApp"} maxWidth="max-w-sm">
        <div className="flex flex-col items-center gap-4 text-center text-sm" aria-live="polite">
          {estado === "conectado" ? <>
            <Check className="size-10 rounded-full bg-salvia-bg p-2 text-salvia-text" />
            {pareamento?.telefone && exibirTelefone(pareamento.telefone)}
            <Button onClick={() => router.push("/chat")}>Abrir chat</Button>
          </> : estado === "conectando" ? <>
            {pareamento?.qrcode ? <Image unoptimized src={pareamento.qrcode} alt="QR Code de pareamento do WhatsApp" width={260} height={260} /> : <Loader2 className="size-8 animate-spin" />}
            <p>Abra <strong>Dispositivos conectados</strong> no WhatsApp e leia o QR Code com o celular.</p>
            <p className="text-xs text-neutro-500">Aguardando confirmação…</p>
          </> : <>
            <p>O pareamento expirou. Gere um novo código para continuar.</p>
            <Button loading={!!ocupado} onClick={() => operar("conectar", id)}>Gerar novo QR Code</Button>
          </>}
          {erro && <p role="alert" className="text-erro-text">{erro}</p>}
        </div>
      </Modal>
    </section>
  );
}
