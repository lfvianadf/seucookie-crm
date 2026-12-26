# Atendimento do Seu Cookie

## Primeiro acesso

1. Abra [Configurações → WhatsApp](https://admin.sigaseucookie.com.br/configuracoes?aba=whatsapp). Dê um nome à linha e informe o servidor HTTPS da sua conta UAZAPI. Use o token de uma instância dedicada à loja ou escolha **Criar instância na UAZAPI** e informe o token de administração. A criação pode consumir uma vaga do plano. O sistema guarda somente o token da instância.
2. Clique em **Conectar número**. No WhatsApp do celular, abra **Dispositivos conectados → Conectar dispositivo** e leia o QR Code. Para uma instância já pareada, confira o telefone exibido. Repita para cada número da loja. A linha fica vinculada ao telefone original para evitar misturar históricos.
3. Em [Agente](https://admin.sigaseucookie.com.br/configuracoes?aba=agente), salve a chave da API da OpenAI, o nome, o modelo e as instruções. Use **Testar resposta** para experimentar uma pergunta sem enviar mensagens. O teste consulta as bases ativas e o cardápio, sem consultar pedidos pessoais.
4. Revise [Bases de conhecimento](https://admin.sigaseucookie.com.br/configuracoes?aba=bases). É possível criar, editar, pausar e excluir bases. As fontes **Cardápio** e **Pedidos** complementam o texto com dados atuais do CRM. **Texto livre** serve para frete, horários, retirada e outras orientações da loja.
5. Em [Preferências do chat](https://admin.sigaseucookie.com.br/configuracoes?aba=chat), ajuste Enter, leitura para a equipe, prévia de links e assinatura manual.

## Conversas e pedidos

Em [Chat](https://admin.sigaseucookie.com.br/chat), a aba **Clientes** funciona antes do pareamento. A busca aceita nome, apelidos ou telefone. A edição do nome no Chat preserva o nome do cadastro. O mesmo contato pode conversar com vários números da loja, com um histórico por linha. Se a conversa vier antes do primeiro pedido, o cadastro posterior vincula o contato pelo telefone. O sistema preserva os desvínculos feitos pela equipe.

Use **Nova conversa** para escolher a linha e o cliente ou informar um telefone brasileiro com DDD. A conversa abre sem enviar nada. Abra a ficha pelo nome para vincular, cadastrar ou desvincular um cliente e iniciar um pedido preenchido. No celular, a ficha abre sobre a conversa.

- Os atendentes podem anexar um arquivo por mensagem, de até 10 MB. O chat aceita imagens, vídeos MP4, áudios, PDF, documentos do Office, texto, CSV e ZIP. É possível colar imagens, arrastar arquivos sobre o editor e gravar áudio com permissão do navegador.
- **Cartão fidelidade** prepara o PNG atualizado e sugere o agradecimento se o campo estiver vazio. A equipe revisa antes de enviar.
- **Sugerir resposta** consulta a OpenAI sob demanda. Aplique a sugestão ao texto, revise e envie. O agente não registra pedidos, não altera saldos e não envia respostas por conta própria.
- O agente recebe até 14 mensagens de texto recentes, as instruções, as bases ativas e os dados das fontes habilitadas. Telefones e e-mails reconhecidos no texto são mascarados. O histórico pode conter outros dados pessoais. A API recebe `store: false`. Os arquivos ficam fora da solicitação.
- Somente um vínculo com telefone correspondente ou confirmado pelo provedor permite consultar os três últimos pedidos de varejo para a sugestão. Vínculos com telefone divergente também desabilitam o atalho do cartão.
- A caixa recebe novas mensagens individuais. Em WhatsApp, **Importar recentes** consulta as últimas 100 mensagens da instância e ignora grupos e duplicatas. A importação preserva as contagens de não lidas. Desconectar mantém o histórico.

## Automações do Kanban

Abra [Automações](https://admin.sigaseucookie.com.br/automacoes) no menu ou pelo quadro de Pedidos. A regra **Cartão após a entrega** vem pausada. Edite a regra, escolha um número conectado, confira a prévia e marque **Ativar envios automáticos** para autorizar os próximos envios reais. A etapa final do quadro é **Pedido entregue**.

As regras se aplicam a vendas de varejo. Podem filtrar a origem e usar `{{nome}}`, `{{pedido}}`, `{{total}}`, `{{etapa}}`, `{{carimbos}}`, `{{faltam}}` e `{{cortesias}}`. O campo `{{fidelidade}}` gera o agradecimento completo. A opção de anexar o cartão gera a imagem separadamente. O envio não resgata cortesias.

Cada regra entra na fila uma vez por pedido e etapa. Pedidos antigos não entram na fila ao ativar uma regra. O banco registra a entrada na etapa, inclusive pelo site e pelo MCP, e só sinaliza o serviço depois da confirmação da venda. Antes de enviar, o serviço confere a regra, o pedido, o telefone e o vínculo. Uma falha do provedor não desfaz a venda.

Em **Histórico**, consulte os 50 disparos mais recentes. Para um envio pendente ou recusado, confira a linha e a conversa antes de usar **Tentar envio**. Se o WhatsApp deixou de confirmar um envio, verifique no aparelho para evitar mensagens duplicadas. As quatro ferramentas de gestão de regras estão em [MCP.md](./MCP.md).

## Operação técnica

O atendimento usa o mesmo Supabase do CRM. A aplicação inicial concede acesso à conta confirmada mais antiga, a única existente na implantação. Para admitir outros atendentes, um administrador do banco deve incluir os IDs verificados do Supabase Auth em `public.chat_equipe`. Todos os integrantes dessa equipe compartilham o histórico e as configurações. As políticas de acesso protegem as tabelas e o bucket privado `chat-anexos`. As chaves cadastradas ficam no Vault.

Para reproduzir em outro ambiente, aplique em ordem as migrações `chat_whatsapp`, `automacoes_kanban`, `aviso_kanban` e `vinculo_cliente_chat`. Publique a função com `supabase functions deploy chat-whatsapp --no-verify-jwt`. O próprio serviço valida a sessão e a equipe, o token e a titularidade do webhook ou a chave do disparo, conforme a rota. O aviso do banco contém apenas um ID e só pode chamar um disparo pendente já autorizado. O endereço de retorno de produção está em `avisarKanban`, em `supabase/functions/chat-whatsapp/integracao.ts`. Ajuste-o ao usar outro domínio. O servidor Next usa `sharp` para renderizar o mesmo cartão da tela de Fidelidade.

As credenciais podem ser gerenciadas integralmente na interface. Em instalações que já forneçam `OPENAI_API_KEY`, essa chave do servidor tem precedência. `UAZAPI_SERVER_URL` e `UAZAPI_ADMIN_TOKEN` são opcionais e permitem a criação de linhas no servidor predefinido. Nunca exponha esses segredos em variáveis `NEXT_PUBLIC_`.

Para validar sem acesso aos provedores, use Node 24 e o PGlite instalado em uma pasta temporária, conforme [MCP.md](./MCP.md).

```sh
PGLITE_MODULE=/tmp/seucookie-mcp-check/node_modules/@electric-sql/pglite/dist/index.js node --test tests/*.test.mjs
deno check --no-lock --node-modules-dir=manual supabase/functions/chat-whatsapp/index.ts
npm run lint
npm run build
```
