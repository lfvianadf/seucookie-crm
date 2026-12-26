"use client";

import { useId } from "react";
import { Label, Select } from "@/components/ui/field";

export function CondicoesPedido({ entrega, pagamento, escolherEntrega, escolherPagamento }: {
  entrega: string; pagamento: string; escolherEntrega: (v: string) => void; escolherPagamento: (v: string) => void;
}) {
  const id = useId();
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <Label htmlFor={id+"-receber"}>Entrega ou retirada</Label>
        <Select id={id+"-receber"} value={entrega} onChange={e => {
          escolherEntrega(e.target.value);
          if (pagamento === "Na retirada" && e.target.value !== "Retirada pelo cliente") escolherPagamento("");
        }}>
          <option value="">Escolher modalidade</option>
          <option>Retirada pelo cliente</option>
          <option value="Uber solicitado e pago pelo cliente">Uber do cliente</option>
          <option value="Entrega a combinar com a equipe">Equipe solicita o Uber</option>
        </Select>
      </div>
      <div>
        <Label htmlFor={id+"-pagar"}>Pagamento</Label>
        <Select id={id+"-pagar"} value={pagamento} onChange={e => escolherPagamento(e.target.value)}>
          <option value="">Escolher forma</option>
          <option>Pix</option>
          <option value="Enviar link do cartão">Cartão por link</option>
          {entrega === "Retirada pelo cliente" && <option>Na retirada</option>}
        </Select>
      </div>
    </div>
    {entrega === "Entrega a combinar com a equipe" && <p className="mt-2 text-xs leading-relaxed text-neutro-500">
      Combine o frete com o cliente e anote o endereço nas observações. O total não inclui a corrida.
    </p>}
  </>;
}
