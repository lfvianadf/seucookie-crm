// @deno-types="npm:@modelcontextprotocol/sdk@1.32.2/client/index"
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
// @deno-types="npm:@modelcontextprotocol/sdk@1.32.2/inMemory"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
// @deno-types="npm:@modelcontextprotocol/sdk@1.32.2/server/mcp"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type Cardapio, registrarCardapio } from "./cardapio.ts";

// A mesma ferramenta MCP do CRM, isolada no servidor. Não expõe ao modelo o
// token da loja, os dados das conversas nem as operações administrativas.
export async function consultarCardapio(db: SupabaseClient): Promise<Cardapio> {
  const server = new McpServer({ name: "seucookie-cardapio", version: "1.0.0" });
  registrarCardapio(server, async () => db);
  const cliente = new Client({ name: "seucookie-whatsapp", version: "1.0.0" });
  const [local, remoto] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remoto);
    await cliente.connect(local);
    const resultado = await cliente.callTool({ name: "consultar_cardapio", arguments: {} });
    const produtos = (resultado.structuredContent as { produtos?: Cardapio } | undefined)?.produtos;
    if (resultado.isError || !Array.isArray(produtos)) throw new Error("Cardápio indisponível.");
    return produtos as Cardapio;
  } finally {
    await cliente.close();
    await server.close();
  }
}
