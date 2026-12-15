# Integração da loja com o CRM

As aplicações usam o mesmo projeto Supabase. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` no ambiente da loja. Mantenha as chaves administrativas fora do navegador.

## Cardápio

A vitrine lê `produtos` com a chave pública. O banco só libera itens disponíveis dos canais `varejo` e `ambos`. A loja usa o UUID do produto para vendê-lo. O número da receita serve para exibição e pode se repetir.

- Cookies avulsos usam `preco` e `qtd_estoque`.
- A caixa usa `preco` como base. Some `acrescimo_box` de cada sabor multiplicado pela quantidade. `produto_box_itens` define os sabores permitidos e `qtd_cookies_box` define a quantidade por caixa. Quando nula, a composição é livre.
- Produtos de Natal têm `codigo_natal` para vincular opções da vitrine, inclusive carrinhos já salvos. São feitos sob demanda e ficam fora das listas de estoque regular. Os sabores de 50 g são componentes exclusivos da caixa.

## Pedidos

Consulte [o contrato do checkout](./INTEGRACAO-CLIENTE-PEDIDO.md). A aba Pedidos acompanha as inserções do site pelo Realtime e consulta a venda completa com a sessão do CRM. Os filtros de mês e busca continuam valendo.
