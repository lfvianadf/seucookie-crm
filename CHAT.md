# Atendimento do Seu Cookie

## Primeiro acesso

1. Abra [Configurações → WhatsApp](https://admin.sigaseucookie.com.br/configuracoes?aba=whatsapp). Dê um nome à linha no Chat, como **Principal**, e use a URL do servidor da UAZAPI, no formato `https://seuservidor.uazapi.com`. A [UAZAPI distingue duas credenciais](https://docs.uazapi.com/docs/authentication).
   - Se tiver o **token da instância**, escolha **Usar token da instância**. Essa é a opção com menor nível de acesso.
   - Se administrar o servidor e tiver o **admin token**, clique em **Tenho o admin token** e depois em **Buscar instâncias**. Confira o nome e o final do telefone, quando disponível, e escolha a linha da loja. A busca não cria instâncias nem modifica webhooks. Se a seleção expirar, repita a busca.
   - Use **Criar instância na UAZAPI** apenas se precisar de uma nova linha. Essa opção exige permissão de administração e pode consumir uma vaga do plano.
2. Clique em **Conectar número**. Se a instância já estiver pareada, confira o telefone e abra o Chat. Se aparecer um QR Code, abra **Dispositivos conectados → Conectar dispositivo** no WhatsApp e leia o código. O CRM registra seu próprio webhook e preserva os outros. Se a loja usa outro robô no mesmo número, pause um deles para evitar duas respostas. Repita para cada número da loja. A linha fica vinculada ao telefone original para evitar misturar históricos.
3. Em [Agente](https://admin.sigaseucookie.com.br/configuracoes?aba=agente), escolha o modo de atendimento e o modelo GPT por nível. Salve o nome, as instruções, o aviso de repasse e a chave da API da OpenAI. O modo inicial é **Responder e repassar**. Para validar antes de atender clientes, selecione **Apenas sugerir respostas** ao salvar a chave ou cadastre a chave antes de conectar o número. Use **Testar resposta** para experimentar uma pergunta sem enviar mensagens. O teste consulta as bases ativas e o cardápio, sem consultar pedidos pessoais.
4. Revise [Bases de conhecimento](https://admin.sigaseucookie.com.br/configuracoes?aba=bases). É possível criar, editar, pausar e excluir bases. As fontes **Cardápio** e **Pedidos** complementam o texto com dados atuais do CRM. **Texto livre** serve para frete, horários, retirada e outras orientações da loja.
5. Em [Preferências do chat](https://admin.sigaseucookie.com.br/configuracoes?aba=chat), ajuste Enter, leitura para a equipe, prévia de links e assinatura manual.

## Conversas e pedidos

O Chat reconhece um único cadastro brasileiro pelo DDD e número, com ou sem o DDI 55 e com ou sem o nono dígito dos celulares compatíveis. Preserva os números fixos e o telefone do cadastro. Se houver mais de uma ficha para o mesmo número, a equipe escolhe o vínculo e o agente fica sem acesso aos pedidos até a duplicidade ser resolvida.

Em [Chat](https://admin.sigaseucookie.com.br/chat), a aba **Clientes** funciona antes do pareamento. A busca aceita nome, apelidos ou telefone. A edição do nome no Chat preserva o nome do cadastro. O mesmo contato pode conversar com vários números da loja, com um histórico por linha. Se a conversa vier antes do primeiro pedido, o cadastro posterior vincula o contato pelo telefone. O sistema preserva os desvínculos feitos pela equipe.

Use **Nova conversa** para escolher a linha e o cliente ou informar um telefone brasileiro com DDD. A conversa abre sem enviar nada. Abra a ficha pelo nome para vincular, cadastrar ou desvincular um cliente e iniciar um pedido preenchido. No celular, a ficha abre sobre a conversa.

- O balão aparece ao enviar e o campo fica livre para a próxima mensagem. **Na fila** indica que uma mensagem anterior da conversa ainda está sendo processada. **Enviando** acompanha a transmissão até o recibo. Um tique indica envio, dois indicam entrega e dois azuis indicam leitura. É possível alternar entre as conversas do Chat durante o envio. Mantenha a aba aberta enquanto a fila local é transmitida.
- Se o WhatsApp recusar o envio, use **Tentar novamente** na mensagem afetada. **Sem confirmação** exige conferir o WhatsApp antes de repetir. A fila continua com as mensagens seguintes e preserva o rascunho.
- Os atendentes podem anexar um arquivo por mensagem, de até 10 MB. O chat aceita imagens, vídeos MP4, áudios, PDF, documentos do Office, texto, CSV e ZIP. É possível colar imagens, arrastar arquivos sobre o editor e gravar áudio com permissão do navegador.
- **Cartão fidelidade** prepara o PNG atualizado e sugere o agradecimento se o campo estiver vazio. A equipe revisa antes de enviar.
- A caixa recebe novas mensagens individuais. Em WhatsApp, **Importar recentes** consulta as últimas 100 mensagens da instância e ignora grupos e duplicatas. A importação preserva as contagens de não lidas. Desconectar mantém o histórico.

## Atendimento e repasse

- **Passar para o agente** ou **Voltar para o agente** inicia o atendimento contínuo só naquela conversa. Se o cliente escreveu por último, a confirmação **Passar e responder** envia uma resposta agora. Se a loja respondeu por último, **Passar e aguardar** espera uma mensagem nova. A transferência é cancelada se mudar a última mensagem ou o responsável.
- Se uma tentativa falhar antes do envio, corrija a causa indicada e abra a transferência. Também é possível escolher **Enviar só uma resposta e devolver à equipe**. Salvar uma chave nunca dispara respostas retroativas.
- Em **Atender até precisar da equipe**, o agente continua a conversa até a pessoa pedir atendimento, precisar fechar uma venda, tratar de pagamento ou surgir algo que a loja precise conferir. O motivo aparece na fila humana. O filtro **Com o agente** distingue conversas em andamento das que aguardam a equipe.
- Em **Responder e repassar**, o agente agrupa as mensagens recebidas em sequência curta, envia uma única resposta com o aviso de repasse e deixa a conversa em **Aguardando equipe**. Para um pedido de atendimento humano ou anexo sem texto, envia apenas o aviso. Conversas importadas e disparos do Kanban não iniciam o agente.
- Clique em **Assumir** para atender. Se a equipe assumir antes da reserva de envio, o agente interrompe a resposta. Uma resposta manual também assume o atendimento. Abrir e ler a conversa mantém a posição na fila. **Encerrar** arquiva a conversa e libera o agente para o próximo contato do cliente. Reabrir manualmente mantém o atendimento com a equipe.
- Se a chave estiver ausente ou a geração falhar, a conversa permanece na fila. Confira o alerta e o histórico antes de responder. Em **Apenas sugerir respostas**, a equipe começa o atendimento, revisa as sugestões e pode passar uma conversa específica ao agente. **Agente pausado** desativa os dois recursos nas conversas. O agente não registra pedidos nem altera saldos.
- A engrenagem do Chat reúne os filtros por situação e linha, as respostas rápidas e as preferências de leitura e envio.
- A OpenAI recebe as instruções, as bases ativas, os dados habilitados e até 14 mensagens recentes. No primeiro atendimento, o histórico inclui apenas mensagens novas do cliente. Telefones, e-mails e links individuais de cadastro reconhecidos são mascarados. Outros dados pessoais podem aparecer no texto. As solicitações usam `store: false` e excluem os arquivos.
- A consulta aos três últimos pedidos de varejo exige um cliente vinculado e o telefone correspondente ou confirmado pelo provedor. Na resposta automática, o modelo recebe apenas o código e o estado do pedido que corresponder ao código de oito caracteres enviado pelo cliente. A sugestão manual também pode consultar os itens e valores. Um telefone divergente desabilita o cartão e o convite de cadastro.

## Notas internas

Na ficha à direita da conversa ou no nome do cliente no celular, **Notas internas** mostra interesses, itens solicitados, valores citados na conversa e pendências. São resumos para revisão da equipe. Criar uma nota não cria um pedido nem envia uma mensagem.

- Em **Configurações → Agente**, habilite ou desabilite **Notas internas do agente**. As respostas automáticas podem gerar notas junto com o atendimento. **Testar resposta** mostra a prévia sem gravar na ficha. Marque **Simular conversa passada ao agente** para testar o atendimento contínuo sem mudar o modo da loja.
- **Resumir conversa** e **Gerar nova nota** usam até 14 mensagens recentes da conversa, sem anexar os arquivos ou consultar pedidos do cadastro. A nota fica vinculada à mensagem correspondente. O histórico da ficha acompanha as mensagens carregadas. Abra **Carregar anteriores** para ver notas mais antigas.
- Só membros da equipe têm leitura das notas pela política de `chat_mensagens`. A gravação é feita pelo servidor. O conteúdo da nota fica separado do campo de texto, dos webhooks de saída, das prévias de mensagem e do histórico usado para novas respostas.

## Atalhos

Digite `/` no campo de mensagem ou clique em **Atalhos**. Filtre pelo nome, use as setas e confirme com Enter ou toque em uma opção. A mensagem entra no rascunho para revisão. A equipe decide quando enviar.

- `/cadastro` prepara um convite individual. A página pública pede nome e WhatsApp com DDD. O convite exige o número da conversa, vale por 24 horas e funciona uma vez. A confirmação vincula o cliente sem sobrescrever um cadastro existente. O código no fragmento da URL fica fora dos registros de navegação do servidor web.
- `/cartao` prepara o cartão fidelidade e `/sugerir` consulta o agente. `/assumir` assume uma conversa na fila e `/agente` abre a confirmação para entregar o atendimento ao agente.
- `/atalhos` abre o editor de respostas rápidas, também disponível em [Configurações → Chat](https://admin.sigaseucookie.com.br/configuracoes?aba=chat). Comece com `/oi`, `/cardapio`, `/entrega`, `/sabores` e `/obrigado`. Use `{{nome}}` para inserir o primeiro nome da pessoa. As novas respostas ficam restritas à equipe até que você permita o uso pelo agente.

## Automações do Kanban

Abra [Automações](https://admin.sigaseucookie.com.br/automacoes) no menu ou pelo quadro de Pedidos. A regra **Cartão após a entrega** vem pausada. Edite a regra, escolha um número conectado, confira a prévia e marque **Ativar envios automáticos** para autorizar os próximos envios reais. A etapa final do quadro é **Pedido entregue**.

As regras se aplicam a vendas de varejo. Podem filtrar a origem e usar `{{nome}}`, `{{pedido}}`, `{{total}}`, `{{etapa}}`, `{{carimbos}}`, `{{faltam}}` e `{{cortesias}}`. O campo `{{fidelidade}}` gera o agradecimento completo. A opção de anexar o cartão gera a imagem separadamente. O envio não resgata cortesias.

Cada regra entra na fila uma vez por pedido e etapa. Pedidos antigos não entram na fila ao ativar uma regra. O banco registra a entrada na etapa, inclusive pelo site e pelo MCP, e só sinaliza o serviço depois da confirmação da venda. Antes de enviar, o serviço confere a regra, o pedido, o telefone e o vínculo. Uma falha do provedor não desfaz a venda.

Em **Histórico**, consulte os 50 disparos mais recentes. Para um envio pendente ou recusado, confira a linha e a conversa antes de usar **Tentar envio**. Se o WhatsApp deixou de confirmar um envio, verifique no aparelho para evitar mensagens duplicadas. As quatro ferramentas de gestão de regras estão em [MCP.md](./MCP.md).

## Operação técnica

O atendimento usa o mesmo Supabase do CRM. A aplicação inicial concede acesso à conta confirmada mais antiga, a única existente na implantação. Para admitir outros atendentes, um administrador do banco deve incluir os IDs verificados do Supabase Auth em `public.chat_equipe`. Os membros compartilham o histórico e as configurações de atendimento. Apenas quem tem `chat_equipe.gerencia_integracoes` pode cadastrar ou remover credenciais, parear aparelhos e importar históricos. O administrador original tem essa autorização. Novos membros ficam sem ela por padrão. Os próprios membros não podem alterar esse acesso.

Para reproduzir em outro ambiente, aplique em ordem as migrações `chat_whatsapp`, `automacoes_kanban`, `aviso_kanban`, `vinculo_cliente_chat`, `resposta_e_repasse_chat`, `atalhos_e_cadastro_chat`, `protecao_credenciais_chat`, `vinculo_nono_digito_chat` e `alternancia_agente_equipe_chat`. Publique a função com `supabase functions deploy chat-whatsapp --no-verify-jwt`. O próprio serviço valida a sessão e a equipe, o token e a titularidade do webhook, o convite e o telefone ou a chave do disparo, conforme a rota. O aviso do banco contém apenas um ID e só pode chamar um disparo pendente já autorizado. A origem permitida do navegador e o endereço de retorno usam `origemCRM` em `supabase/functions/chat-whatsapp/integracao.ts`. Ajuste essa constante ao usar outro domínio. O servidor Next usa `sharp` para renderizar o mesmo cartão da ficha do cliente.

A fila de envios manuais usa um identificador único por mensagem. O servidor confere a conta da loja, reserva esse ID e envia com rastreamento à UAZAPI. A confirmação da fila ainda mantém o status **Enviando**. O webhook atualiza a entrega. Se faltar o recibo, o serviço consulta o rastreamento sem reenviar. Envios do agente e das regras do Kanban continuam aguardando a confirmação do provedor.

## Credenciais e segurança

A administração cadastra credenciais apenas na tela de Configurações do CRM, em HTTPS. No envio, o navegador passa o valor no corpo da requisição autenticada para a função do Supabase. O campo fica vazio depois de enviar. Quem tem acesso ao dispositivo durante o cadastro pode inspecionar a chave digitada. Use um dispositivo confiável. Nunca cole chaves em conversas, instruções do agente ou bases de conhecimento.

O [Vault do Supabase](https://supabase.com/docs/guides/database/vault) criptografa a chave da OpenAI e os tokens de instância. A função do servidor lê a credencial para usar o provedor. A tela recebe apenas a indicação de chave cadastrada. A política de acesso do navegador aceita o domínio do CRM. Os endpoints de gerenciamento exigem uma sessão e a permissão de gestão. Visitantes e usuários autenticados não podem consultar o Vault nem executar a função de leitura dos segredos. As tabelas do Chat usam [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e os anexos ficam no bucket privado `chat-anexos`. Reserve o acesso administrativo ao banco e à chave de serviço para infraestrutura confiável.

- Em **Agente**, use **Substituir chave** ou **Remover chave**. Para uma rotação, valide a nova chave no teste do agente e revogue a antiga no provedor.
- Em **WhatsApp**, escolha **Adicionar número** e informe a mesma instância para trocar o token. **Remover acesso** apaga o token do cofre e pausa as regras daquela linha mesmo se o provedor estiver indisponível. O CRM solicita a exclusão do próprio webhook e preserva o histórico. **Desconectar** encerra a sessão do WhatsApp na instância, inclusive para outras integrações, e mantém o token no cofre para pareamento posterior.
- Na busca de instâncias, o campo é limpo após o envio. O navegador mantém o admin token temporariamente em memória para confirmar a escolha no mesmo servidor, por até dois minutos. Ao confirmar, trocar de opção ou fechar a tela, o CRM descarta essa cópia. A função recebe o admin token por HTTPS, consulta as instâncias e retorna apenas identificador, nome, estado e os quatro últimos dígitos disponíveis. Ela consulta a lista novamente na confirmação e valida o token da linha antes de guardá-lo no cofre. O admin token informado na tela não é persistido pelo CRM.
- Se a UAZAPI recusar a credencial, confira se o tipo escolhido corresponde ao token e se a URL e o token vêm do mesmo servidor. Use um token vigente. A recusa limpa o campo por segurança. Nunca cole o token em mensagens de suporte.
- Remover uma credencial do CRM não a revoga no provedor. Em caso de exposição, revogue-a diretamente na OpenAI ou na UAZAPI.

As credenciais podem ser gerenciadas integralmente na interface. Em instalações que já forneçam `OPENAI_API_KEY`, essa chave do servidor tem precedência. `UAZAPI_SERVER_URL` e `UAZAPI_ADMIN_TOKEN` são opcionais e permitem a criação de linhas no servidor predefinido. Nunca exponha esses segredos em variáveis `NEXT_PUBLIC_`.

Para validar sem acesso aos provedores, use Node 24 e o PGlite instalado em uma pasta temporária, conforme [MCP.md](./MCP.md).

```sh
PGLITE_MODULE=/tmp/seucookie-mcp-check/node_modules/@electric-sql/pglite/dist/index.js node --test tests/*.test.mjs
deno check --no-lock --node-modules-dir=manual supabase/functions/chat-whatsapp/index.ts
npm run lint
npm run build
```
