"use client";

import { IconButton } from "@/components/ui/icon-button";
import { useEffect, useState, useTransition } from "react";
import { Plus, AlertCircle } from "lucide-react";
import { Modal } from "@/components/modal";
import { Label, Input, Select, FieldGroup } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { dataLocal, instanteProducao, periodoDasDatas } from "@/lib/competencia";
import { registrarProducao, atualizarProducao } from "@/lib/actions/producao";

type Receita = { id: string; nome: string; rendimento_cookies: number };
type Produto = { id: string; nome: string; receita_id: string | null; tipo_produto: string };

type ProducaoExistente = {
  id: string;
  receita_id: string;
  produto_id: string;
  quantidade_produzida: number;
  data: string;
};

export function ProducaoModal({
  receitas,
  produtos,
  producaoExistente,
  trigger,
  abrirAoEntrar = false,
}: {
  receitas: Receita[];
  produtos: Produto[];
  producaoExistente?: ProducaoExistente;
  trigger?: React.ReactNode;
  abrirAoEntrar?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [receitaId, setReceitaId] = useState(producaoExistente?.receita_id ?? "");
  const [produtoId, setProdutoId] = useState(producaoExistente?.produto_id ?? "");
  const [quantidade, setQuantidade] = useState(
    producaoExistente ? String(producaoExistente.quantidade_produzida) : ""
  );
  const [data, setData] = useState(
    () => dataLocal(producaoExistente ? instanteProducao(producaoExistente.data) : new Date())
  );
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const toast = useToast();

  useEffect(() => {
    if (!abrirAoEntrar) return;
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("nova");
      window.history.replaceState(null, "", url);
      setOpen(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [abrirAoEntrar]);

  function selecionarReceita(id: string) {
    setReceitaId(id);
    const produtoLigado = produtos.find((p) => p.tipo_produto === "cookie" && p.receita_id === id);
    setProdutoId(produtoLigado?.id ?? "");
  }

  function handleSubmit() {
    setErro(null);
    const qtd = Number(quantidade);

    if (!receitaId) {
      setErro("Selecione a receita usada.");
      return;
    }
    if (!produtoId) {
      setErro("Selecione o produto produzido.");
      return;
    }
    if (!Number.isInteger(qtd) || qtd <= 0) {
      setErro("Quantidade inválida.");
      return;
    }

    const periodo = periodoDasDatas(data, data);
    if (!periodo) {
      setErro("Escolha a data da produção.");
      return;
    }
    const registro = producaoExistente && dataLocal(instanteProducao(producaoExistente.data)) === data
      ? producaoExistente.data : periodo.inicio.toISOString();

    startTransition(async () => {
      try {
        if (producaoExistente) {
          await atualizarProducao({
            producaoId: producaoExistente.id,
            receitaId,
            produtoId,
            quantidade: qtd,
            data: registro,
          });
          setOpen(false);
          toast("Produção atualizada, estoque recalculado");
          return;
        }

        await registrarProducao({
          receitaId,
          produtoId,
          quantidade: qtd,
          data: registro,
        });
        setOpen(false);
        setReceitaId("");
        setProdutoId("");
        setQuantidade("");
        toast("Produção registrada, estoque atualizado");
      } catch (e) {
        setErro(
          e instanceof Error && e.message
            ? e.message
            : "Não foi possível salvar. Confira o estoque e tente de novo."
        );
      }
    });
  }

  return (
    <>
      {trigger ? (
        <span onClick={() => setOpen(true)}>{trigger}</span>
      ) : (
        <IconButton aria-label="Registrar produção" tone="primary" size="toque" aria-haspopup="dialog" onClick={() => setOpen(true)}><Plus /></IconButton>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={producaoExistente ? "Editar produção" : "Registrar produção"}
        description={
          producaoExistente
            ? "Ao salvar, o estoque da fornada antiga é estornado e o novo é aplicado."
            : "Baixa os insumos da base, incluindo o recheio. Confirme as finalizações no pedido."
        }
      >
        <FieldGroup className="mb-6">
          <div>
            <Label htmlFor="producao-receita">Receita</Label>
            <Select
              id="producao-receita"
              value={receitaId}
              onChange={(e) => selecionarReceita(e.target.value)}
              autoFocus
            >
              <option value="">Selecione</option>
              {receitas.map((receita) => (
                <option key={receita.id} value={receita.id}>
                  {receita.nome} (rende {receita.rendimento_cookies})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="producao-produto">Produto</Label>
            <Select
              id="producao-produto"
              value={produtoId}
              onChange={(e) => setProdutoId(e.target.value)}
            >
              <option value="">Selecione</option>
              {produtos.filter(p => p.tipo_produto === "cookie" && p.receita_id === receitaId).map((produto) => (
                <option key={produto.id} value={produto.id}>
                  {produto.nome}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-4 min-[445px]:grid-cols-2">
            <div>
              <Label htmlFor="producao-quantidade">Cookies produzidos</Label>
              <Input
                id="producao-quantidade"
                type="number" min="1" step="1" inputMode="numeric"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="producao-data">Data</Label>
              <Input
                id="producao-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
          </div>
        </FieldGroup>

        {erro && (
          <div className="mb-4 flex items-center gap-2 rounded-lg bg-erro-bg px-3 py-2.5 text-sm text-erro-text">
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
            {producaoExistente ? "Salvar alterações" : "Registrar produção"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
