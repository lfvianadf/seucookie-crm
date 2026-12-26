"use client";

import { useState } from "react";
import { X, Save, Bot, Pencil, Plus, Trash2 } from "lucide-react";
import { Input, Label, Textarea } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { createClient } from "@/lib/supabase/client";
import type { Atalho } from "@/lib/types/chat";
import { useSalvar } from "./configuracao";

const vazio: Atalho = { id: "", codigo: "", titulo: "", mensagem: "", agente: false };

export function GerenciarAtalhos({ atalhos: iniciais, aoMudar }: { atalhos: Atalho[]; aoMudar?: (lista: Atalho[]) => void }) {
  const [atalhos, setAtalhos] = useState(iniciais);
  const [edicao, setEdicao] = useState<Atalho | null>(null);
  const { salvar, salvando, erro, setErro } = useSalvar();
  function atualizar(lista: Atalho[]) {
    setAtalhos(lista);
    aoMudar?.(lista);
  }
  function editar(valor: Atalho | null) {
    setErro("");
    setEdicao(valor);
  }
  const alerta = erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>;
  if (edicao) return (
    <form className="space-y-4" onSubmit={e => {
      e.preventDefault();
      const { id, codigo, mensagem, titulo, agente } = edicao;
      if (["cadastro","cartao","sugerir","atalhos","assumir","agente"].includes(codigo))
        return setErro("O Chat já usa esse comando. Escolha outro atalho.");
      if (atalhos.some(a => a.codigo === codigo && a.id !== id))
        return setErro("Esse atalho já existe. Escolha outro nome.");
      void salvar(async () => {
        const tabela = createClient().from("chat_atalhos");
        const valores = { codigo, mensagem: mensagem.trim(), titulo: titulo.trim(), agente };
        const consulta = id ? tabela.update(valores).eq("id", id) : tabela.insert(valores);
        const { data } = await consulta.select("*").single().throwOnError();
        atualizar([...atalhos.filter(a => a.id !== data.id), data].sort((a,b) => a.codigo.localeCompare(b.codigo)));
        editar(null);
      }, "Resposta salva.");
    }}>
      <h3 className="font-semibold">{edicao.id ? "Editar resposta" : "Nova resposta rápida"}</h3>
      <div className="grid gap-3 sm:grid-cols-[2fr_3fr]">
        <div>
          <Label htmlFor="atalho">Atalho</Label>
          <div className="relative">
            <span aria-hidden className="absolute top-2.5 left-3 text-neutro-500">/</span>
            <Input id="atalho" required className="pl-6!" maxLength={32} value={edicao.codigo} placeholder="retirada"
              onChange={e => setEdicao({ ...edicao, codigo: e.target.value.normalize("NFD").toLowerCase().replace(/[^a-z0-9_-]/g, "") })} />
          </div>
        </div>
        <div><Label htmlFor="titulo-atalho">Título da resposta</Label>
          <Input id="titulo-atalho" required maxLength={70} value={edicao.titulo} placeholder="Combinar retirada"
            onChange={e => setEdicao({ ...edicao, titulo: e.target.value })} />
        </div>
      </div>
      <div><Label htmlFor="texto-atalho">Mensagem pronta</Label>
        <Textarea id="texto-atalho" required maxLength={2000} value={edicao.mensagem} rows={5}
          onChange={e => setEdicao({ ...edicao, mensagem: e.target.value })} />
        <p className="mt-1 text-xs leading-relaxed text-neutro-500">Use <strong>{"{{nome}}"}</strong> para inserir o primeiro nome do contato.</p>
      </div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-berinjela" checked={edicao.agente}
          onChange={e => setEdicao({ ...edicao, agente: e.target.checked })} />
        <span>Permitir que o agente use esta resposta
          <span className="mt-1 block text-xs leading-relaxed text-neutro-500">O agente poderá adaptar o texto e compartilhar os links com clientes. Deixe desmarcado para uso exclusivo da equipe.</span>
        </span>
      </label>
      {alerta}
      <div className="flex items-center justify-end gap-2">
        <IconButton aria-label="Cancelar edição" type="button" disabled={salvando} onClick={() => editar(null)}><X /></IconButton>
        <IconButton aria-label="Salvar resposta" tone="primary" size="toque" type="submit" loading={salvando} disabled={!edicao.codigo || !edicao.titulo.trim() || !edicao.mensagem.trim()}><Save /></IconButton>
      </div>
    </form>
  );

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Respostas rápidas</h3>
      <IconButton aria-label="Nova resposta" tone="primary" size="toque" onClick={() => editar(vazio)}><Plus /></IconButton>
    </div>
    <p className="text-sm leading-relaxed text-neutro-500">Digite <strong>/</strong> na conversa para inserir uma resposta. Revise o texto antes de enviar.</p>
    {alerta}
    <div className="divide-y divide-border">
      {atalhos.map(a => <div className="flex items-center gap-1 py-3" key={a.id}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium [overflow-wrap:anywhere]">
            <span className="text-rosa">/{a.codigo}</span> {a.titulo}
            {a.agente && <span className="inline-flex items-center gap-1 text-xs text-salvia-text"><Bot className="size-3.5" /> Agente</span>}
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-neutro-500 [overflow-wrap:anywhere]">{a.mensagem}</p>
        </div>
        <IconButton aria-label={`Editar /${a.codigo}`} onClick={() => editar(a)} disabled={salvando}><Pencil className="size-4" /></IconButton>
        <IconButton aria-label={`Excluir /${a.codigo}`} tone="destructive" disabled={salvando} onClick={() => {
          if (confirm(`Excluir a resposta /${a.codigo} da equipe?`)) void salvar(async () => {
            await createClient().from("chat_atalhos").delete().eq("id", a.id).select("id").single().throwOnError();
            atualizar(atalhos.filter(item => item.id !== a.id));
          }, "Resposta excluída.");
        }}><Trash2 className="size-4" /></IconButton>
      </div>)}
    </div>
    <p className="border-t border-border pt-3 text-xs leading-relaxed text-neutro-500">Os comandos /cadastro, /cartao, /assumir, /agente e /sugerir aparecem quando a ação está disponível.</p>
  </div>;
}
