"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";
import { Modal } from "@/components/modal";
import { Label, Input, Select, FieldGroup } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { criarCustoMensal, atualizarCustoMensal, encerrarCustoMensal } from "@/lib/actions/financeiro";
import { mesAtual, rotuloMes } from "@/lib/competencia";
import type { TipoCusto } from "@/lib/types/database";

const TIPO_LABEL: Record<TipoCusto, string> = {
  unica: "Uma vez",
  recorrente: "Todo mês",
  parcelado: "Parcelado",
};

type CustoExistente = {
  id: string;
  descricao: string;
  valor: number;
  tipo: TipoCusto;
  parcelas: number | null;
  unidades_maquinario: number | null;
};

export function CustoMensalModal({
  mes,
  custoExistente,
  maquinario = false,
  trigger,
}: {
  mes: string;
  custoExistente?: CustoExistente;
  maquinario?: boolean;
  trigger: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [tipo, setTipo] = useState<TipoCusto>(custoExistente?.tipo ?? "unica");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      try {
        if (custoExistente) {
          await atualizarCustoMensal(custoExistente.id, formData);
        } else {
          await criarCustoMensal(formData);
          formRef.current?.reset();
        }
        setOpen(false);
        toast(custoExistente ? "Custo salvo" : "Custo lançado");
      } catch (e) {
        setErro(
          e instanceof Error && e.message
            ? e.message
            : "Não foi possível salvar."
        );
      }
    });
  }

  return (
    <>
      <span onClick={() => {
        setTipo(custoExistente?.tipo ?? "unica");
        setErro(null);
        setOpen(true);
      }}>{trigger}</span>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={maquinario
          ? (custoExistente ? "Editar equipamento" : "Cadastrar equipamento")
          : (custoExistente ? "Editar custo" : "Novo custo")}
        description={
          maquinario ? "A compra entra no patrimônio e nos custos. Confirme o pagamento no Financeiro para descontar do caixa."
            : custoExistente ? "A edição vale para todas as parcelas. Pagamentos já registrados mantêm o valor original." : "Insumos e equipamentos já entram pelo cadastro da compra. Marque o custo como pago quando o dinheiro sair."
        }
        maxWidth="max-w-md"
      >
        <form ref={formRef} onSubmit={handleSubmit}>
          {custoExistente && <input type="hidden" name="mes" value={mes} />}
          <FieldGroup className="mb-6">
            <div>
              <Label htmlFor="custo-descricao">{maquinario ? "Equipamento" : "Descrição"}</Label>
              <Input
                id="custo-descricao"
                name="descricao"
                defaultValue={custoExistente?.descricao}
                placeholder={maquinario ? "Ex. Forno elétrico" : "ex: Energia, Aluguel, Taxa da maquininha"}
                required
                autoFocus
              />
            </div>

            {!custoExistente && (
              <div>
                <Label htmlFor="custo-mes">{maquinario ? "Mês da compra" : "Mês inicial"}</Label>
                <Input id="custo-mes" name="mes" type="month" defaultValue={mes} required />
              </div>
            )}

            <div>
              <Label htmlFor="custo-valor">
                {tipo === "parcelado" ? "Valor da parcela (R$)" : maquinario ? "Valor total da compra (R$)" : "Valor (R$)"}
              </Label>
              <Input
                id="custo-valor"
                name="valor"
                type="number"
                step="0.01"
                min={maquinario ? 0.01 : 0}
                inputMode="decimal"
                defaultValue={custoExistente?.valor}
                required
              />
            </div>

            <div>
              <Label>{maquinario ? "Pagamento" : "Como se repete"}</Label>
              {/* botões em vez de select: são três opções e a escolha muda o
                  resto do formulário, então precisa estar toda à vista */}
              <div className="flex gap-2">
                {(Object.keys(TIPO_LABEL) as TipoCusto[]).filter((valor) => !maquinario || valor !== "recorrente").map((valor) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setTipo(valor)}
                    aria-pressed={tipo === valor}
                    className={`min-h-11 flex-1 cursor-pointer rounded-lg border px-2 text-sm font-medium transition-colors duration-150 ${
                      tipo === valor
                        ? "border-rosa bg-rosa/10 text-berinjela"
                        : "border-border-strong text-neutro-500 hover:bg-berinjela-50"
                    }`}
                  >
                    {maquinario && valor === "unica" ? "À vista" : TIPO_LABEL[valor]}
                  </button>
                ))}
              </div>
              <input type="hidden" name="tipo" value={tipo} />
              <p className="mt-1.5 text-xs text-neutro-500">
                {tipo === "unica" && "Cai só neste mês."}
                {tipo === "recorrente" &&
                  "Aparece sozinho todo mês. Dá pra encerrar depois sem perder o histórico."}
                {tipo === "parcelado" &&
                  "Aparece pelos próximos meses e some sozinho quando acabar."}
              </p>
            </div>

            {tipo === "parcelado" && (
              <div>
                <Label htmlFor="custo-parcelas">Número de parcelas</Label>
                <Input
                  id="custo-parcelas"
                  name="parcelas"
                  type="number"
                  min={2}
                  inputMode="numeric"
                  defaultValue={custoExistente?.parcelas ?? ""}
                  placeholder="ex: 10"
                  required
                />
              </div>
            )}
            {tipo !== "recorrente" ? (
              <div>
                <Label htmlFor="custo-unidades">
                  {maquinario ? "Quantidade de equipamentos" : "Unidades no maquinário (opcional)"}
                </Label>
                <Input id="custo-unidades" name="unidades_maquinario" type="number" min={1}
                  inputMode="numeric" required={maquinario}
                  defaultValue={custoExistente?.unidades_maquinario ?? (maquinario ? 1 : "")}
                  aria-describedby="custo-unidades-ajuda" />
                <p id="custo-unidades-ajuda" className="mt-1 text-xs text-neutro-500">
                  {maquinario ? "Unidades incluídas no valor da compra." : "Preencha para incluir esta compra no patrimônio. Deixe vazio para mantê-la apenas no Financeiro."}
                </p>
              </div>
            ) : (
              <input type="hidden" name="unidades_maquinario" value="" />
            )}
          </FieldGroup>

          {erro && (
            <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {erro}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border pt-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" loading={isPending}>
              Salvar
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function EncerrarCusto({ id, descricao, meses }: { id: string; descricao: string; meses: string[] }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Encerrar</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={"Encerrar " + descricao + "?"}
        description="Os meses anteriores serão preservados. A cobrança para no mês seguinte ao escolhido.">
        <form action={async dados => {
          try {
            await encerrarCustoMensal(id, String(dados.get("mes")));
            setOpen(false);
            toast("Recorrência encerrada");
          } catch {
            toast("Não foi possível encerrar o custo.", "error");
          }
        }}>
          <Label htmlFor="ultimo-mes">Último mês de cobrança</Label>
          <Select id="ultimo-mes" name="mes" defaultValue={meses.includes(mesAtual()) ? mesAtual() : meses[meses.length - 1]}>
            {meses.map(m => <option key={m} value={m}>{rotuloMes(m)}</option>)}
          </Select>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
            <SubmitButton>Confirmar encerramento</SubmitButton>
          </div>
        </form>
      </Modal>
    </>
  );
}
