"use client";

import { Modal } from "./modal";
import { Button } from "./ui/button";

export type Acao = {
  titulo: string;
  texto: string;
  botao: string;
  destrutiva?: boolean;
  confirmar: () => void;
};

export function Confirmacao({ acao, fechar }: { acao: Acao; fechar: () => void }) {
  return (
    <Modal open title={acao.titulo} onClose={fechar} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed wrap-anywhere text-neutro-700">{acao.texto}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={fechar}>Cancelar</Button>
        <Button type="button" variant={acao.destrutiva ? "destructive" : "primary"}
          onClick={() => { fechar(); acao.confirmar(); }}>{acao.botao}</Button>
      </div>
    </Modal>
  );
}
