import type { SupabaseClient } from "@supabase/supabase-js";
// @deno-types="npm:@modelcontextprotocol/sdk@1.32.2/server/mcp"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export const linkCardapio = "https://www.sigaseucookie.com.br/#cardapio";

type Produto = {
  id: string; nome: string; descricao: string | null; preco: number; tipo_produto: string;
  qtd_estoque: number; qtd_cookies_box: number | null; acrescimo_box: number;
  disponivel: boolean; codigo_natal: string | null; canal: string;
};

// Mesma vitrine do site. Um sabor esgotado ainda é útil para sugerir uma alternativa.
export function cardapio(produtos: Produto[], composicoes: { box_id: string; cookie_id: string }[]) {
  const vitrine = produtos.filter(p => !p.codigo_natal && p.canal !== "encomenda" && p.preco > 0);
  const cookies = vitrine.filter(p => p.tipo_produto === "cookie");
  const caixa = vitrine.find(p => p.tipo_produto === "box");
  const avulsos = cookies.map(p => ({
    id: p.id, nome: p.nome, descricao: p.descricao?.slice(0, 400), preco: Number(p.preco),
    estoque: p.disponivel ? p.qtd_estoque : 0, disponivel: p.disponivel && p.qtd_estoque > 0,
    adicional: Number(p.acrescimo_box ?? 0), unidades: 0, sabores: [] as string[],
  }));
  if (!caixa || !caixa.qtd_cookies_box) return avulsos;
  const permitidos = new Set(composicoes.filter(c => c.box_id === caixa.id).map(c => c.cookie_id));
  const sabores = avulsos.filter(p => p.disponivel && permitidos.has(p.id));
  const estoque = Math.floor(sabores.reduce((n, s) => n + s.estoque, 0) / caixa.qtd_cookies_box);
  return [...avulsos, {
    id: caixa.id, nome: caixa.nome, descricao: caixa.descricao?.slice(0, 400), preco: Number(caixa.preco),
    estoque: caixa.disponivel ? estoque : 0, disponivel: caixa.disponivel && estoque > 0,
    adicional: 0, unidades: caixa.qtd_cookies_box, sabores: sabores.map(s => s.nome),
  }];
}
export type Cardapio = ReturnType<typeof cardapio>;

export function registrarCardapio(server: McpServer, obterBanco: () => Promise<SupabaseClient>) {
  server.registerTool("consultar_cardapio", {
    description: "Consulta o cardápio do site em tempo real, inclusive itens esgotados, sabores permitidos e acréscimos por cookie na caixa. Valores em reais.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async () => {
    const db = await obterBanco();
    const sinal = AbortSignal.timeout(6000);
    const [{ data: produtos }, { data: composicoes }] = await Promise.all([
      db.from("produtos").select("id,nome,descricao,preco,tipo_produto,qtd_estoque,qtd_cookies_box,acrescimo_box,disponivel,codigo_natal,canal")
        .eq("arquivado", false).is("codigo_natal", null).in("canal", ["varejo", "ambos"]).order("numero_receita").abortSignal(sinal).throwOnError(),
      db.from("produto_box_itens").select("box_id,cookie_id").abortSignal(sinal).throwOnError(),
    ]);
    const dados = { link: linkCardapio, produtos: cardapio(produtos, composicoes) };
    return { content: [{ type: "text" as const, text: JSON.stringify(dados) }], structuredContent: dados };
  });
}
