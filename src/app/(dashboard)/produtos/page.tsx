import { IconButton } from "@/components/ui/icon-button";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ProdutoModal } from "@/components/produto-modal";
import { Cardapio } from "@/components/cardapio";
import { PageHeader } from "@/components/ui/page-header";
import { calcularCustoReceita } from "@/lib/receita-custo";

export default async function ProdutosPage() {
  const db = await createClient();
  const [{ data: produtos }, { data: fichas }, { data: insumos }, { data: boxItens }, destaque] = await Promise.all([
    db.from("produtos").select("*").order("capitulo").order("nome").throwOnError(),
    db.from("receitas").select("id,nome,rendimento_cookies,receita_insumos(receita_id,insumo_id,quantidade,etapa)").order("nome").throwOnError(),
    db.from("insumos").select("id,nome,unidade_base,custo_medio_por_unidade,estoque_atual").throwOnError(),
    db.from("produto_box_itens").select("box_id,cookie_id").throwOnError(),
    db.from("destaque_site").select("produto_id").maybeSingle(),
  ]);

  const receitas = fichas.map(({ id, nome }) => ({ id, nome }));
  const cookies = produtos.filter(p => p.tipo_produto === "cookie" && !p.codigo_natal && !p.arquivado)
    .map(({ id, nome }) => ({ id, nome }));
  const custos = new Map(fichas.map(r => [r.id, calcularCustoReceita(r, r.receita_insumos, insumos).total.custoPorCookie]));
  const estoque = new Map(produtos.filter(p => !p.arquivado).map(p => [p.id, p.qtd_estoque]));
  const catalogo = produtos.map(p => {
    const ids = boxItens.filter(i => i.box_id === p.id).map(i => i.cookie_id);
    const saldo = p.tipo_produto === "box" ? ids.reduce((s, id) => s + (estoque.get(id) ?? 0), 0) : p.qtd_estoque;
    return { ...p, saldo, ids, custo: p.receita_id ? custos.get(p.receita_id) ?? null : null };
  });

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader title="Cardápio" action={
        <ProdutoModal receitas={receitas} cookiesDisponiveis={cookies}
          trigger={<IconButton aria-label="Novo produto" tone="primary" size="toque" aria-haspopup="dialog"><Plus /></IconButton>} />
      } />
      {destaque.error && (
        <p role="alert" className="mb-5 text-sm text-erro-text">Não foi possível carregar o destaque da semana. Atualize a página para tentar novamente.</p>
      )}
      <Cardapio produtos={catalogo} receitas={receitas} cookies={cookies} destaque={destaque.data?.produto_id} />
    </div>
  );
}
