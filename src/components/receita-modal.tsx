"use client";

import { useState, useTransition } from "react";
import { X, AlertCircle } from "lucide-react";
import { Modal } from "@/components/modal";
import { Label, Input, Select, FieldGroup } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  criarReceita,
  atualizarReceita,
  type IngredienteReceita,
} from "@/lib/actions/receitas";
import { agruparPorCategoria } from "@/lib/categoria-insumo";
import type { DadosOperacionais } from "./operacional";
import { calcularCustoReceita, etapaPadrao } from "@/lib/receita-custo";
import type { EtapaReceita } from "@/lib/types/database";
import { ResumoCustos } from "./receita-custo-modal";

type Insumo = DadosOperacionais["insumos"][number];

function quantidadeValida(q: number) {
  return Number.isFinite(q) && q > 0 && Number(q.toFixed(3)) === q;
}

type ReceitaExistente = {
  id: string;
  nome: string;
  rendimento_cookies: number;
  itens: IngredienteReceita[];
};

export function ReceitaModal({
  insumos,
  receitaExistente,
  trigger,
  open: openControlado,
  onOpenChange,
}: {
  insumos: Insumo[];
  receitaExistente?: ReceitaExistente;
  trigger?: React.ReactNode;
  /** controlado por quem chama — usado quando outro modal precisa
   *  fechar antes deste abrir */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openInterno, setOpenInterno] = useState(false);
  const open = openControlado ?? openInterno;
  const setOpen = onOpenChange ?? setOpenInterno;
  const [nome, setNome] = useState(receitaExistente?.nome ?? "");
  const [rendimento, setRendimento] = useState(
    String(receitaExistente?.rendimento_cookies ?? "")
  );
  const [linhas, setLinhas] = useState(() =>
    receitaExistente?.itens.map(i => ({ ...i, quantidade: String(i.quantidade) })) ?? []
  );
  const [insumoSelecionado, setInsumoSelecionado] = useState("");
  const [quantidadeSelecionada, setQuantidadeSelecionada] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  const selecionado = insumos.find((i) => i.id === insumoSelecionado);
  const insumoUnidade = selecionado?.unidade_base;
  const itens = linhas.map(i => ({ ...i, quantidade: Number(i.quantidade) }));
  const custos = calcularCustoReceita({ rendimento_cookies: Number(rendimento) }, itens, insumos);

  function adicionarItem() {
    if (!selecionado) return setErro("Selecione um insumo.");
    const quantidade = Number(quantidadeSelecionada);
    if (!quantidadeValida(quantidade)) return setErro("Informe uma quantidade positiva com até três casas decimais.");
    const padrao = etapaPadrao(selecionado.categoria);
    const existente = itens.find(i => i.insumo_id === insumoSelecionado);
    // A segunda linha do mesmo insumo pode ser uma cobertura além do recheio.
    const etapa = !existente ? padrao : existente.etapa === "producao" ? "finalizacao" : "producao";
    if (itens.some(i => i.insumo_id === insumoSelecionado && i.etapa === etapa)
      || (etapa === "finalizacao" && ["embalagens", "custos"].includes(selecionado.categoria))) {
      return setErro("Este insumo já está na ficha. Edite a quantidade na linha existente.");
    }
    setErro(null);
    setLinhas([...linhas, { insumo_id: insumoSelecionado, quantidade: quantidadeSelecionada, etapa }]);
    setInsumoSelecionado("");
    setQuantidadeSelecionada("");
  }

  function editarItem(indice: number, dados: Partial<typeof linhas[number]>) {
    setLinhas(linhas.map((item, i) => i === indice ? { ...item, ...dados } : item));
  }

  function handleSubmit() {
    setErro(null);
    const rendimentoNum = Number(rendimento);

    if (!nome.trim()) {
      setErro("Nome é obrigatório.");
      return;
    }
    if (!Number.isInteger(rendimentoNum) || rendimentoNum <= 0) {
      setErro("Informe um rendimento inteiro maior que zero.");
      return;
    }
    if (insumoSelecionado || quantidadeSelecionada) {
      setErro("Adicione o insumo selecionado ou limpe a seleção.");
      return;
    }
    if (!itens.some(i => i.etapa === "producao")) {
      setErro("Adicione ao menos um insumo de produção.");
      return;
    }
    if (itens.some(i => !quantidadeValida(i.quantidade))) {
      setErro("Use quantidades positivas com até três casas decimais.");
      return;
    }

    startTransition(async () => {
      try {
        if (receitaExistente) {
          await atualizarReceita({
            id: receitaExistente.id,
            nome: nome.trim(),
            rendimento_cookies: rendimentoNum,
            itens,
          });
        } else {
          await criarReceita({
            nome: nome.trim(),
            rendimento_cookies: rendimentoNum,
            itens,
          });
        }
        setOpen(false);
        toast(receitaExistente ? "Receita salva" : "Receita criada");
        if (!receitaExistente) {
          setNome("");
          setRendimento("");
          setLinhas([]);
        }
      } catch {
        setErro("Não foi possível salvar. Tente novamente.");
      }
    });
  }

  return (
    <>
      {trigger && <span onClick={() => setOpen(true)}>{trigger}</span>}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={receitaExistente ? "Editar receita" : "Nova receita"}
        description="Informe as quantidades por receita. Massa e recheio entram na produção. A finalização é uma sugestão para o pedido."
        maxWidth="max-w-xl"
      >
        <FieldGroup className="mb-6">
          <div className="grid items-end gap-4 sm:grid-cols-[1.5fr_1fr]">
            <div>
              <Label htmlFor="receita-nome">Nome</Label>
              <Input
                id="receita-nome"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="receita-rendimento">Rendimento (cookies)</Label>
              <Input
                id="receita-rendimento"
                type="number" min="1" step="1" inputMode="numeric"
                value={rendimento}
                onChange={(e) => setRendimento(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="receita-insumo">Insumos</Label>
            <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_auto]">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <Select id="receita-insumo"
                  value={insumoSelecionado}
                  onChange={(e) => { setInsumoSelecionado(e.target.value); if (!e.target.value) setQuantidadeSelecionada(""); }}
                >
                  <option value="">Selecione o insumo</option>
                  {agruparPorCategoria(insumos.filter(i => !i.arquivado)).map((grupo) => (
                    <optgroup key={grupo.categoria} label={grupo.label}>
                      {grupo.itens.map((insumo) => (
                        <option key={insumo.id} value={insumo.id}>
                          {insumo.nome} ({insumo.unidade_base})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </div>
              <div className="relative min-w-0">
                <Input
                  type="number"
                  step="0.001" inputMode="decimal"
                  value={quantidadeSelecionada}
                  onChange={(e) => setQuantidadeSelecionada(e.target.value)}
                  placeholder="Qtd." aria-label="Quantidade do insumo" min="0.001"
                  className={insumoUnidade ? "pr-9!" : undefined}
                />
                {insumoUnidade && (
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutro-400">
                    {insumoUnidade}
                  </span>
                )}
              </div>
              <Button type="button" variant="secondary" onClick={adicionarItem}>
                Adicionar
              </Button>
            </div>

            {itens.length > 0 && (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {linhas.map((item, indice) => {
                  const insumo = insumos.find((i) => i.id === item.insumo_id);
                  const nome = insumo?.nome ?? "Insumo indisponível";
                  const duasEtapas = itens.some((i, j) => j !== indice && i.insumo_id === item.insumo_id);
                  return (
                    <li key={item.insumo_id + item.etapa}
                      className="grid grid-cols-[minmax(0,1fr)_8rem_auto] items-center gap-2 px-2 py-3 text-sm sm:grid-cols-[1fr_6rem_9rem_auto]">
                      <span className="col-span-3 font-medium wrap-anywhere sm:col-span-1">
                        {nome} ({insumo?.unidade_base}){insumo?.arquivado && " · Arquivado"}
                      </span>
                      <Input type="number" step="0.001" min="0.001" inputMode="decimal" className="px-2!"
                        aria-label={`Quantidade de ${nome} na ${item.etapa === "producao" ? "produção" : "finalização"}`}
                        value={item.quantidade}
                        onChange={e => editarItem(indice, { quantidade: e.target.value })} />
                      <Select aria-label={`Etapa de ${nome}`} value={item.etapa} disabled={duasEtapas} className="pl-2! disabled:opacity-100!"
                        onChange={e => editarItem(indice, { etapa: e.target.value as EtapaReceita })}>
                        <option value="producao">Produção</option>
                        <option value="finalizacao" disabled={insumo?.arquivado || insumo?.categoria === "embalagens" || insumo?.categoria === "custos"}>Finalização</option>
                      </Select>
                      <button
                        type="button"
                        onClick={() => setLinhas(linhas.filter((_, i) => i !== indice))}
                        aria-label={`Remover ${nome} da ${item.etapa === "producao" ? "produção" : "finalização"}`}
                        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutro-400 transition-colors duration-150 hover:bg-erro-bg hover:text-erro"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {itens.length > 0 && <div className="rounded-2xl bg-berinjela-50 p-3"><ResumoCustos custos={custos} /></div>}
        </FieldGroup>

        {erro && (
          <div role="alert" className="mb-4 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {erro}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSubmit} loading={isPending}>
            Salvar receita
          </Button>
        </div>
      </Modal>
    </>
  );
}
