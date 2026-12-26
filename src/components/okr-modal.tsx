"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Modal } from "@/components/modal";
import { lerMoeda } from "@/lib/formatacao";
import { PeriodoMeta } from "@/components/periodo-meta";
import { Label, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useToast } from "@/components/ui/toast";
import { criarOkr, atualizarOkr, type ResultadoChave } from "@/lib/actions/okrs";
import { emReais, FONTE, formatarValor, METRICA_LABEL, urlMetas } from "@/lib/okr-metrica";
import { anoValido, rotuloMes } from "@/lib/competencia";
import type { OkrMetrica } from "@/lib/types/database";

type Props = {
  referencia: string;
  inicial?: OkrMetrica;
  okrExistente?: {
    id: string;
    objetivo: string;
    resultados: (ResultadoChave & { id: string })[];
  };
};

function valorAlvo({ metrica, alvo }: { metrica: OkrMetrica; alvo: string }) {
  return emReais(metrica) ? lerMoeda(alvo) : Number(alvo);
}

export function OkrModal({ trigger, ...props }: Props & { trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      {open && <Formulario {...props} fechar={() => setOpen(false)} />}
    </>
  );
}

function Formulario({ referencia, inicial = "vendas", okrExistente, fechar }: Props & { fechar: () => void }) {
  const [periodo, setPeriodo] = useState(referencia);
  const nomeAutomatico = okrExistente?.resultados.map(r => r.descricao).join(" + ");
  const [objetivo, setObjetivo] = useState(
    okrExistente?.objetivo === nomeAutomatico ? "" : okrExistente?.objetivo ?? ""
  );
  const [resultados, setResultados] = useState<{
    id?: string; descricao: string; metrica: OkrMetrica; alvo: string;
  }[]>(() => okrExistente?.resultados.map(({ id, descricao, metrica, alvo }) => ({
    id, descricao: descricao === METRICA_LABEL[metrica] ? "" : descricao, metrica, alvo: String(alvo),
  })) ?? [{ descricao: "", metrica: inicial, alvo: "" }]);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const anual = anoValido(periodo);
  const rotulo = anual ? periodo : rotuloMes(periodo);
  const valor = resultados.length === 1 ? valorAlvo(resultados[0]) : 0;
  const sugestao = resultados.map(r => r.descricao.trim() || METRICA_LABEL[r.metrica]).join(" + ");

  function alterar(indice: number, campo: "descricao" | "metrica" | "alvo", valor: string) {
    setResultados(resultados.map((r, i) => i === indice ? { ...r, [campo]: valor } : r));
  }

  function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    if (resultados.some(r => !(valorAlvo(r) > 0 && valorAlvo(r) <= 9999999999.99))) {
      setErro("Informe um valor positivo de até R$ 9.999.999.999,99. Use o formato 5.000,00 para reais.");
      return;
    }
    if (resultados.some(r => r.metrica === "manual" && !r.descricao.trim() && (!objetivo.trim() || resultados.length > 1))) {
      setErro("Dê um nome ao indicador manual.");
      return;
    }
    const dados = {
      objetivo: objetivo.trim() || sugestao,
      ...(anual ? { ano: periodo } : { mes: periodo }),
      resultados: resultados.map(r => ({
        id: r.id, metrica: r.metrica, alvo: valorAlvo(r),
        descricao: r.descricao.trim() || (r.metrica === "manual" ? objetivo.trim() : METRICA_LABEL[r.metrica]),
      })),
    };
    iniciar(async () => {
      try {
        if (okrExistente) await atualizarOkr({ ...dados, id: okrExistente.id });
        else await criarOkr(dados);
        if (periodo !== referencia) router.push(urlMetas(periodo));
        fechar();
        toast((okrExistente ? "Meta salva para " : "Meta criada para ") + rotulo);
      } catch {
        setErro("Não foi possível salvar. Confira os indicadores e tente novamente.");
      }
    });
  }

  return (
    <Modal open onClose={() => !pendente && fechar()} title={okrExistente ? "Editar meta" : "Nova meta"} maxWidth="max-w-xl">
      <form onSubmit={salvar}>
        <fieldset disabled={pendente} className="min-w-0 space-y-5">
          <PeriodoMeta referencia={periodo} onChange={setPeriodo} />
          {resultados.map((r, i) => {
            const inteiro = r.metrica === "pedidos" || r.metrica === "cookies";
            return (
              <div key={r.id ?? i} className="space-y-3 border-t border-border pt-4">
                <div className="grid items-end gap-3 sm:grid-cols-[1.5fr_1fr_auto]">
                  <div className="min-w-0">
                    <Label htmlFor={"metrica-" + i}>Vincular a</Label>
                    <Select id={"metrica-" + i} value={r.metrica} onChange={e => alterar(i, "metrica", e.target.value)}>
                      {Object.entries(METRICA_LABEL).map(([m, nome]) => <option key={m} value={m}>{nome}</option>)}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor={"alvo-" + i}>{emReais(r.metrica) ? "Valor da meta (R$)" : "Quantidade"}</Label>
                    <Input id={"alvo-" + i} type={emReais(r.metrica) ? "text" : "number"} required step={inteiro ? 1 : 0.01}
                      min={inteiro ? 1 : 0.01} max={9999999999.99} inputMode={inteiro ? "numeric" : "decimal"}
                      value={r.alvo} onChange={e => alterar(i, "alvo", e.target.value)}
                      placeholder={emReais(r.metrica) ? "5.000,00" : "100"} />
                  </div>
                  {resultados.length > 1 && (
                    <IconButton tone="destructive" size="toque" aria-label={"Remover indicador " + (i + 1)}
                      onClick={() => setResultados(resultados.filter((_, indice) => indice !== i))}>
                      <X className="size-4" />
                    </IconButton>
                  )}
                </div>
                <p className="rounded-lg bg-berinjela-50 px-3 py-2.5 text-sm leading-relaxed text-neutro-700">{FONTE[r.metrica]}</p>
                {(r.metrica === "manual" || resultados.length > 1 || okrExistente?.resultados.some(item => item.id === r.id && item.descricao !== METRICA_LABEL[item.metrica])) && (
                  <div>
                    <Label htmlFor={"descricao-" + i}>Nome do indicador</Label>
                    <Input id={"descricao-" + i} value={r.descricao} onChange={e => alterar(i, "descricao", e.target.value)}
                      placeholder={r.metrica === "manual" ? "Ex. Feiras realizadas" : METRICA_LABEL[r.metrica]} />
                  </div>
                )}
              </div>
            );
          })}
          <div>
            <Label htmlFor="okr-objetivo">Nome da meta (opcional)</Label>
            <Input id="okr-objetivo" value={objetivo} onChange={e => setObjetivo(e.target.value)} placeholder={sugestao} />
          </div>
          <Button type="button" variant="secondary" size="sm" disabled={resultados.length >= 100}
            onClick={() => setResultados([...resultados, { metrica: "manual", alvo: "", descricao: "" }])}>
            <Plus className="size-4" />Adicionar indicador
          </Button>
        </fieldset>
        {erro && <p role="alert" className="mt-3 text-sm text-erro-text">{erro}</p>}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <p aria-live="polite" className="mr-auto text-sm font-medium">
            {valor > 0 && Number.isFinite(valor)
              ? formatarValor(valor, resultados[0].metrica) + " em " + rotulo
              : rotulo}
          </p>
          <Button type="button" variant="ghost" onClick={fechar} disabled={pendente}>Cancelar</Button>
          <Button type="submit" loading={pendente}>Salvar meta</Button>
        </div>
      </form>
    </Modal>
  );
}
