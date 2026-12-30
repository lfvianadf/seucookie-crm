# Atendimento do Seu Cookie

## Primeiro acesso

1. Abra [Configurações → WhatsApp](https://admin.sigaseucookie.com.br/configuracoes?aba=whatsapp). Dê um nome à linha no Chat, como **Principal**, e use a URL do servidor da UAZAPI, no formato `https://seuservidor.uazapi.com`. A [UAZAPI distingue duas credenciais](https://docs.uazapi.com/docs/authentication).
   - Se tiver o **token da instância**, escolha **Usar token da instância**. Essa é a opção com menor nível de acesso.
   - Se administrar o servidor e tiver o **admin token**, clique em **Tenho o admin token** e depois em **Buscar instâncias**. Confira o nome e o final do telefone, quando disponível, e escolha a linha da loja. A busca não cria instâncias nem modifica webhooks. Se a seleção expirar, repita a busca.
   - Use **Criar instância na UAZAPI** apenas se precisar de uma nova linha. Essa opção exige permissão de administração e pode consumir uma vaga do plano.
2. Clique em **Conectar número**. Se a instância já estiver pareada, confira o telefone e abra o Chat. Se aparecer um QR Code, abra **Dispositivos conectados → Conectar dispositivo** no WhatsApp e leia o código. O CRM registra seu próprio webhook e preserva os outros. Se a loja usa outro robô no mesmo número, pause um deles para evitar duas respostas. Repita para cada número da loja. A linha fica vinculada ao telefone original para evitar misturar históricos.
3. Em [Agente](https://admin.sigaseucookie.com.br/configuracoes?aba=agente), salve o nome, o modelo GPT, as instruções e o aviso de repasse. Em **Conexões e pagamento**, configure a chave da OpenAI e o Pix. **Testar atendimento** usa as configurações salvas, mantém uma conversa local e permite simular uma compra sem enviar WhatsApp ou criar um pedido. Use o interruptor do agente para pausar ou retomar.
4. Revise [Bases de conhecimento](https://admin.sigaseucookie.com.br/configuracoes?aba=bases). As fontes **Cardápio** e **Pedidos** usam dados atuais. A base **Endereço de retirada** contém somente o endereço a exibir no resumo. Edite as orientações sobre entrega, pagamento e horários nas bases de texto.
5. Em [Preferências do chat](https://admin.sigaseucookie.com.br/configuracoes?aba=chat), ajuste Enter, leitura para a equipe, prévia de links e assinatura manual.

## Notificações no celular

1. Abra o [CRM](https://admin.sigaseucookie.com.br/) em HTTPS. No iPhone ou iPad com [iOS ou iPadOS 16.4 ou posterior](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/), use **Compartilhar → Adicionar à Tela de Início** no Safari. No Android, abra o menu do Chrome e escolha **Adicionar à tela inicial → Instalar**.
2. Abra pelo ícone, entre na conta da equipe e toque em **Configurar avisos de pedidos e mensagens**. Também dá para abrir [Configurações → Notificações](https://admin.sigaseucookie.com.br/configuracoes?aba=notificacoes) pelo menu ou pelo sino.
3. Toque em **Ativar notificações** e permita os avisos. Use **Enviar teste** para conferir o aparelho. Se o sistema bloqueou a permissão, libere as notificações do Seu Cookie nos ajustes e volte à tela. Confira também o modo Foco ou Não Perturbe.

Cada aparelho tem sua própria inscrição. **Desativar neste aparelho** mantém os demais. A sessão precisa continuar válida. Depois de sair e entrar de novo, ative os avisos novamente.

O aviso abre o pedido de varejo ou a conversa de WhatsApp, inclusive com o CRM fechado. O primeiro nome pode aparecer na tela bloqueada. O texto das mensagens fica no chat. Edições, importações de histórico, mensagens enviadas pela loja e contatos definidos como destinos internos ficam de fora.

O ícone continua valendo após as publicações. O app instalado verifica a versão ao voltar à tela, ao recuperar a conexão e a cada minuto em primeiro plano. Uma edição ou envio em andamento adia a recarga. Salve e toque em **Atualizar** se aparecer o aviso. O CRM precisa de internet.

## Conversas e pedidos

O Chat reconhece um único cadastro brasileiro pelo DDD e número, com ou sem o DDI 55 e com ou sem o nono dígito dos celulares compatíveis. Preserva os números fixos e o telefone do cadastro. Se houver mais de uma ficha para o mesmo número, a equipe escolhe o vínculo e o agente fica sem acesso aos pedidos até a duplicidade ser resolvida.

Em [Chat](https://admin.sigaseucookie.com.br/chat), a aba **Clientes** funciona antes do pareamento. A busca aceita nome, apelidos ou telefone. A edição do nome no Chat preserva o nome do cadastro. O mesmo contato pode conversar com vários números da loja, com um histórico por linha. Se a conversa vier antes do primeiro pedido, o cadastro posterior vincula o contato pelo telefone. O sistema preserva os desvínculos feitos pela equipe.

Use **Nova conversa** para escolher a linha e o cliente ou informar um telefone brasileiro com DDD. A conversa abre sem enviar nada. Abra a ficha pelo nome para vincular, cadastrar ou desvincular um cliente e iniciar um pedido preenchido. No celular, a ficha abre sobre a conversa.

- O balão aparece ao enviar e o campo fica livre para a próxima mensagem. **Na fila** indica que uma mensagem anterior da conversa ainda está sendo processada. **Enviando** acompanha a transmissão até o recibo. Um tique indica envio, dois indicam entrega e dois azuis indicam leitura. É possível alternar entre as conversas do Chat durante o envio. Mantenha a aba aberta enquanto a fila local é transmitida.
- Se o WhatsApp recusar o envio, use **Tentar novamente** na mensagem afetada. **Sem confirmação** exige conferir o WhatsApp antes de repetir. A fila continua com as mensagens seguintes e preserva o rascunho.
- Os atendentes podem anexar um arquivo por mensagem, de até 10 MB. O chat aceita imagens, vídeos MP4, áudios, PDF, documentos do Office, texto, CSV e ZIP. É possível colar imagens, arrastar arquivos sobre o editor e gravar áudio com permissão do navegador.
- **Cartão fidelidade** prepara o PNG atualizado e sugere o agradecimento se o campo estiver vazio. A equipe revisa antes de enviar.
- A caixa recebe novas mensagens individuais. Em WhatsApp, **Importar recentes** consulta as últimas 100 mensagens da instância e ignora grupos e duplicatas. A importação preserva as contagens de não lidas. Desconectar mantém o histórico.

### Pedidos no Chat, pendências e indicadores

Na ficha de um cliente vinculado, abra **Pedidos** para conferir os itens, alterar a etapa ou registrar um recebimento. Em **Novo pedido**, confira primeiro as vendas em aberto. Se uma delas veio do site, continue no mesmo pedido. Use **É outra compra** só quando o cliente estiver fazendo um pedido adicional. O CRM verifica novamente as vendas em aberto na hora de salvar.

A [Central de pendências](https://admin.sigaseucookie.com.br/pendencias) reúne atendimentos que precisam da equipe, Pix para conferir, links de cartão, pagamentos e entregas. Um pedido pode aparecer em mais de um filtro. O atalho da conversa usa o vínculo confirmado. Registrar o envio do link de cartão mantém a cobrança em aberto até a confirmação do pagamento.

Em [Indicadores do agente](https://admin.sigaseucookie.com.br/configuracoes?aba=indicadores), escolha hoje ou os últimos 7, 30 ou 90 dias. A conversão conta conversas com pelo menos uma nova venda do agente no WhatsApp. O painel separa as compras do site acompanhadas pelo agente, as vendas registradas e os valores entregues e pagos.

## Mensagens e perfil do WhatsApp

Passe o cursor sobre uma mensagem enviada pela loja ou toque nos três pontos ao lado do balão. O menu está disponível depois que a linha confirma o envio.

- **Editar mensagem** corrige textos por até 15 minutos a partir do envio. O CRM exibe a marca “editada”. A confirmação automática de pedido tem dados de pagamento protegidos e não permite edição.
- **Apagar para todos** pede confirmação antes de apagar um texto ou anexo. A pessoa pode já ter visto ou salvo o conteúdo. Se a UAZAPI não confirmar, confira o WhatsApp antes de repetir. O histórico exibe “Mensagem apagada” e o pedido registrado permanece no CRM.
- O webhook atualiza a mensagem original quando chega uma correção ou exclusão pelo celular. A revisão preserva a ordem e não dispara outra resposta do agente. Uma proposta editada ou apagada perde a autorização de fechamento automático.

A lista e a ficha priorizam o nome escolhido pela equipe, depois o cadastro do cliente e o nome informado pelo WhatsApp. Sem nome, aparece o telefone. A foto depende da privacidade do contato. O CRM recebe miniaturas pelos eventos e consulta perfis das conversas existentes em segundo plano, com intervalo de 12 horas por contato. Se a imagem não abrir, o avatar usa as iniciais ou o ícone de telefone.

## Atendimento e repasse

- O agente espera **10 segundos de silêncio** após a última entrada no WhatsApp. Cada mensagem reinicia a espera. Se chegar outra enquanto a resposta estiver sendo preparada, a versão antiga perde a autorização de envio. A geração e a transmissão levam mais alguns segundos.
- A resposta automática considera até 24 mensagens recentes dos dois lados nas últimas 24 horas, inclusive as anteriores à troca de responsável. Importações, envios do Kanban, notas internas e anexos ficam fora do contexto automático. A requisição à OpenAI usa `store: false`. O sistema mascara padrões de telefone, e-mail, credencial e convite, mas outros dados pessoais podem aparecer no texto.
- **Assumir** interrompe a resposta se ainda não tiver sido reservada. Uma resposta manual também assume. **Passar para o agente** e **Voltar para o agente** retomam a conversa após confirmação. Se a loja respondeu por último, o agente espera uma nova mensagem. **Encerrar** arquiva e libera o próximo atendimento.
- Se o cliente pedir uma pessoa, enviar comprovante ou anexo, precisar de encomenda especial, mudança de pedido, conferência de alergia ou outra verificação, a equipe recebe o atendimento. Em caso de falha, confira o alerta e o histórico. Salvar uma chave não dispara respostas retroativas.
- Em cada consulta automática, a ferramenta MCP `consultar_cardapio` lê produtos, estoque e sabores permitidos nas caixas. O agente pode oferecer alternativas e enviar o [cardápio](https://www.sigaseucookie.com.br/#cardapio). O acesso ao catálogo não dá ao modelo credenciais nem permissão para gravar vendas.
- A engrenagem do Chat reúne os filtros, as respostas rápidas e as preferências de leitura e envio. Com o número confirmado e a base de pedidos ativa, o agente e as sugestões manuais consultam os últimos cinco pedidos de varejo. A ficha do Chat permite abrir o pedido no Kanban e voltar à conversa.
- Passe o cursor sobre os ícones ou use Tab para ver o nome de cada ação. No celular, mantenha o ícone pressionado.

## Fechamento de pedidos

1. A retirada fica na Rua O Marizal, 1762, Lagoa Nova. O cliente paga o deslocamento. Pode chamar o próprio Uber ou pedir que a loja chame. Neste último caso, a equipe confirma o destino e a corrida antes de somar o frete ao total.
2. O CRM monta o resumo com quantidades, sabores, valor, forma de recebimento e pagamento. O cliente pode corrigir ou confirmar. O aceite deve vir logo após o resumo do agente, na mesma sessão, em até 20 minutos. Preço, estoque, vínculo e disponibilidade são conferidos de novo no banco antes de registrar a venda.
3. A compra do **site** já existe e já consumiu estoque. O agente cruza as mensagens com os cinco pedidos de varejo mais recentes do cadastro com telefone confirmado. Se houver mais de uma compra em aberto, ele usa data, sabores e valor para identificar a certa. A escolha de uma opção da lista continua valendo nas mensagens seguintes enquanto a lista for a mesma. Não pede código ao cliente. O resumo usa os itens e o total originais e a confirmação atualiza as observações do pedido novo. Se persistir a dúvida, a equipe confere. A venda iniciada no WhatsApp recebe a origem **WhatsApp**.
4. O cliente recebe o código do pedido. O sino **Avisos da equipe** mostra os itens para preparo, valor, forma de recebimento e pendência, com acesso ao pedido e à conversa. Marcar o aviso como lido vale para toda a equipe.
5. No Pix, o servidor envia o CNPJ e o nome configurados apenas ao cliente após o fechamento. A chave fica no Vault. Na mensagem armazenada aparece apenas o final. No cartão, a equipe assume para gerar e enviar o link. O pedido fica com o pagamento pendente até a conferência do extrato. Não há conexão bancária nem baixa por comprovante.

### Cobrança pelo Nubank PJ

A chave Pix configurada aqui identifica a conta para transferência. O CRM não acessa a conta bancária. Para cartão, a equipe gera o link com o valor do pedido em [Cobranças do Nu Empresas](https://nubank.com.br/empresas/solucoes-para-cobranca) e envia pela conversa. Para Pix, confira a entrada e o valor no extrato antes de registrar o recebimento. [Orientação do Nubank sobre comprovantes](https://www.blog.nubank.com.br/comprovante-de-pix-falso-como-identificar-esse-golpe/).

A documentação pública consultada em dezembro de 2026 não traz uma API da conta PJ comum para emitir essas cobranças. O [NuPay for Business](https://docs.nupaybusiness.com.br/checkout/docs/openapi/index.html) documenta um checkout próprio com autorização e credenciais de lojista.

Para automatizar a baixa no futuro, o provedor precisa disponibilizar uma API de cobrança. Para Pix, use uma referência exclusiva por pedido, grave a associação ao `txid`, autentique a notificação e consulte a transação no provedor. Valide o recebedor, o valor e a liquidação antes de registrar um único recebimento. [Especificação da API Pix do Banco Central](https://github.com/bacen/pix-api/blob/master/openapi.yaml).

## Notas internas

Na ficha à direita da conversa ou no nome do cliente no celular, **Notas internas** mostra interesses, itens solicitados, valores citados na conversa e pendências. São resumos para revisão da equipe. Criar uma nota não cria um pedido nem envia uma mensagem.

- Em **Configurações → Agente**, marque **Notas internas** para gerar notas durante o atendimento. No simulador, abra **Nota interna da equipe** para conferir a prévia sem gravar na ficha.
- **Resumir conversa** e **Gerar nova nota** usam até 14 mensagens recentes da conversa, sem anexar os arquivos ou consultar pedidos do cadastro. A nota fica vinculada à mensagem correspondente. O histórico da ficha acompanha as mensagens carregadas. Abra **Carregar anteriores** para ver notas mais antigas.
- Só membros da equipe têm leitura das notas pela política de `chat_mensagens`. A gravação é feita pelo servidor. O conteúdo da nota fica separado do campo de texto, dos webhooks de saída, das prévias de mensagem e do histórico usado para novas respostas.

## Atalhos

Digite `/` no campo de mensagem ou clique em **Atalhos**. Filtre pelo nome, use as setas e confirme com Enter ou toque em uma opção. A mensagem entra no rascunho para revisão. A equipe decide quando enviar.

- `/cadastro` prepara um convite individual. A página pública pede nome e WhatsApp com DDD. O convite exige o número da conversa, vale por 24 horas e funciona uma vez. A confirmação vincula o cliente sem sobrescrever um cadastro existente. O código no fragmento da URL fica fora dos registros de navegação do servidor web.
- `/cartao` prepara o cartão fidelidade e `/sugerir` consulta o agente. `/assumir` assume uma conversa na fila e `/agente` abre a confirmação para entregar o atendimento ao agente.
- `/atalhos` abre o editor de respostas rápidas, também disponível em [Configurações → Chat](https://admin.sigaseucookie.com.br/configuracoes?aba=chat). Comece com `/oi`, `/cardapio`, `/entrega`, `/sabores` e `/obrigado`. Use `{{nome}}` para inserir o primeiro nome da pessoa. As novas respostas ficam restritas à equipe até que você permita o uso pelo agente.

## Automações do Kanban

Abra [Automações](https://admin.sigaseucookie.com.br/automacoes) no menu ou pelo Kanban. Abra o seletor para escolher um fluxo ou use **Nova automação**. No bloco inicial, dê um nome, escolha **Cliente fez uma compra** ou uma etapa e filtre a origem se quiser. Clique nos blocos para editar. Para mover, arraste a alça ou use as setas. No celular, toque no bloco para abrir a edição.

- **WhatsApp do cliente** envia o texto ao telefone do pedido. Pode levar o cartão de fidelidade. A regra **Cartão após a entrega** vem pausada e corresponde à etapa **Pedido entregue**.
- **WhatsApp da equipe** envia uma mensagem separada para um destinatário autorizado. No bloco, abra **Gerenciar números da equipe**. Só a administração pode autorizar e remover cadastros. O envio interno é ignorado se esse número coincidir com o do comprador.
- **Aviso no CRM** coloca a mensagem no sino da equipe com acesso ao pedido, mesmo sem uma linha de WhatsApp. Para as duas ações internas, use `{{nome}}`, `{{pedido}}`, `{{total}}` e `{{etapa}}`.
- As ações do quadro são independentes e saem do mesmo gatilho. Salve para manter o rascunho pausado. Antes de ativar uma regra ou publicar mudanças em uma regra ativa, confira linha, destinatários, texto e anexos.

As regras se aplicam a vendas de varejo. A mensagem ao cliente pode usar `{{nome}}`, `{{pedido}}`, `{{total}}`, `{{etapa}}`, `{{carimbos}}`, `{{faltam}}` e `{{cortesias}}`. O campo `{{fidelidade}}` gera o agradecimento completo. A opção de anexar o cartão gera a imagem separadamente. O envio não resgata cortesias.

Cada ação da regra entra na fila uma vez por pedido, etapa e destino. Pedidos antigos não entram na fila ao ativar uma regra. O banco registra a entrada na etapa, inclusive pelo site e pelo MCP, e só sinaliza o serviço depois da confirmação da venda. Antes de enviar, o serviço confere a regra, o pedido, o telefone e o vínculo. Uma falha do provedor não desfaz a venda.

Em **Histórico**, consulte os 50 disparos mais recentes. Para um envio pendente ou recusado, confira a linha e a conversa antes de usar **Tentar envio**. Se o WhatsApp deixou de confirmar um envio, verifique no aparelho para evitar mensagens duplicadas. As quatro ferramentas de gestão de regras estão em [MCP.md](./MCP.md).

### Simular antes de ativar

1. Em **Automações**, escolha o fluxo e clique no frasco **Simular fluxo**. O simulador usa as edições atuais do quadro, inclusive as que ainda não foram salvas.
2. Busque um cliente por nome, apelido ou telefone. Escolha um dos dez pedidos de varejo mais recentes que não foram cancelados ou crie um cenário fictício com canal, valor e quantidade de cookies.
3. Escolha o evento e clique em **Simular fluxo** no rodapé. Confira as ações, as mensagens, a linha, o aviso interno e a prévia do cartão. Um alerta indica ações já registradas para o mesmo pedido, etapa e destino. Use **Editar cenário** para mudar os dados e repetir o teste.
4. O saldo atual já inclui os pedidos em aberto. Um cenário fictício soma a quantidade indicada. Um cancelamento simulado desconta a quantidade do pedido real. A simulação não salva alterações, ativa regras ou envia mensagens.

## Remarketing manual

Em [Remarketing](https://admin.sigaseucookie.com.br/remarketing), abra a conversa para conhecer o contexto. Use **Preparar mensagem** para escolher a linha, revisar o texto e confirmar a autorização do destinatário. Só o botão **Enviar pelo WhatsApp** solicita o envio individual pela UAZAPI.

Abra **Critérios e mensagens**, escolha o tipo de oportunidade e salve as alterações. As regras são compartilhadas pela equipe. Desligar **Mostrar sugestões deste tipo** pausa apenas essa categoria, mantendo o texto e os critérios para a próxima vez.

- **Compra sem conclusão** pode usar pedidos com itens e quantidades informados no Chat, resumos enviados pelo agente ou palavras da loja. O CRM descarta pedidos que já viraram venda e não acompanha carrinhos anônimos no site.
- **Interesse recente** pode usar perguntas sobre cardápio, preços e sabores, notas de interesse do agente ou palavras da loja. Nos dois tipos de conversa, basta um sinal habilitado. Para buscar só termos personalizados, desmarque os dois sinais padrão. Separe até 20 termos de 2 a 60 caracteres por vírgulas. A busca ignora maiúsculas e considera acentos e sinais.
- **Perto da cortesia** permite escolher quantos cookies podem faltar, de 1 a 9, e limitar a busca aos últimos dias desde a compra. O padrão é faltar até 2 cookies, sem limite de dias desde a compra.

Em cada tipo, escolha as horas sem atividade, o período de busca e o intervalo mínimo entre contatos. Os padrões são 2 horas, 30 dias de histórico de Chat e 7 dias entre contatos. Depois de um envio, o número só volta com um novo sinal. Um número aparece uma vez, na ordem de prioridade acima. O CRM exclui pedidos em andamento, números da loja e contatos internos.

Na mensagem sugerida, insira `{{nome}}` para o primeiro nome ou `{{cardapio}}` para o link do site. Na fidelidade, `{{carimbos}}` e `{{faltam}}` são números e `{{progresso}}` já escreve a frase no singular ou plural. A prévia usa dados de exemplo. **Restaurar mensagem padrão** recupera o texto inicial. Ao preparar o envio para uma pessoa, é possível editar o texto só para ela.

**Últimos contatos** mostra a última tentativa por telefone. Confira o Chat se faltar confirmação. **Pausar sugestões** retira um número da lista em todas as linhas. Em **Pausados**, é possível retomar as sugestões. Pedidos de saída reconhecidos, como **PARAR**, continuam bloqueando o remarketing.

## Operação técnica

O atendimento usa o mesmo Supabase do CRM. A aplicação inicial concede acesso à conta confirmada mais antiga, a única existente na implantação. Para admitir outros atendentes, um administrador do banco deve incluir os IDs verificados do Supabase Auth em `public.chat_equipe`. Os membros compartilham o histórico e as configurações de atendimento. Apenas quem tem `chat_equipe.gerencia_integracoes` pode cadastrar ou remover credenciais, parear aparelhos e importar históricos. O administrador original tem essa autorização. Novos membros ficam sem ela por padrão. Os próprios membros não podem alterar esse acesso.

Para reproduzir em outro ambiente, aplique em ordem as migrações `chat_whatsapp`, `automacoes_kanban`, `aviso_kanban`, `vinculo_cliente_chat`, `resposta_e_repasse_chat`, `atalhos_e_cadastro_chat`, `protecao_credenciais_chat`, `vinculo_nono_digito_chat`, `alternancia_agente_equipe_chat`, `atendimento_vendas_whatsapp`, `identificar_pedidos_pelo_historico`, `fluxos_de_comunicacao_kanban`, `mensagens_e_perfis_whatsapp`, `atendimento_pedidos_e_indicadores`, `remarketing_manual` e `criterios_remarketing`. Publique a função com `supabase functions deploy chat-whatsapp --no-verify-jwt`. O próprio serviço valida a sessão e a equipe, o token e a titularidade do webhook, o convite e o telefone ou a chave do disparo, conforme a rota. O aviso do banco contém apenas um ID e só pode chamar um disparo pendente já autorizado. A origem permitida do navegador e o endereço de retorno usam `origemCRM` em `supabase/functions/chat-whatsapp/integracao.ts`. Ajuste essa constante ao usar outro domínio. O servidor Next usa `sharp` para renderizar o mesmo cartão da ficha do cliente.

A fila de envios manuais usa um identificador único por mensagem. O servidor confere a conta da loja, reserva esse ID e envia com rastreamento à UAZAPI. A confirmação da fila ainda mantém o status **Enviando**. O webhook atualiza a entrega. Se faltar o recibo, o serviço consulta o rastreamento sem reenviar. O agente também usa a fila e confere os recibos. Os disparos do Kanban aguardam a confirmação do provedor.

### Publicação do Web Push

Aplique a migração `notificacoes_web_push` depois das migrações do chat e publique `supabase functions deploy web-push --no-verify-jwt` no mesmo projeto. A função valida o JWT, a sessão e a equipe para as operações de aparelho. Para os eventos, só aceita o identificador aleatório de uso único que o banco entrega por `pg_net` após o commit. A inscrição fica no esquema privado `push_privado`. Nenhum cliente precisa da chave de serviço.

A primeira consulta autorizada cria as chaves VAPID no Vault em `seucookie-push`. Preserve esse registro nas próximas publicações. A troca da chave exige novas inscrições. Ao trocar o domínio, ajuste a origem permitida em `supabase/functions/web-push/notificacoes.ts`. Verifique a entrega com **Enviar teste**. O provedor pode reter um aviso por até 15 minutos. A entrega depende da rede, da permissão do aparelho e do serviço de push.

O [service worker](https://nextjs.org/docs/app/guides/progressive-web-apps) em `/sw.js` é público e não guarda páginas ou dados do CRM. A versão indicada por `X-CRM-Versao` vem de `VERCEL_DEPLOYMENT_ID` ou `NEXT_DEPLOYMENT_ID`, com um identificador gerado no build como alternativa. Mantenha o domínio, o escopo e o identificador do manifesto estáveis.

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
deno check --no-lock --node-modules-dir=none --config supabase/functions/chat-whatsapp/deno.json supabase/functions/chat-whatsapp/index.ts
deno check --no-lock --node-modules-dir=none --config supabase/functions/web-push/deno.json supabase/functions/web-push/index.ts
deno test --no-lock --node-modules-dir=none --config supabase/functions/web-push/deno.json supabase/functions/web-push/notificacoes_test.ts
npm run lint
npm run build
```
