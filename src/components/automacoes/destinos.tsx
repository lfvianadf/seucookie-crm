"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { autorizarDestino, removerDestino } from "@/lib/actions/automacoes";
import { exibirTelefone } from "@/lib/chat";
import { formatarTelefone, normalizarTelefone } from "@/lib/telefone";
import type { DestinoInterno } from "@/lib/types/chat";
import { Modal } from "@/components/modal";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";

export function Destinos({lista,gerencia,fechar,selecionar}:{
  lista:DestinoInterno[];gerencia:boolean;fechar:()=>void;selecionar:(id:string)=>void;
}){
  const [nome,nomear]=useState(""), [telefone,digitar]=useState("");
  const [erro,avisar]=useState(""), [ocupado,ocupar]=useState(false);
  const toast=useToast();
  return <Modal open title="Números da equipe" onClose={fechar} description="Estes números podem receber mensagens internas e não iniciam atendimento automático de vendas.">
    <ul className="divide-y divide-border">
      {lista.map(d=><li key={d.id} className="flex items-center gap-3 py-2">
        <div className="min-w-0 flex-1 text-sm"><p className="font-semibold wrap-anywhere">{d.nome}</p><p className="text-neutro-500">{exibirTelefone(d.telefone)}</p></div>
        {gerencia && <IconButton aria-label={`Remover ${d.nome} da equipe`} disabled={ocupado} tone="destructive" onClick={async()=>{
          if (!confirm(`Remover a autorização de ${d.nome} para receber mensagens internas?`)) return;
          ocupar(true);avisar("");
          try { await removerDestino(d.id);toast("Autorização removida."); }
          catch { avisar("Confira se esse número ainda está em uso em alguma automação."); }
          finally { ocupar(false); }
        }}><Trash2/></IconButton>}
      </li>)}
    </ul>
    {!gerencia?<p className="mt-3 text-sm">Somente a administração pode autorizar ou remover números.</p>:
      <form className="space-y-4 pt-3" onSubmit={async e=>{
        e.preventDefault();avisar("");ocupar(true);
        try {
          const novo=await autorizarDestino(nome,"55"+normalizarTelefone(telefone));
          selecionar(novo.id);fechar();toast("Número autorizado para a equipe.");
        } catch { avisar("Confira o número com DDD e se ele já está na lista."); }
        finally {ocupar(false);}
      }}>
        <div><Label htmlFor="destino-nome">Pessoa ou setor</Label><Input id="destino-nome" required value={nome} maxLength={60} onChange={e=>nomear(e.target.value)} placeholder="Ex. Cozinha"/></div>
        <div><Label htmlFor="destino-tel">WhatsApp com DDD</Label><Input id="destino-tel" type="tel" required value={telefone} onChange={e=>digitar(formatarTelefone(e.target.value))} placeholder="(84) 90000-0000"/></div>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed">
          <input key={telefone} type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-berinjela"/>
          Confirmo que este número pertence à equipe e pode receber informações de pedidos.
        </label>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
        <div className="flex justify-end"><Button loading={ocupado} disabled={!nome.trim()||normalizarTelefone(telefone).length<10}>Autorizar número</Button></div>
      </form>}
  </Modal>;
}
