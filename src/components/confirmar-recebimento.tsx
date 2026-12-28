"use client";

import { useId, useState, useTransition } from "react";
import { definirRecebimentoPedido } from "@/lib/actions/caixa";
import { formatarMoeda, lerMoeda } from "@/lib/formatacao";
import { FORMAS_PAGAMENTO, totalComDesconto, type FormaPagamento } from "@/lib/pagamento";
import { Modal } from "./modal";
import type { Pedido } from "./pedido-detalhe-modal";
import { Button } from "./ui/button";
import { Input, Label, Select } from "./ui/field";
import { useToast } from "./ui/toast";

export function ConfirmarRecebimento({ pedido, entregar = false, atualizar, fechar }: {
  pedido: Pedido;
  entregar?: boolean;
  atualizar: (pedido: Pedido) => void;
  fechar: () => void;
}) {
  const campo = useId();
  const [forma, escolher] = useState<FormaPagamento | "">("");
  const [textoDesconto, setTextoDesconto] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const valor = pedido.valor_liquido_recebido ?? pedido.valor_total;
  const desconto = textoDesconto === null ? 0 : lerMoeda(textoDesconto);
  const limite = Math.min(valor, pedido.valor_total);
  const invalido = textoDesconto !== null && !(desconto > 0 && desconto < limite);
  const total = totalComDesconto(valor, desconto);
  const entraAgora = entregar || pedido.status === "entregue";

  function salvar() {
    if (!forma || pendente || invalido) return;
    setErro("");
    iniciar(async () => {
      try {
        const resposta = await definirRecebimentoPedido({
          id: pedido.id, recebido: true, valor, versao: pedido.updated_at, formaPagamento: forma, desconto, entregar,
        });
        if (!resposta.pedido) return setErro(resposta.erro);
        atualizar({ ...pedido, ...resposta.pedido });
        fechar();
        toast(entregar ? "Pagamento confirmado e pedido entregue." : "Pagamento confirmado.");
      } catch {
        setErro("Não foi possível confirmar. Atualize a ficha e confira o pagamento antes de tentar de novo.");
      }
    });
  }

  return (
    <Modal open onClose={() => { if (!pendente) fechar(); }} maxWidth="max-w-md"
      title={entregar ? "Confirmar entrega" : "Confirmar recebimento"}
      description={`${pedido.clientes?.nome ?? "Cliente avulso"} · #${pedido.id.slice(0, 8)}`}
      rodape={<div className="flex w-full flex-wrap justify-end gap-2 max-sm:[&>button]:grow">
        <Button type="button" variant="ghost" disabled={pendente} onClick={fechar}>Cancelar</Button>
        <Button type="submit" form={campo + "-form"} disabled={!forma || invalido} loading={pendente}>
          {entregar ? "Recebi e entreguei" : pedido.pagamento_recebido ? "Salvar forma de pagamento" : "Já recebi"}
        </Button>
      </div>}>
      <form id={campo + "-form"} className="space-y-4 sm:space-y-5" onSubmit={e => { e.preventDefault(); salvar(); }}>
        {!pedido.pagamento_recebido && <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span id={campo + "-pergunta"} className="text-sm font-semibold">Teve algum desconto?</span>
            <div role="group" aria-labelledby={campo + "-pergunta"} className="inline-flex shrink-0 rounded-xl border border-border p-1">
              {[false, true].map(sim => (
                <button key={String(sim)} type="button" disabled={pendente} aria-pressed={(textoDesconto !== null) === sim}
                  onClick={() => setTextoDesconto(sim ? textoDesconto ?? "" : null)}
                  className="min-h-11 min-w-12 rounded-lg px-2 text-sm font-semibold text-neutro-700 transition-colors hover:bg-berinjela-50 aria-pressed:bg-berinjela aria-pressed:text-white sm:min-h-9 sm:min-w-14">
                  {sim ? "Sim" : "Não"}
                </button>
              ))}
            </div>
          </div>
          {textoDesconto !== null && <div>
            <Label htmlFor={campo + "-desconto"}>Valor do desconto (R$)</Label>
            <Input id={campo + "-desconto"} inputMode="decimal" required autoFocus disabled={pendente} placeholder="0,00"
              className="focus-visible:outline-offset-0!" value={textoDesconto} onChange={e => setTextoDesconto(e.target.value)}
              aria-invalid={!!textoDesconto && invalido} aria-describedby={invalido ? campo + "-limite" : undefined} />
            {invalido && <p id={campo + "-limite"} className={`mt-1.5 text-xs ${textoDesconto ? "text-erro-text" : "text-neutro-500"}`}>
              Informe um valor maior que zero e menor que {formatarMoeda(limite)}.
            </p>}
          </div>}
        </div>}
        <div aria-live="polite" className="space-y-2 rounded-xl bg-berinjela-50 px-4 py-3 text-sm">
          {(textoDesconto !== null || pedido.valor_liquido_recebido != null) && <>
            <div className="flex flex-wrap justify-between gap-2 text-neutro-700">
              <span>{pedido.valor_liquido_recebido == null ? "Subtotal" : "Valor líquido do iFood"}</span>
              <span>{formatarMoeda(valor)}</span>
            </div>
            {textoDesconto !== null && <div className="flex flex-wrap justify-between gap-2 text-neutro-700">
              <span>Desconto</span><span>{invalido ? "—" : "− " + formatarMoeda(desconto)}</span>
            </div>}
          </>}
          <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
            <span>{pedido.pagamento_recebido ? "Valor recebido" : "Total a receber"}</span>
            <strong className="text-xl tracking-tight">{invalido ? "—" : formatarMoeda(total)}</strong>
          </div>
        </div>
        <div>
          <Label htmlFor={campo}>Forma de pagamento</Label>
          <Select id={campo} required className="focus-visible:outline-offset-0!" disabled={pendente} value={forma}
            onChange={e => escolher(e.target.value as FormaPagamento)}>
            <option value="">Selecione como recebeu</option>
            {Object.entries(FORMAS_PAGAMENTO).map(([id, nome]) =>
              (id !== "ifood" || pedido.origem === "ifood") && <option key={id} value={id}>{nome}</option>)}
          </Select>
          <p className="mt-2 text-sm leading-relaxed text-neutro-700">
            {pedido.pagamento_recebido ? "O recebimento já foi confirmado. Registre como o cliente pagou."
              : pedido.pagamento_recebido === null ? "Este pedido é anterior à abertura do caixa. Só confirme se o dinheiro ainda não faz parte do saldo."
              : entraAgora ? "Só confirme se já recebeu o total acima."
              : "Só confirme se já recebeu. O valor entrará no caixa na entrega."}
          </p>
        </div>
        {erro && <p role="alert" className="text-sm text-erro-text">{erro}</p>}
      </form>
    </Modal>
  );
}
