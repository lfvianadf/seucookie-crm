# Integração da loja com o CRM

As aplicações usam o mesmo projeto Supabase. Configure `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` no ambiente da loja. Mantenha as chaves administrativas fora do navegador.

## Cardápio

A vitrine lê `produtos` com a chave pública. O banco só libera itens disponíveis dos canais `varejo` e `ambos`. O checkout identifica cada produto pelo UUID ou pelo `codigo_natal` da variante sazonal. O número da receita serve para exibição e pode se repetir.

- Cookies avulsos usam `preco` e `qtd_estoque`.
- A caixa usa `preco` como base. Some `acrescimo_box` de cada sabor multiplicado pela quantidade. `produto_box_itens` define os sabores permitidos e `qtd_cookies_box` define a quantidade por caixa. A foto do combo de quatro cookies apresenta as opções de sabor. A loja mostra a embalagem animada durante a montagem.
- Produtos de Natal têm `codigo_natal` para vincular opções da vitrine, inclusive carrinhos já salvos. São feitos sob demanda e ficam fora das listas de estoque regular. Os sabores de 50 g são componentes exclusivos da caixa.

## Seleção e disponibilidade

Em **Cardápio**, toque em **Selecionar** e marque um ou mais produtos. **Selecionar todos** vale para o resultado da busca e do filtro atuais. Alterar a busca ou o filtro limpa a seleção.

- **No site** altera a disponibilidade atual. Movimentações de estoque podem recalcular esse valor. A caixa comum usa o estoque dos sabores vinculados. Na caixa natalina, habilite a caixa e os sabores permitidos.
- **Arquivar** retira o produto do cardápio ativo, da loja e das sugestões do WhatsApp. O estoque, as fotos, as composições e o histórico permanecem salvos. Enquanto `arquivado` for verdadeiro, uma reposição não poderá reativar o produto.
- Em **Arquivados**, marque os produtos e toque em **Restaurar**. Confira a disponibilidade no site. Os avulsos voltam ocultos e as caixas comuns seguem o estoque dos sabores ativos.
- **Excluir** apaga os cadastros selecionados de forma permanente. Se houver vínculo com pedidos, produções, acertos ou perdas, a seleção inteira será preservada.

## Destaque da semana

Em **Cardápio → Destaque da semana**, escolha um sabor ou **Rodízio automático** e clique em **Salvar destaque**. A loja consulta o cardápio e o destaque a cada carregamento da página inicial e de `/conheca`. O cache semanal guarda apenas a referência do rodízio automático, que muda na segunda-feira no horário de Natal.

A equipe do CRM pode atualizar o único registro de `destaque_site`. Um `produto_id` nulo ativa o rodízio. Somente cookies avulsos em estoque, com preço positivo e disponíveis no varejo regular, podem ser fixados. A loja volta ao rodízio enquanto o sabor estiver indisponível e recupera a escolha na reposição. A exclusão do produto limpa a escolha.

## Pedidos

Consulte [o contrato do checkout](./INTEGRACAO-CLIENTE-PEDIDO.md). A aba Pedidos acompanha as inserções do site pelo Realtime e consulta a venda completa com a sessão do CRM. Os filtros de mês e busca continuam valendo.

## Métricas do site

Na área [Loja → Métricas do site](https://admin.sigaseucookie.com.br/metricas), clique em **Criar link de campanha**, escolha o canal e o destino e informe o nome da campanha. Para comparar o desempenho de duas publicações, use o mesmo nome de campanha e varie a publicação. O primeiro acesso com medição autorizada inclui a campanha no filtro.

O painel usa `metricas_site` e exige uma conta da equipe. Ele conta navegadores únicos que aceitaram a medição e atribui o pedido à visita em que foi enviado. A conversão divide os compradores com pedido não cancelado pelos visitantes medidos. Pagamentos pendentes podem fazer parte do valor dos pedidos.

O abandono conta visitantes que adicionaram produtos, não enviaram pedido nas visitas filtradas e ficaram pelo menos 30 minutos sem atividade. O total da loja inclui os pedidos sem medição e considera a data de criação de cada pedido. O relatório das visitas considera a data de início de cada visita. Ambos usam o horário de Natal.
