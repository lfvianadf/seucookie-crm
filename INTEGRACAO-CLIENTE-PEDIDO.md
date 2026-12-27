# Checkout do site

A loja usa a chave pública do projeto e registra compras por `criar_pedido_site` ou, com medição autorizada, `criar_pedido_site_medido`. O CRM usa as ações autenticadas para gestão. As regras de acesso preservam os dados dos clientes. O visitante não tem acesso às tabelas de vendas nem à busca de clientes por telefone.

## Contrato

```ts
const { data: pedidoId, error } = await supabase.rpc("criar_pedido_site", {
  p_chave: chaveDaTentativa,
  p_nome: nome.trim(),
  p_telefone: telefone,
  p_itens: itens.map((i) => ({
    produto: i.numero.startsWith("natal-") ? i.numero : i.produtoId,
    quantidade: i.quantidade,
    preco_unitario: Number(i.preco.toFixed(2)),
    composicao: i.composicao?.map((c) => ({
      produto: c.numero.startsWith("natal-") ? c.numero : c.produtoId,
      quantidade: c.quantidade,
    })),
  })),
});
```

- Gere `p_chave` com `crypto.randomUUID()`. Reutilize a chave e os mesmos dados se a conexão cair. Uma nova compra precisa de outra chave.
- O banco normaliza o WhatsApp com DDD e aceita o prefixo brasileiro +55. Reutiliza o cadastro existente sem alterar nem revelar dados de contato.
- O banco confere preço, canal, disponibilidade, quantidade e composição. Cada caixa tem uma linha de quantidade 1. O preço da caixa inclui os acréscimos dos sabores. Somente os cookies de pronta entrega movimentam estoque.
- A venda tem origem `site`, tipo `varejo` e status `novo`. Isso inclui presentes de Natal sob demanda. A aba Encomendas fica reservada para vendas com acerto.
- A chamada retorna o UUID do pedido. Só então limpe o carrinho e abra o WhatsApp com os oito primeiros caracteres, precedidos de `#`. Esse código também funciona na busca da aba Pedidos.
- Em erro, mantenha o carrinho e permita tentar de novo. Uma falha de validação desfaz toda a transação. Uma falha de rede pode ocorrer após a confirmação no servidor.

## Atribuição de campanha

Com permissão, use `criar_pedido_site_medido` com os mesmos quatro argumentos e `p_visita` contendo os UUIDs aleatórios `id` e `visitante`, além de `origem`, `meio`, `campanha` e `conteudo`. A função executa o checkout existente e vincula somente o pedido recém-criado. Uma falha no registro da visita preserva a compra. Reenviar a mesma compra não cria uma segunda conversão.

A função `registrar_eventos_site` recebe `p_visita` e um lote de 1 a 20 eventos com IDs únicos. Os tipos são `pagina`, `clique`, `rolagem`, `adicao` e `checkout`. Somente o banco gera o evento de pedido. Não envie nomes, telefones, textos de formulários, URLs ou identificadores de anúncios nos eventos.

## Verificação local

Com o PGlite disponível ou `PGLITE_MODULE` apontando para seu arquivo de entrada, rode `node --test tests/checkout-site.test.mjs`. O teste usa um banco temporário em memória.
