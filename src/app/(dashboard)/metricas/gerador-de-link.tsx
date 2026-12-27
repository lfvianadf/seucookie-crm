"use client";

import { useRef, useState } from "react";
import { Check, Copy, Link2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";

const canais = [
  ["instagram", "paid_social", "Instagram · anúncio"],
  ["meta", "paid_social", "Meta Ads · várias redes"],
  ["facebook", "paid_social", "Facebook · anúncio"],
  ["instagram", "social", "Instagram · orgânico"],
  ["facebook", "social", "Facebook · orgânico"],
  ["whatsapp", "mensagem", "WhatsApp"],
];

function etiqueta(texto: string) {
  if (/@|:\/\/|\d{10,}/.test(texto.replace(/[() +.-]/g, ""))) return "";
  return texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function GeradorDeLink() {
  const modal = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const [canal, setCanal] = useState(0);
  const [destino, setDestino] = useState("/#cardapio");
  const [nome, setNome] = useState("");
  const [peca, setPeca] = useState("");
  const [aviso, setAviso] = useState("");
  const [origem, meio] = canais[canal];
  const campanha = etiqueta(nome);
  const conteudo = etiqueta(peca);
  const invalido = (nome.trim() && !campanha) || (peca.trim() && !conteudo);
  const url = new URL(destino, "https://www.sigaseucookie.com.br");
  url.searchParams.set("utm_source", origem);
  url.searchParams.set("utm_medium", meio);
  url.searchParams.set("utm_campaign", campanha);
  if (conteudo) url.searchParams.set("utm_content", conteudo);
  const link = campanha && !invalido ? url.href : "";

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setAviso("Link copiado.");
    } catch {
      campo.current?.focus();
      campo.current?.select();
      setAviso("Selecione e copie o link acima.");
    }
  }

  return (
    <>
      <Button type="button" aria-haspopup="dialog" onClick={() => { setAviso(""); modal.current?.showModal(); }}>
        <Link2 size={18} /> Criar link de campanha
      </Button>
      <dialog ref={modal} aria-labelledby="titulo-link" onChange={() => setAviso("")}
        className="m-auto max-h-[90dvh] w-[min(34rem,calc(100%-2rem))] rounded-2xl p-5 text-berinjela backdrop:bg-berinjela/50 sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <h2 id="titulo-link" className="text-xl font-bold tracking-tight">Link de campanha</h2>
          <Button type="button" variant="ghost" aria-label="Fechar" className="size-11 shrink-0 !p-0" onClick={() => modal.current?.close()}><X size={20} /></Button>
        </div>
        <p className="mb-5 text-sm text-neutro-500">Cole o link no anúncio, na bio ou no story. Use um nome diferente para cada campanha e identifique cada publicação.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <Label htmlFor="canal">Canal</Label>
            <Select id="canal" value={canal} onChange={e => setCanal(Number(e.target.value))}>
              {canais.map(([, , label], i) => <option key={label} value={i}>{label}</option>)}
            </Select>
          </div>
          <div className="min-w-0">
            <Label htmlFor="destino">Destino</Label>
            <Select id="destino" value={destino} onChange={e => setDestino(e.target.value)}>
              <option value="/#cardapio">Cardápio</option>
              <option value="/#combos">Monte sua caixa</option>
              <option value="/#encomendas">Encomendas</option>
              <option value="/">Início da loja</option>
              <option value="/conheca">Conheça</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="nome-campanha">Campanha</Label>
            <Input id="nome-campanha" maxLength={60} required value={nome} placeholder="Natal 2026" onChange={e => setNome(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="peca">Publicação (opcional)</Label>
            <Input id="peca" maxLength={60} value={peca} placeholder="Story da caixa" onChange={e => setPeca(e.target.value)} />
          </div>
        </div>
        <p className={`mt-2 text-xs ${invalido ? "text-erro-text" : "text-neutro-500"}`}>Use letras e números. Deixe de fora dados pessoais e endereços da web.</p>
        <textarea aria-label="Link para divulgação" readOnly value={link} ref={campo} rows={4}
          placeholder="O link aparece quando você preencher a campanha."
          className="mt-5 w-full resize-none rounded-xl border border-border bg-neutro-50 p-3 text-sm break-all" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm">{aviso}</p>
          <Button type="button" disabled={!link} className="max-sm:w-full" onClick={copiar}>
            {aviso === "Link copiado." ? <Check size={16} /> : <Copy size={16} />} Copiar link
          </Button>
        </div>
      </dialog>
    </>
  );
}
