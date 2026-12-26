"use client";

import { useState } from "react";
import { KeyRound, Pencil, QrCode } from "lucide-react";
import { chamarChat, erroChat, type Integracoes } from "@/lib/chat";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Label, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { Credencial, lerCredencial } from "./credencial";

export function ConexoesAgente({ dados, atualizar }: { dados: Integracoes | null; atualizar: (v: Integracoes) => void }) {
  const [editando, editar] = useState<"pix" | "chave" | null>(null);
  const [ocupado, ocupar] = useState(false);
  const [erro, avisar] = useState("");
  const toast = useToast();
  const pix = editando === "pix";
  const configurado = pix ? !!dados?.pix : !!dados?.openai;
  async function salvar(form?: HTMLFormElement) {
    if (!dados || ocupado || !editando) return;
    const valor = form ? lerCredencial(form) : "";
    if (valor === null) return avisar("O preenchimento automático foi bloqueado. Cole a chave diretamente no campo.");
    if (form && !valor) return avisar("Informe a chave.");
    if (!form && !confirm(pix ? "Remover os dados Pix? A equipe precisará concluir esses pagamentos." :
      "Remover a chave da OpenAI e interromper as respostas automáticas?")) return;
    ocupar(true);
    avisar("");
    try {
      if (pix) {
        const r = await chamarChat<Pick<Integracoes,"pix">>({ acao:"pix",
          ...(form ? { cnpj: valor, nome: new FormData(form).get("nome") } : { remover:true }) });
        atualizar({ ...dados, pix: r.pix });
      } else {
        await chamarChat({ acao:"chave", chave: valor, remover: !form });
        atualizar({ ...dados, openai: !!valor });
      }
      editar(null);
      toast(form ? "Chave salva." : "Chave removida.");
    } catch (e) { avisar(erroChat(e)); }
    finally { ocupar(false); }
  }
  return <>
    <div className="divide-y divide-border">
      {(["chave","pix"] as const).map(tipo => {
        const api = tipo === "chave";
        const Icon = api ? KeyRound : QrCode;
        const gerencia = dados?.gerencia && !(api && dados.ambiente);
        const titulo = api ? "API da OpenAI" : "Pix da loja";
        return <div key={tipo} className="flex min-h-16 items-center gap-3 py-2">
          <Icon className="size-[18px] shrink-0 text-neutro-500" />
          <div className="min-w-0 flex-1">
            <h4 className="text-sm font-semibold">{titulo}</h4>
            <p className="mt-0.5 text-xs leading-relaxed text-neutro-500">{!dados ? "Verificando configuração…" :
              api ? dados.openai ? "Chave salva no servidor" : "Sem chave. O atendimento fica com a equipe." :
              !dados.gerencia ? "Somente a administração pode gerenciar o Pix." :
              dados.pix ? `${dados.pix.nome} · CNPJ com final ${dados.pix.final}` : "Cadastre o CNPJ para receber por Pix."}</p>
          </div>
          {gerencia && <IconButton aria-label={api ? "Configurar chave da OpenAI" : "Configurar Pix da loja"}
            onClick={() => { editar(tipo); avisar(""); }}><Pencil /></IconButton>}
        </div>;
      })}
    </div>
    <Modal title={pix ? "Pix da loja" : "Chave da OpenAI"} open={!!editando} onClose={() => { if (!ocupado) editar(null); }} maxWidth="max-w-md">
      <form method="post" className="space-y-4" onSubmit={e => { e.preventDefault(); void salvar(e.currentTarget); }}>
        <p className="text-sm leading-relaxed text-neutro-700">{pix
          ? "O cliente recebe o valor, o nome e a chave depois de confirmar o pedido. Confira o crédito no extrato antes de marcar como pago."
          : "A chave fica criptografada no cofre do servidor. Você pode substituí-la ou removê-la aqui."}</p>
        {pix && <div>
          <Label htmlFor="recebedor">Nome do recebedor</Label>
          <Input name="nome" id="recebedor" required minLength={2} maxLength={80} defaultValue={dados?.pix?.nome} />
        </div>}
        <div>
          <Label htmlFor="chave">{pix ? "Chave Pix (CNPJ)" : configurado ? "Substituir chave da API" : "Chave da API"}</Label>
          <Credencial id="chave" ajuda="chave-ajuda" required placeholder={pix ? "00.000.000/0000-00" : "sk-…"} />
          <p id="chave-ajuda" className="mt-1.5 text-xs leading-relaxed text-neutro-500">A chave salva não aparece neste campo.</p>
        </div>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {configurado && <button type="button" disabled={ocupado} onClick={() => salvar()} className="mr-auto min-h-11 cursor-pointer text-sm font-semibold text-erro-text hover:underline">Remover chave</button>}
          <Button loading={ocupado} type="submit">Salvar chave</Button>
        </div>
      </form>
    </Modal>
  </>;
}
