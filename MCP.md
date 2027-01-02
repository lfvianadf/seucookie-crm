# Seu Cookie no Dot por MCP

O código expõe `https://admin.sigaseucookie.com.br/api/mcp` por Streamable HTTP. É necessário publicar esta versão e configurar OAuth antes de conectar o plugin. Sem a configuração, a rota retorna 503 e não permite operações.

O MCP chama as mesmas actions do CRM, com um cliente Supabase isolado por requisição e autenticado como o usuário do token. Não usa `service_role`, não aceita SQL e não inclui senhas ou tokens no pacote. Além de validar assinatura, expiração, emissor e audience do Supabase, o servidor exige o client ID OAuth dedicado e um usuário da lista autorizada. As políticas RLS continuam valendo.

## Ferramentas disponíveis

O servidor oferece 60 ferramentas e reutiliza as ações e os cálculos das telas do CRM.

| Área | Operações |
| --- | --- |
| Dashboard | Indicadores e registros recentes |
| Produtos | Consultar o cardápio ao vivo com `consultar_cardapio`. Criar, editar, excluir, foto, disponibilidade, estoque inicial e cardápio de cookies das boxes |
| Insumos e compras | Criar, editar e excluir insumos; registrar, corrigir e excluir lotes, com recálculo de estoque/custo |
| Receitas | Criar, editar, duplicar, excluir; consultar custo, gargalo e capacidade de produção |
| Produções | Registrar, corrigir e estornar fornadas com os movimentos FIFO do banco |
| Pedidos e encomendas | Criar, editar itens/observações/data, excluir, mudar a etapa, receber e entregar com forma de pagamento e desconto opcional, confirmar e corrigir finalizações e embalagens, registrar e desfazer acertos e destinar sobras |
| Clientes | Criar, editar, excluir quando não houver histórico e consultar pedidos vinculados |
| Automações | Consultar regras, números e disparos, salvar uma regra pausada, ativar, pausar e excluir regras inativas |
| Fidelidade | Consultar saldo, gerar cartão PNG e preparar texto/link de WhatsApp, registrar/desfazer cortesia; não envia mensagens |
| Financeiro | Resumo por mês ou intervalo, custos únicos/recorrentes/parcelados, encerramento de recorrência, perdas e estornos |
| Metas | Criar, editar e consultar metas por `semana` (qualquer dia em YYYY-MM-DD, de domingo a sábado), `mes` (YYYY-MM) ou `ano` (YYYY). Excluir metas e atualizar progresso manual. `pedidos` soma cookies de varejo e `encomendas` soma cookies encomendados. Ambos usam a data do pedido, incluem os cookies das caixas e excluem cancelamentos. `cookies` mede a produção. |
| Notas fiscais | Enviar foto para leitura, consultar/reprocessar, validar itens como compras, excluir itens pendentes e acessar foto por link privado de 5 minutos |

`consultar` lista registros e detalhes de 20 entidades, com UUID, busca, datas, vínculos, tipo de venda, status e paginação. Os resumos `consultar_financeiro`, `consultar_okrs`, `consultar_dashboard` e `consultar_custo_receita` preservam os cálculos atuais do sistema. Não implementam uma nova regra de precificação ou de custo histórico.

O campo `caixa.saldo` de `consultar_financeiro` mostra o saldo atual da loja. Entradas, saídas, ajustes e movimentos seguem a data de lançamento no período consultado. Para ver mais de 30 movimentos, passe o último ID em `antesDoMovimento`. O resultado por competência continua separado.

A encomenda entra pelo valor do acerto. Compras manuais e itens validados da nota saem uma vez, pelo lote. `definir_pagamento_custo` registra ou desfaz o pagamento de uma competência inteira. Não repita insumos como custos.

`ajustar_saldo_caixa` recebe o total disponível informado pela loja, o motivo e `caixa.revisao` da consulta. Uma nova movimentação invalida a conferência anterior. Não repita o ajuste sem conferir. A abertura é de R$ 0,00 e os registros antigos não geram lançamentos automáticos.

Em `consultar_financeiro`, `itensVarejo` detalha as quantidades e os valores brutos dos itens vendidos. As vendas já incluem esses pedidos pelo valor líquido quando informado. Em `contribuicao`, o valor e o percentual usam apenas pedidos com todos os custos e taxas conhecidos. O denominador é a receita após descontos, antes das taxas. Com `pendentes`, `custoDosVendidos` é um subtotal dos custos registrados e o lucro do período fica pendente, inclusive nas metas.

Em receitas, cada uso do insumo tem uma `etapa`. Preserve-a ao editar. Use `producao` para a massa, `recheio` para o interior e `finalizacao` para o top. As duas primeiras saem na produção. Um insumo pode ter uma linha por aplicação, sempre em quantidades por receita. Em `consultar_custo_receita`, `custoReceita` e `custoPorCookie` representam a base e já incluem os subtotais `massa` e `recheio`. O campo `finalizacao` é nulo se não houver cobertura na ficha. O campo `total` inclui a sugestão. Um custo pendente aparece como nulo. Os 10% de precificação só aparecem na tela.

Em `producao_consumos`, use o preço gravado na baixa, pois a compra pode ser corrigida depois.

Ingredientes e estoque de insumos usam **g/ml/un**. Compras usam **kg/L/un**, com o **valor total pago em reais**. Produção informa número de cookies, não número de receitas. Datas exigem ISO 8601 com fuso. Fotos aceitam JPEG, PNG, WebP ou GIF em base64 puro, até **2 MB**; o conteúdo e o tamanho são validados e não há download de URLs externas.

As ferramentas resolvem cadastros por UUID. Consulte nomes antes de gravar. Edições parciais preservam campos omitidos. Receitas, itens de pedidos e resultados-chave exigem a lista completa. A edição de pedidos preserva composições de boxes existentes, seguindo a interface. Em `cadastrar_pedido`, o campo opcional `embalagens` recebe tipos distintos com `insumo_id` e `quantidade` em unidades.

Cancelar devolve os cookies avulsos e os sabores das caixas ao estoque e as embalagens aos lotes. Itens natalinos continuam sob demanda. Editar ou excluir um pedido cancelado não movimenta o estoque. Reabrir exige saldo para todos os itens atuais e volta a consumir as embalagens pelo FIFO. Desfaça o acerto antes de cancelar ou excluir uma encomenda acertada. As exclusões continuam sujeitas aos vínculos e validações do banco.

A aba **Entregas** ainda não possui operações implementadas na interface; o MCP permite apenas consultar sua tabela. Rotinas agendadas ficam a cargo do usuário/cliente MCP.

### Recebimento e entrega de varejo

1. Consulte o pedido. Se ele já tem `pagamento_recebido: true` e `forma_pagamento`, use apenas `atualizar_status_pedido` para entregar. Se há cobrança pendente, pergunte se houve desconto extra, quanto foi, como a loja recebeu e se o total final foi recebido. O combinado no WhatsApp e o envio de um link não comprovam pagamento.
2. Para receber e entregar em uma gravação, use `definir_recebimento_pedido` com `id`, `versao` copiada de `updated_at`, `recebido: true`, `entregar: true`, `valor`, `formaPagamento` e o `desconto` extra em reais, se houver. As formas são `pix`, `dinheiro`, `credito`, `debito`, `link_cartao`, `transferencia` e `ifood`. A entrega pode disparar regras ativas de WhatsApp.
3. Use em `valor` o `valor_liquido_recebido` ou, se nulo, o `valor_total` **antes** do novo desconto. Para R$ 80,00 com R$ 7,55 de desconto, envie `valor: 80` e `desconto: 7.55`. O caixa recebe R$ 72,45. Confira o valor retornado. Se o pedido mudou, consulte-o de novo antes de prosseguir.
4. Para pagamento antecipado, omita `entregar`. O valor só entra no caixa na entrega. Para desfazer, reabra primeiro o pedido entregue com autorização da loja e envie `recebido: false` com o valor atual e a versão consultada. Isso remove a forma e o desconto e restaura o valor original.

### Embalagens no pedido

1. Use `consultar` com `entidade: "pedidos"` e identifique uma única venda. Confira `embalagem.estado`, `embalagem.revisao` e `pedido_embalagens`. Ao cadastrar um pedido, envie embalagens apenas se a equipe já confirmou o uso. A baixa é imediata e dispensa nova confirmação.
2. Em `pendente`, use `embalagem.sugestao` somente se a equipe confirmar o padrão. O varejo sugere um adesivo e uma caixinha por cookie avulso, mais uma sacola P para até dois ou M para três a cinco. Com `sacolaManual: true`, pergunte pelas sacolas. Se faltar um ID, houver um aviso de saldo ou custo ou o uso for diferente, confira o que foi usado. Uma sugestão vazia mantém a escolha em aberto.
3. Envie `confirmar_embalagens_pedido` com `pedidoId`, `revisao` e `embalagens`. Para “usei dois saquinhos e uma sacola P”, envie dois itens com `insumo_id` e `quantidade` inteira total de 2 e 1. Para “sem embalagem”, envie `embalagens: []` e `semEmbalagem: true`. Confira o pedido após gravar.
4. Em `confirmada` ou `sem_embalagem`, corrija só a pedido da equipe. Isso vale inclusive para retiradas antigas com revisão zero. Use `corrigir: true`, a revisão consultada e os totais de todos os tipos, somando os lotes do mesmo insumo. O estoque muda pela diferença. Se a revisão mudar, consulte novamente. Em `devolvidas`, o cancelamento já devolveu as embalagens aos lotes.

Entregar o pedido preserva a escolha de embalagens. Confirmá-las preserva a etapa e as finalizações.

### Finalizações no pedido

1. Use `consultar` com `entidade: "pedidos"`. Se acabou de cadastrar a venda, use o ID retornado. Identifique o pedido e o insumo antes de gravar. Se houver dúvida entre dois pedidos de Nutella, peça o nome do cliente ou o número do pedido.
2. Confira `finalizacao.estado` e `finalizacao.revisao`. Um pedido `legado` não permite outra baixa. Em `pendente`, a receita sugere o total por insumo em `finalizacao.sugestao`. O total já considera os sabores das caixas. Use esses valores apenas quando a equipe confirmar o padrão.
3. Quando a equipe informar o uso, chame `confirmar_finalizacoes_pedido` com `pedidoId`, `revisao` e a lista completa em `finalizacoes`. Cada item usa `insumo_id`, `unidade_base` e `quantidade` total com até três casas decimais. “Usei 5 g de Nutella” registra 5 g. “Usei 5 g por cookie” em sete cookies de Nutella registra 35 g. O recheio já saiu na produção. Para confirmar que não houve cobertura, envie `semFinalizacao: true` e `finalizacoes: []`.
4. Confira `pedido_finalizacoes` e `pedido_finalizacoes_historico` após gravar. `confirmada` indica uso e `sem_finalizacao` indica ausência confirmada. Corrija somente um erro informado pela equipe, com `corrigir: true`, a revisão consultada e os totais corrigidos de **todos** os ingredientes, somando lotes do mesmo insumo. Reduzir ou remover devolve a diferença aos lotes. Se a revisão mudar, consulte novamente antes de agir.

Confirmar a cobertura preserva a etapa do pedido. Entregar ou cancelar preserva as finalizações. A confirmação usa a mesma operação atômica do CRM, sem nova despesa de caixa. Em bases que já aplicaram as duas migrações de finalizações, a versão 1.3.0 exige só a publicação do app e a atualização da lista de ferramentas do cliente MCP.

### Regras do Kanban

`consultar_automacoes` retorna as regras, as linhas, os nomes e IDs de destinos internos autorizados e os 50 últimos disparos, com filtro opcional por `pedidoId`. Use `salvar_automacao` para criar ou substituir uma regra inteira. Ela fica pausada. Para uma entrega com o cartão, use `etapa: "entregue"`, `mensagem: "{{fidelidade}}"`, `cartao: true` e `numero_id` da linha. A origem pode ser `manual`, `site`, `whatsapp`, `ifood` ou nula para todas.

Para disparar na criação de uma venda de varejo, informe `ao_criar: true` e `etapa: "novo"`. Use `mensagem` para o WhatsApp do cliente, `mensagem_interna` com `destino_id` para o WhatsApp da equipe e `aviso_interno` para o sino do CRM. Cada fluxo precisa de pelo menos uma ação. As mensagens internas aceitam `{{nome}}`, `{{pedido}}`, `{{total}}` e `{{etapa}}`. O MCP salva o fluxo pausado e preserva as posições do quadro.

Use `ativar_automacao` com o ID e `ativa: true` apenas com autorização expressa para disparos reais. Para pausar, use `ativa: false`. `excluir_automacao` só remove regras pausadas e preserva o histórico. Criar ou mover um pedido para a etapa de uma regra ativa pode enviar uma mensagem. Veja [configuração do Chat](CHAT.md).

## Ativação em produção

Para atualizar da versão 1.4.0 para a 1.5.0, aplique [a migração de forma de pagamento](./supabase/migrations/20261228195143_forma_pagamento_entrega.sql) após a do caixa, imediatamente antes de publicar o CRM. Atualize as ferramentas do cliente MCP. A versão anterior não envia a forma exigida pelo banco. O histórico e o saldo de abertura permanecem intactos.

1. No Supabase, aplique `supabase/migrations/20261105221328_crm_mcp_atomic_writes.sql` **antes de publicar o app**. Aplique também a migração `20261121184233_embalagens_pedido.sql` antes de publicar as alterações de embalagens. Ela preserva o custo de receita que o Financeiro calculava para os pedidos existentes. A nova interface também passa a usar essas funções para receitas e criação de pedidos. Se faltar estoque, o pedido é recusado e a transação é desfeita. Aplique `20261226044639_caixa_atual.sql` após inventário, equipe e encomendas e antes da versão com caixa. Para o detalhe de pedidos e a margem, aplique `20261227161746_confirmar_embalagens_margem.sql` após essas migrações e antes de publicar o app. Para separar a base das finalizações, siga a [conferência de estoque e a ordem das duas migrações](./FINALIZACOES.md).
2. Em **Authentication → OAuth Server**, habilite OAuth. Configure a Site URL como `https://admin.sigaseucookie.com.br` e o Authorization Path como `/oauth/consent`. A tela de consentimento está incluída no código.
3. Cadastre um cliente OAuth **público**, com PKCE e método de autenticação do token `none`, dedicado ao plugin Seu Cookie. Não reutilize esse cliente para outros aplicativos. Registre exatamente o callback informado pela tela de configuração MCP do ChatGPT/Dot; não use um callback presumido ou curingas. Não é necessário habilitar registro dinâmico de clientes.
4. Na Vercel, configure as variáveis de servidor:

   ```dotenv
   MCP_PUBLIC_URL=https://admin.sigaseucookie.com.br
   MCP_OAUTH_CLIENT_ID=UUID_DO_CLIENTE_OAUTH
   MCP_ALLOWED_USER_IDS=UUID_DA_SUA_CONTA
   ```

   Os UUIDs autorizados vêm de **Authentication → Users**, separados por vírgula. Use somente as contas administrativas do CRM. O client ID é público; não coloque client secret, senha ou chave administrativa nessas variáveis. Mantenha as variáveis Supabase existentes. Opcionalmente, `MCP_ALLOWED_ORIGINS` aceita origens HTTPS exatas, separadas por vírgula, se o cliente enviar o header Origin. Clientes sem esse header usam normalmente a autenticação Bearer.
5. Publique a aplicação. Confirme que `/.well-known/oauth-protected-resource` retorna os metadados e que `/api/mcp` sem token retorna **401**, com `WWW-Authenticate`, sem redirecionar para `/login`.
6. Gere o ZIP privado usando o client ID real:

   ```sh
   npm run package:mcp -- UUID_DO_CLIENTE_OAUTH
   ```

   O comando escreve um ZIP temporário e informa seu caminho. O pacote contém manifestos e uma skill de uso, sem credenciais. Importe-o como plugin privado ou use a conexão MCP da interface do Dot, com autenticação OAuth e o mesmo client ID fornecido. Caso a configuração forneça o callback somente depois de iniciar a conexão, copie-o para o cadastro OAuth e repita a conexão.
7. No Dot, faça login no CRM e aprove a tela de consentimento. Comece com `consultar` para confirmar a conexão antes de cadastrar dados reais. Gerar/importar o pacote não substitui publicar o servidor nem concluir o login.

Para bloquear imediatamente o MCP, remova os UUIDs autorizados e publique as variáveis atualizadas. Desconecte também o plugin e revogue a autorização OAuth no Supabase quando necessário.

## Validação local

```sh
npm run lint
npx tsc --noEmit
npm run build
npm run test:mcp
```

Nesta implementação, o build também foi validado com `npm run build -- --webpack`: o Turbopack foi impedido pelo ambiente de abrir sua porta interna de compilação. O Next.js e o eslint-config-next foram atualizados de 16.2.10 para 16.4.5 para corrigir alertas de segurança. A auditoria final com `npm audit --omit=dev` não apontou vulnerabilidades de produção; ainda há alertas em ferramentas de desenvolvimento fora do escopo desta integração.

Os testes de imagens validam tamanho, formato, base64 e nomes. O teste HTTP inicia o Next em uma porta livre e simula o Supabase localmente: autenticação inválida/expirada, usuário e client ID não autorizados, origem inválida, limite de corpo, descoberta pelo SDK oficial, duas contas em paralelo, validação de entradas, produção, edição sem sobrescrever estoque, seis estados, lotes, financeiro, metas, cartão PNG, leitura/validação de notas e recusas de exclusão. Nenhum dado real é consultado ou alterado.

Para testar as transações em um PostgreSQL temporário sem acrescentar dependências ao app:

```sh
npm install --prefix /tmp/seucookie-mcp-check --no-package-lock --no-audit --no-fund @electric-sql/pglite
PGLITE_MODULE=/tmp/seucookie-mcp-check/node_modules/@electric-sql/pglite/dist/index.js node --test tests/mcp-postgres.test.mjs
```

Esse teste carrega o schema e as migrações relevantes, verificando rollback de receitas, pedidos, composição de boxes, falta de estoque e bloqueio de chamadas anônimas. Não substitui testar OAuth no Supabase hospedado nem o plugin conectado ao Dot. O teste não simula concorrência real de transações em PostgreSQL.

Algumas ações herdadas da interface fazem mais de uma gravação, sem transação global. Não paralelize alterações no mesmo registro. Não há idempotência persistente para repetição de chamadas. Depois de um timeout, consulte os registros antes de repetir uma gravação. O servidor não repete gravações automaticamente.

## Referências

- [MCP e plugins no ChatGPT](https://learn.chatgpt.com/docs/extend/mcp)
- [Autenticação de plugins OpenAI](https://developers.openai.com/plugins/build/auth)
- [OAuth e MCP no Supabase](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication)
- [Configuração do OAuth Server e consentimento](https://supabase.com/docs/guides/auth/oauth-server/getting-started)
