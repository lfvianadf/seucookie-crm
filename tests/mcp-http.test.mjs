import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Supabase simulado: nenhum teste lê ou altera o banco real.
test('MCP: autenticação, isolamento, protocolo, consultas e validação de gravações', { timeout: 90_000 }, async () => {
  const userA = randomUUID(), userB = randomUUID(), clientId = randomUUID(), produtoId = randomUUID(), receitaId = randomUUID();
  const insumoId = randomUUID(), pedidoId = randomUUID(), itemId = randomUUID(), clienteId = randomUUID(), notaId = randomUUID(), notaItemId = randomUUID(), okrId = randomUUID(), resultadoId = randomUUID(), loteId = randomUUID();
  const requests = [];
  let failTable = '', itemValidado = false, automatico = false, pedidoAcertado = false;
  let legado = false, incluirAcerto = false, anoCheio = false, vendaSazonal = false;
  const metasCanal = ['pedidos', 'encomendas'].map(metrica => ({
    metrica, descricao: metrica, alvo: 20,
  }));
  let sugestao = null, historicoTop = [];
  let embalagemTeste;
  const pacoteId = randomUUID(), poteId = randomUUID(), sacolaId = randomUUID();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ZkAAAAASUVORK5CYII=';
  const secret = 'segredo-exclusivo-dos-testes';
  const base64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const sign = (s) => createHmac('sha256', secret).update(s).digest('base64url');
  const disparo = { id: randomUUID(), chave: randomUUID() };
  let cartao;
  const mock = createServer(async (req, res) => {
    const raw = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (req.url === '/functions/v1/chat-whatsapp/automacao') {
      const envio = new Request('http://localhost/', { method: 'POST', headers: req.headers, body: req, duplex: 'half' });
      const form = req.headers['content-type']?.startsWith('multipart/form-data');
      const dados = form ? Object.fromEntries(await envio.formData()) : await envio.json();
      if (dados.chave !== disparo.chave || dados.id !== disparo.id || raw !== 'test-anon-key') {
        res.writeHead(403); res.end(); return;
      }
      res.setHeader('content-type','application/json');
      if (!form) {
        res.end(JSON.stringify({ pedido: pedidoId, etapa: 'entregue', total: 24, nome: 'Clara Silva', saldo: 9, mensagem: '{{fidelidade}}', cartao: true }));
      } else {
        cartao = dados;
        res.end(JSON.stringify({estado: 'enviado'}));
      }
      return;
    }
    const [header, payload, signature] = raw.split('.');
    if (!signature || sign(`${header}.${payload}`) !== signature) {
      res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: 'Invalid token' })); return;
    }
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    let body = ''; for await (const chunk of req) body += chunk;
    const bodyJson = body && req.headers['content-type']?.includes('application/json') ? JSON.parse(body) : null;
    requests.push({ url: req.url, method: req.method, user: claims.sub, body: bodyJson });
    res.setHeader('content-type', 'application/json');
    if (req.url.startsWith('/auth/v1/user')) { res.end(JSON.stringify({ id: claims.sub, role: 'authenticated', aud: 'authenticated' })); return; }
    if (req.url.startsWith('/storage/v1/object/sign/')) { res.end(JSON.stringify({ signedURL: '/object/sign/notas-fiscais/nota.png?token=teste' })); return; }
    if (req.url.startsWith('/storage/') || req.url.startsWith('/functions/')) { res.end(JSON.stringify({ Key: 'nota.png' })); return; }
    const url = new URL(req.url, 'http://localhost');
    const table = url.pathname.split('/').pop();
    if (failTable === table) { res.statusCode = 400; res.end(JSON.stringify({ message: 'Operação recusada pelo banco', code: '23503' })); return; }
    if (table === 'resumo_caixa') { res.end(JSON.stringify({ saldo: 48.55, revisao: 7, entradas: 78.55, saidas: 30, movimentos: [], pagamentos: [] })); return; }
    if (table === 'ajustar_saldo_caixa') { res.end(JSON.stringify(bodyJson.p_saldo)); return; }
    if (url.pathname.includes('/rpc/')) { res.end(JSON.stringify(randomUUID())); return; }
    const fixtures = {
      chat_equipe: [{ usuario_id: claims.sub }],
      chat_numeros: [{ id: clienteId, nome: 'Loja', estado: 'conectado', telefone: '558500000000' }],
      chat_automacoes: [{ id: produtoId, nome: 'Entrega', numero_id: clienteId, ativa: false, cartao: true, etapa: 'entregue', mensagem: '{{fidelidade}}' }],
      chat_disparos: [], chat_destinos_internos:[{id:clienteId,nome:"Cozinha",telefone:"5584997777666"}],
      produtos: [{ id: produtoId, nome: 'Cookie', tipo_produto: 'cookie', receita_id: receitaId, qtd_estoque: 17, preco: 10.9, canal: 'varejo', disponivel: true, produto_box_itens: [] }],
      insumos: [{ id: insumoId, nome: claims.sub, unidade_base: 'g', categoria: 'secos', custo_medio_por_unidade: 40, estoque_atual: 1000 }],
      receitas: [{ id: receitaId, nome: 'Massa', rendimento_cookies: 10 }],
      receita_insumos: [{ receita_id: receitaId, insumo_id: insumoId, quantidade: 1000 }],
      producoes: [{ id: randomUUID(), quantidade_produzida: 20, data: '2026-11-01T12:00:00Z' }],
      pedidos: [{ id: pedidoId, data_pedido: '2026-11-01T12:00:00Z', updated_at: '2026-11-01T12:00:00Z', status: 'novo', tipo_venda: 'varejo', valor_total: 10.9, desconto: 0, valor_liquido_recebido: null, observacoes: 'Preservar', encomenda_acertos: pedidoAcertado ? { id: randomUUID() } : null,
        pedido_custos_receita: [{ produto_id: produtoId, custo_unitario: 3, sugestoes_finalizacao: sugestao }],
        pedido_finalizacoes_historico: historicoTop, pedido_finalizacoes: [],
        pedido_embalagens_historico: [], pedido_embalagens: [{ quantidade: 2, preco_unitario: 0.25 }, { quantidade: 1, preco_unitario: 1 }],
        pedido_itens: [{ id: itemId, produto_id: produtoId, quantidade: 1, preco_unitario: 10.9, produtos: { tipo_produto: 'cookie' }, pedido_item_composicao: [] }] }],
      pedido_custos_receita: legado ? [{ produto_id: produtoId, sugestoes_finalizacao: null }] : [],
      pedido_itens: [{ id: itemId, produto_id: produtoId, quantidade: 1, preco_unitario: 10.9 }],
      clientes: [{ id: clienteId, nome: 'Pedro', telefone: '85999999999', endereco: 'Rua teste' }],
      insumo_lotes: [{ id: loteId, insumo_id: insumoId, quantidade: 1000, preco_unitario: 0.04, data: '2026-10-10T12:00:00Z' }],
      perdas: [], encomenda_acertos: incluirAcerto ? [{
        pedido_id: pedidoId, data: '2026-11-12T12:00:00Z', valor_recebido: 30,
        pedidos: { status: 'entregue', valor_total: 40, pedido_itens: [{ produto_id: produtoId, quantidade: 4, pedido_item_composicao: [] }],
          pedido_custos_receita: [{ produto_id: produtoId, custo_unitario: 3 }],
          pedido_embalagens_historico: [], pedido_embalagens: [{ quantidade: 2, preco_unitario: 0.75 }] },
        encomenda_acerto_itens: [{ produto_id: produtoId, qtd_entregue: 4, qtd_sobra: 1 }],
      }] : [], encomenda_acerto_itens: [],
      custos_mensais: [{ id: randomUUID(), descricao: 'Aluguel', valor: 80, competencia: '2026-11-01', tipo: 'recorrente', parcelas: null, encerrado_em: null }],
      okrs: [{ id: okrId, objetivo: 'Crescer', okr_resultados: [{ id: resultadoId, descricao: 'Venda', metrica: 'vendas', alvo: 109, progresso_manual: 0 }] }],
      okr_resultados: [{ id: resultadoId, okr_id: okrId, metrica: automatico ? 'vendas' : 'manual', progresso_manual: 0 }],
      notas_fiscais: [{ id: notaId, foto_url: 'nota.png', data_compra: '2026-10-10' }],
      nota_itens: [{ id: notaItemId, nota_id: notaId, texto_original: 'FARINHA', quantidade: 1000, valor: 40, validado: itemValidado }],
      fidelidade_clientes: [{ cliente_id: clienteId, nome: 'Pedro', telefone: '85999999999', cookies_no_cartao: 12 }],
    };
    let rows = fixtures[table] ?? [];
    if (table === 'pedidos' && embalagemTeste) {
      rows = [{ ...rows[0], ...embalagemTeste }];
    }
    if (table === 'insumos' && url.searchParams.get('categoria') === 'eq.embalagens') {
      rows = [[pacoteId, 'Adesivo (nutella)', 10], [poteId, 'Caixinha - 1 cookie', 10], [sacolaId, 'Sacola kraft P', 0]]
        .map(([id, nome, estoque_atual]) => ({ id, nome, estoque_atual, custo_medio_por_unidade: 0.5,
          insumo_lotes: [{ quantidade_restante: estoque_atual, preco_unitario: 0.5 }] }));
    }
    if (vendaSazonal && table === 'pedidos' && url.searchParams.get('tipo_venda') === 'eq.varejo') {
      const item = { produto_id: produtoId, quantidade: 1, preco_unitario: 39.9, pedido_item_composicao: [] };
      rows = [
        { ...rows[0], valor_total: 199.5, pedido_itens: Array(5).fill(item), pedido_custos_receita: [{ produto_id: produtoId, custo_unitario: 0 }], pedido_embalagens: [] },
        { ...rows[0], id: randomUUID(), valor_liquido_recebido: 9 },
      ];
    }
    if (anoCheio && table === 'pedidos' && url.searchParams.get('tipo_venda') === 'eq.varejo') {
      const offset = Number(url.searchParams.get('offset'));
      rows = Array.from({ length: Math.min(1001 - offset, Number(url.searchParams.get('limit'))) }, () => ({ ...rows[0], valor_liquido_recebido: 7 }));
    }
    if (incluirAcerto && table === 'pedidos' && url.searchParams.get('tipo_venda') === 'eq.varejo') {
      const item = rows[0].pedido_itens[0];
      rows[0].pedido_itens = [
        { ...item, quantidade: 2 },
        { ...item, quantidade: 1, pedido_item_composicao: [{ cookie_produto_id: produtoId, quantidade: 4 }] },
      ];
    }
    if (incluirAcerto && table === 'okrs') rows[0].okr_resultados = metasCanal;
    if (url.searchParams.get('tipo_venda') === 'eq.encomenda') {
      const base = { ...rows[0], tipo_venda: 'encomenda' };
      const item = base.pedido_itens[0];
      rows = incluirAcerto ? [
        { ...base, data_pedido: '2026-11-01T02:59:59Z', encomenda_acertos: { id: randomUUID() },
          pedido_itens: [{ ...item, quantidade: 4 }] },
        { ...base, data_pedido: '2026-11-01T03:00:00Z', pedido_itens: [
          { ...item, quantidade: 3 },
          { ...item, quantidade: 2, pedido_item_composicao: [{ quantidade: 5 }, { quantidade: 3 }] },
        ] },
        { ...base, data_pedido: '2026-11-08T03:00:00Z' },
        { ...base, data_pedido: '2026-11-04T12:00:00Z', status: 'cancelado' },
      ] : [];
      if (url.searchParams.get('status') === 'neq.cancelado') rows = rows.filter(r => r.status !== 'cancelado');
    }
    if (url.searchParams.get('validado') === 'eq.true') rows = rows.filter((r) => r.validado);
    if (url.searchParams.has('telefone') || (url.searchParams.has('or') && req.method !== 'PATCH')) rows = [];
    if (req.method === 'POST') rows = [{ id: randomUUID(), ...bodyJson }];
    if (req.method === 'PATCH') {
      const versao = url.searchParams.get('updated_at');
      if (versao) rows = rows.filter(r => versao === 'eq.' + r.updated_at);
      rows = rows.map((r) => ({ ...r, ...bodyJson }));
    }
    if (req.method === 'DELETE' || (req.method === 'PATCH' && !url.searchParams.has('select'))) { res.statusCode = 204; res.end(); return; }
    res.setHeader('content-range', `0-${Math.max(rows.length-1, 0)}/${rows.length}`);
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(JSON.stringify(req.headers.accept?.includes('vnd.pgrst.object') ? rows[0] : rows));
  }).listen(0, '127.0.0.1');
  await once(mock, 'listening');
  const supabaseUrl = `http://127.0.0.1:${mock.address().port}`;
  // Porta livre para o processo Next, evitando conflito com o CRM em uso.
  const portProbe = createServer().listen(0, '127.0.0.1'); await once(portProbe, 'listening');
  const port = portProbe.address().port; await new Promise((resolve) => portProbe.close(resolve));
  const origin = `http://localhost:${port}`;
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key', MCP_PUBLIC_URL: origin, MCP_OAUTH_CLIENT_ID: clientId, MCP_ALLOWED_USER_IDS: `${userA},${userB}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = ''; app.stdout.on('data', (s) => { logs = (logs + s).slice(-10000); }); app.stderr.on('data', (s) => { logs = (logs + s).slice(-10000); });
  const token = (overrides = {}) => {
    const data = `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: userA, iss: `${supabaseUrl}/auth/v1`, aud: 'authenticated', role: 'authenticated', client_id: clientId, exp: Math.floor(Date.now()/1000)+3600, ...overrides })}`;
    return `${data}.${sign(data)}`;
  };
  const url = new URL('/api/mcp', origin);
  const headers = (value = token()) => ({ Authorization: `Bearer ${value}`, Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' });
  const clients = [];
  try {
    let ready = false;
    for (let i=0; i<150; i++) {
      try { const res = await fetch(new URL('/.well-known/oauth-protected-resource', origin)); if (res.ok) { ready = true; break; } } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(ready, logs);
    const entregar = body => fetch(new URL('/api/automacoes', origin), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal((await entregar({})).status,400);
    assert.equal((await entregar({ ...disparo, texto: 'substituição' })).status,400);
    assert.equal((await entregar({ ...disparo, chave: randomUUID() })).status,403);
    assert.equal(cartao,undefined);
    assert.equal((await entregar(disparo)).status,204);
    assert.equal(cartao.acao,'disparar');
    assert.match(cartao.texto,/Oi, Clara!/);
    assert.match(cartao.texto,/falta só 1 cookie/);
    assert.equal(cartao.arquivo.type,'image/png');
    const imagemCartao = Buffer.from(await cartao.arquivo.arrayBuffer());
    assert.equal(imagemCartao.subarray(1,4).toString(),'PNG');
    assert.equal(imagemCartao.readUInt32BE(16),1800);
    assert.equal(imagemCartao.readUInt32BE(20),1240);
    let res = await fetch(url, { method: 'POST', body: '{}' }); assert.equal(res.status, 401); assert.ok(res.headers.get('www-authenticate'));
    for (const bad of ['invalid', 'e30.e30.eA', token({ exp: 1 }), token({ sub: randomUUID() }), token({ client_id: randomUUID() }), token({ iss: 'https://evil.test' })]) {
      res = await fetch(url, { method: 'POST', headers: headers(bad), body: '{}' }); assert.ok([401,403].includes(res.status), `${bad}: ${res.status}`);
    }
    res = await fetch(url, { method: 'POST', headers: { ...headers(), Origin: 'https://evil.test' }, body: '{}' }); assert.equal(res.status,403);
    res = await fetch(url, { method: 'POST', headers: headers(), body: 'x'.repeat(3_000_001) }); assert.equal(res.status,413);
    const connect = async (jwt) => {
      const client = new Client({ name: 'mcp-test', version: '1.0.0' });
      await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { Authorization: `Bearer ${jwt}` } } }));
      clients.push(client); return client;
    };
    const a = await connect(token()), b = await connect(token({ sub: userB }));
    const { tools } = await a.listTools(); assert.equal(tools.length,60);
    for (const t of tools) assert.equal(t.annotations.destructiveHint, !t.annotations.readOnlyHint, t.name);
    assert.ok(tools.find((t) => t.name === 'consultar').annotations.readOnlyHint);
    const menu = await a.callTool({ name: 'consultar_cardapio', arguments: {} });
    assert.equal(menu.structuredContent.produtos[0].nome, 'Cookie');
    assert.equal(menu.structuredContent.produtos[0].disponivel, true);
    assert.equal(menu.structuredContent.produtos[0].estoque, 17);
    assert.ok(!JSON.stringify(menu.structuredContent).includes(receitaId));
    const filtros = new URL(requests.find(r => r.url.startsWith('/rest/v1/produtos')).url, 'https://teste.invalid').searchParams;
    assert.equal(filtros.get('codigo_natal'), 'is.null');
    assert.equal(filtros.get('arquivado'), 'eq.false');
    const [ra, rb] = await Promise.all([a.callTool({ name: 'consultar', arguments: { entidade: 'insumos' } }), b.callTool({ name: 'consultar', arguments: { entidade: 'insumos' } })]);
    assert.equal(JSON.parse(ra.content[0].text).registros[0].nome,userA);
    assert.equal(JSON.parse(rb.content[0].text).registros[0].nome,userB);
    const writesBefore = requests.filter((r) => r.method === 'POST').length;
    for (const call of [
      { name: 'cadastrar_insumo', arguments: { nome: 'Farinha', unidade_base: 'kg' } },
      { name: 'registrar_producao', arguments: { receitaId, produtoId, quantidade: -1 } },
      { name: 'cadastrar_pedido', arguments: { clienteNome: 'Teste', clienteTelefone: '', itens: [{ produto_id: produtoId, quantidade: 1, preco_unitario: 10 }] } },
      { name: 'cadastrar_produto', arguments: { nome: 'Cookie', preco: 10, qtd_estoque: -1 } },
    ]) assert.equal((await a.callTool(call)).isError, true);
    assert.equal(requests.filter((r) => r.method === 'POST').length, writesBefore);
    assert.ok(!(await a.callTool({ name: 'cadastrar_insumo', arguments: { nome: 'Farinha', unidade_base: 'g' } })).isError);
    assert.ok(!(await a.callTool({ name: 'registrar_producao', arguments: { receitaId, produtoId, quantidade: 20 } })).isError);
    assert.equal(requests.find((r) => r.url.includes('/rpc/registrar_producao')).body.p_quantidade,20);
    assert.ok(!(await a.callTool({ name: 'atualizar_produto', arguments: { id: produtoId, nome: 'Cookie novo' } })).isError);
    const productUpdate = requests.find((r) => r.method === 'PATCH' && r.url.startsWith('/rest/v1/produtos'));
    assert.equal(productUpdate.body.nome, 'Cookie novo'); assert.ok(!('qtd_estoque' in productUpdate.body));
    const call = async (name, args = {}) => {
      const result = await a.callTool({ name, arguments: args });
      assert.ok(!result.isError, `${name}: ${JSON.stringify(result.content)}`);
      return result.content[0].type === 'text' ? JSON.parse(result.content[0].text) : result.content[0];
    };
    const reject = async (name, args) => assert.equal((await a.callTool({ name, arguments: args })).isError, true, name);
    const confirmar = 'confirmar_finalizacoes_pedido';
    assert.equal(tools.find(t => t.name === confirmar).annotations.readOnlyHint, false);
    const consultaPedido = async () => (await call('consultar', { entidade: 'pedidos', id: pedidoId })).registros[0];
    assert.equal((await consultaPedido()).finalizacao.estado, 'legado');
    const top = { insumo_id: insumoId, unidade_base: 'g', quantidade: 5 };
    sugestao = [{ ...top, nome: 'Nutella' }];
    assert.deepEqual((await consultaPedido()).finalizacao, {
      revisao: 0, estado: 'pendente', sugestao: [{ ...sugestao[0], cookies: 1, porCookie: 5 }],
    });
    const uso = { pedidoId, revisao: 0, finalizacoes: [top] };
    const antes = requests.length;
    for (const invalido of [
      { ...uso, revisao: -1 }, { ...uso, revisao: 1 }, { ...uso, corrigir: true },
      { ...uso, finalizacoes: [] }, { ...uso, semFinalizacao: true },
      { ...uso, finalizacoes: [top, top] }, { ...uso, finalizacoes: [{ ...top, unidade_base: 'ml' }] },
      { ...uso, finalizacoes: [{ ...top, quantidade: 0.0001 }] }, { ...uso, status: 'entregue' },
    ]) await reject(confirmar, invalido);
    assert.ok(requests.slice(antes).every(r => r.method === 'GET'));
    await call(confirmar, uso);
    const baixa = requests.at(-1);
    assert.equal(baixa.user, userA);
    assert.equal(baixa.url, '/rest/v1/rpc/definir_finalizacoes_pedido');
    assert.deepEqual(baixa.body, { p_pedido: pedidoId, p_revisao: 0, p_finalizacoes: [{ insumo_id: insumoId, quantidade: 5 }] });
    await call(confirmar, { ...uso, revisao: 1, corrigir: true, finalizacoes: [{ ...top, quantidade: 2.75 }] });
    assert.deepEqual(requests.at(-1).body.p_finalizacoes, [{ insumo_id: insumoId, quantidade: 2.75 }]);
    await call(confirmar, { pedidoId, revisao: 2, corrigir: true, finalizacoes: [], semFinalizacao: true });
    assert.deepEqual(requests.at(-1).body, { p_pedido: pedidoId, p_revisao: 2, p_finalizacoes: [] });
    historicoTop = [{ revisao: 2 }, { revisao: 3 }, { revisao: 1 }];
    assert.deepEqual((await consultaPedido()).finalizacao, { estado: 'sem_finalizacao', revisao: 3, sugestao: [] });
    historicoTop = [];
    failTable = 'definir_finalizacoes_pedido';
    await reject(confirmar, uso);
    failTable = '';
    sugestao = null;
    const embalar = 'confirmar_embalagens_pedido';
    assert.equal(tools.find(t => t.name === embalar).annotations.readOnlyHint, false);
    const item = { produto_id: produtoId, quantidade: 2, produtos: { nome: 'Nutella', tipo_produto: 'cookie', canal: 'varejo' }, pedido_item_composicao: [] };
    const pendente = { pedido_itens: [item], pedido_embalagens: [], pedido_embalagens_historico: [] };
    const caixa = { insumo_id: poteId, quantidade: 2 };
    const usoCaixa = { pedidoId, revisao: 0, embalagens: [caixa] };
    const semUso = { pedidoId, revisao: 0, embalagens: [], semEmbalagem: true };
    const antesDeEmbalar = requests.length;
    assert.equal((await consultaPedido()).embalagem.estado, 'confirmada');
    await reject(embalar, usoCaixa);
    embalagemTeste = pendente;
    const sugestaoEmbalagem = (await consultaPedido()).embalagem;
    assert.equal(sugestaoEmbalagem.estado, 'pendente');
    assert.deepEqual(sugestaoEmbalagem.sugestao.map(s => [s.insumo_id, s.quantidade]), [[pacoteId, 2], [poteId, 2], [sacolaId, 1]]);
    assert.match(sugestaoEmbalagem.sugestao[2].aviso, /Saldo insuficiente/);
    assert.ok(requests.some(r => r.url.includes('categoria=eq.embalagens') && r.url.includes('unidade_base=eq.un') && r.url.includes('arquivado=eq.false')));
    for (const invalido of [
      { ...usoCaixa, revisao: 1 }, { ...usoCaixa, corrigir: true }, { ...usoCaixa, revisao: -1 },
      { ...usoCaixa, embalagens: [] }, { ...usoCaixa, semEmbalagem: true }, { ...usoCaixa, status: 'entregue' },
      { ...usoCaixa, embalagens: [caixa, caixa] }, { ...usoCaixa, embalagens: [{ ...caixa, quantidade: 1.5 }] },
      { ...usoCaixa, embalagens: [{ ...caixa, quantidade: 0 }] },
    ]) await reject(embalar, invalido);
    assert.ok(requests.slice(antesDeEmbalar).every(r => r.method === 'GET'));
    await call(embalar, usoCaixa);
    assert.equal(requests.at(-1).user, userA);
    assert.equal(requests.at(-1).url, '/rest/v1/rpc/definir_embalagens_pedido');
    assert.deepEqual(requests.at(-1).body, { p_pedido: pedidoId, p_revisao: 0, p_embalagens: [caixa] });
    await call(embalar, semUso);
    assert.deepEqual(requests.at(-1).body, { p_pedido: pedidoId, p_revisao: 0, p_embalagens: [] });
    embalagemTeste = { ...pendente, pedido_embalagens: [caixa] };
    await call(embalar, { ...semUso, corrigir: true });
    embalagemTeste = { ...pendente, pedido_embalagens_historico: [{ revisao: 2 }, { revisao: 1 }] };
    assert.deepEqual((await consultaPedido()).embalagem, { estado: 'sem_embalagem', revisao: 2, sacolaManual: false, sugestao: [] });
    await call(embalar, { ...usoCaixa, revisao: 2, corrigir: true });
    assert.equal(requests.at(-1).body.p_revisao, 2);
    failTable = 'definir_embalagens_pedido';
    await reject(embalar, { ...usoCaixa, revisao: 2, corrigir: true });
    failTable = '';
    for (const caso of [{ status: 'cancelado' }, { tipo_venda: 'encomenda' },
      { pedido_itens: [{ ...item, produtos: { ...item.produtos, codigo_natal: 'natal' } }] }]) {
      embalagemTeste = { ...pendente, ...caso };
      assert.deepEqual((await consultaPedido()).embalagem.sugestao, []);
    }
    embalagemTeste = { ...pendente, pedido_itens: [{ ...item, quantidade: 7 }] };
    assert.ok((await consultaPedido()).embalagem.sacolaManual);
    embalagemTeste = undefined;
    const regras = await call('consultar_automacoes', { pedidoId });
    assert.equal(regras.numeros[0].id, clienteId);
    assert.ok(requests.find(r => r.url.includes('/chat_disparos?') && r.url.includes('pedido_id=eq.') && !r.url.includes('chave')));
    const regra = { nome: 'Cartão', etapa: 'entregue', numero_id: clienteId, mensagem: '{{fidelidade}}', cartao: true };
    const nova = await call('salvar_automacao', regra);
    assert.equal(nova.ativa, false);
    assert.equal(nova.origem, null);
    assert.deepEqual(regras.destinos,[{id:clienteId,nome:"Cozinha"}]);
    const fluxo = await call('salvar_automacao',{nome:"Pedido criado",etapa:"novo",ao_criar:true,origem:"whatsapp",aviso_interno:"Separar {{pedido}}",mensagem_interna:"Oi, {{nome}}",destino_id:clienteId,numero_id:clienteId});
    assert.equal(fluxo.ativa,false);
    assert.equal(fluxo.mensagem,null);
    assert.equal(fluxo.ao_criar,true);
    assert.equal(fluxo.destino_id,clienteId);
    await reject('salvar_automacao', { nome:"Vazia",etapa:"novo" });
    await reject('salvar_automacao', { ...regra,aviso_interno:"{{fidelidade}}" });
    await reject('salvar_automacao', { ...regra, destino_id:clienteId });
    await reject('salvar_automacao', { ...regra, ativa: true });
    await reject('salvar_automacao', { ...regra, etapa: 'cancelado' });
    await reject('salvar_automacao', { ...regra, mensagem: '{{desconhecido}}' });
    await reject('salvar_automacao', { ...regra, numero_id: 'inválido' });
    assert.equal((await call('ativar_automacao', { id: produtoId, ativa: true })).ativa, true);
    assert.equal((await call('ativar_automacao', { id: produtoId, ativa: false })).ativa, false);
    assert.ok(!requests.some(r => r.url.startsWith('/functions/v1/chat-whatsapp')));
    for (const estado of ['novo', 'em_producao', 'pronto', 'saiu_entrega', 'entregue', 'cancelado']) await call('atualizar_status_pedido', { id: pedidoId, status: estado });
    assert.deepEqual(requests.filter((r) => r.method === 'PATCH' && r.body?.status).map((r) => r.body.status), ['novo', 'em_producao', 'pronto', 'saiu_entrega', 'entregue', 'cancelado']);
    await call('atualizar_cliente', { id: clienteId, endereco: 'Novo endereço' });
    assert.equal(requests.find((r) => r.method === 'PATCH' && r.url.includes('/clientes')).body.telefone, '85999999999');
    await call('editar_lote_insumo', { loteId, quantidade: 2, valorPago: 80 });
    assert.equal(requests.find((r) => r.url.includes('/rpc/editar_lote_insumo')).body.p_data, '2026-10-10T12:00:00Z');
    legado = true;
    const antesDeEditar = requests.length;
    await reject('atualizar_pedido', { pedidoId, itens: [{ id: itemId, produto_id: produtoId, quantidade: 2, preco_unitario: 10.9 }] });
    assert.ok(requests.slice(antesDeEditar).every(r => r.method === 'GET'));
    legado = false;
    await call('atualizar_pedido', { pedidoId, itens: [{ id: itemId, produto_id: produtoId, quantidade: 2, preco_unitario: 10.9 }] });
    assert.equal(requests.find((r) => r.method === 'PATCH' && r.body?.valor_total).body.valor_total, 21.8);
    await reject('atualizar_pedido', { pedidoId, itens: [{ id: randomUUID(), produto_id: produtoId, quantidade: 1, preco_unitario: 10.9 }] });
    await reject('cadastrar_produto', { nome: 'Box', preco: 30, tipo_produto: 'box', box_cookies: [produtoId, produtoId] });
    await reject('atualizar_insumo', { id: insumoId, unidade_base: 'un' });
    await call('cadastrar_custo_mensal', { descricao: 'Energia', valor: 80, mes: '2026-11', tipo: 'recorrente' });
    assert.equal(requests.find((r) => r.method === 'POST' && r.url.includes('/custos_mensais')).body.competencia, '2026-11-01');
    await reject('cadastrar_custo_mensal', { descricao: 'Forno', valor: 100, mes: '2026-11', tipo: 'parcelado' });
    await call('atualizar_progresso_okr', { resultadoId, progresso: 4 });
    automatico = true;
    await reject('atualizar_progresso_okr', { resultadoId, progresso: 4 });
    await reject('atualizar_okr', { id: okrId, objetivo: 'Teste', resultados: [{ id: randomUUID(), descricao: 'Inválido', metrica: 'manual', alvo: 10 }] });
    const financeiro = await call('consultar_financeiro', { mes: '2026-11' });
    assert.equal(financeiro.caixa.saldo, 48.55);
    const conferir = { saldo: 65.31, motivo: 'Conferência da loja', revisao: financeiro.caixa.revisao };
    assert.equal((await call('ajustar_saldo_caixa', conferir)).saldo, 65.31);
    assert.deepEqual(requests.at(-1).body, { p_saldo: 65.31, p_motivo: conferir.motivo, p_revisao: 7 });
    await reject('ajustar_saldo_caixa', { ...conferir, saldo: -100 });
    await reject('ajustar_saldo_caixa', { ...conferir, saldo: 10.911 });
    await reject('ajustar_saldo_caixa', { ...conferir, revisao: 0 });
    const receber = { id: pedidoId, recebido: true, valor: 10.9 };
    const versao = (await consultaPedido()).updated_at;
    const finalizar = { ...receber, formaPagamento: 'pix', desconto: 1.25, entregar: true, versao };
    const ferramenta = tools.find(t => t.name === 'definir_recebimento_pedido');
    assert.ok(ferramenta.annotations.openWorldHint);
    for (const campo of Object.keys(finalizar)) assert.ok(ferramenta.inputSchema.properties[campo], campo);
    const antesDeReceber = requests.length;
    await reject('definir_recebimento_pedido', receber);
    await reject('definir_recebimento_pedido', { ...receber, formaPagamento: 'na_retirada' });
    await reject('definir_recebimento_pedido', { ...receber, recebido: false, formaPagamento: 'pix' });
    for (const desconto of [-1, 1.001, receber.valor, 11]) {
      await reject('definir_recebimento_pedido', { ...finalizar, desconto });
    }
    await reject('definir_recebimento_pedido', { ...finalizar, recebido: false });
    await reject('definir_recebimento_pedido', { ...finalizar, versao: undefined, entregar: false });
    await reject('definir_recebimento_pedido', { ...finalizar, versao: undefined, desconto: 0 });
    assert.ok(requests.slice(antesDeReceber).every(r => r.method === 'GET'));
    await reject('definir_recebimento_pedido', { ...finalizar, versao: '2026-10-31T11:00:00Z' });
    const antesDeFinalizar = requests.length;
    const entregue = await call('definir_recebimento_pedido', finalizar);
    assert.equal(entregue.status, 'entregue');
    assert.equal(entregue.desconto, 1.25);
    const gravacoes = requests.slice(antesDeFinalizar).filter(r => r.method !== 'GET');
    assert.equal(gravacoes.length, 1);
    assert.deepEqual(gravacoes[0].body, { pagamento_recebido: true, forma_pagamento: 'pix', desconto: 1.25, status: 'entregue' });
    assert.equal(new URLSearchParams(gravacoes[0].url.split('?')[1]).get('updated_at'), 'eq.' + versao);
    await call('definir_recebimento_pedido', { ...receber, formaPagamento: 'pix' });
    assert.deepEqual(requests.at(-1).body, { pagamento_recebido: true, forma_pagamento: 'pix' });
    assert.match(requests.at(-1).url, /valor_liquido_recebido.eq.10.9/);
    await call('definir_recebimento_pedido', { ...receber, recebido: false });
    assert.deepEqual(requests.at(-1).body, { pagamento_recebido: false, forma_pagamento: null });
    const pagar = { custoId: randomUUID(), mes: '2026-11', valor: 80, pago: true };
    await call('definir_pagamento_custo', pagar);
    assert.deepEqual(requests.at(-1).body, { custo_id: pagar.custoId, competencia: '2026-11-01', valor: 80 });
    await reject('definir_pagamento_custo', { ...pagar, pago: false });
    await reject('definir_pagamento_custo', { ...pagar, pagamentoId: randomUUID() });
    assert.equal(financeiro.vendas, 10.9); assert.equal(financeiro.custoDosVendidos, 4.5); assert.equal(financeiro.custosFixos, 80);
    assert.ok(Math.abs(financeiro.lucro - (10.9 - 4.5 - 80)) < 0.000001);
    assert.equal(financeiro.itensVarejo[0].unidadesSemCusto, 0);
    vendaSazonal = true;
    const sazonal = await call('consultar_financeiro', { mes: '2026-11' });
    assert.deepEqual(sazonal.itensVarejo, [
      { produtoId, nome: 'Cookie', quantidade: 6, valorBruto: 210.4, unidadesSemCusto: 5 },
    ]);
    assert.equal(sazonal.vendas, 208.5);
    assert.equal(sazonal.custoDosVendidos, 4.5);
    assert.equal(sazonal.pendentes, 1);
    assert.equal(sazonal.lucro, null);
    assert.equal(sazonal.contribuicao.pedidos, 1);
    assert.equal(sazonal.contribuicao.margem, 4.5);
    assert.equal(sazonal.contribuicao.receita, 10.9);
    vendaSazonal = false;
    incluirAcerto = true;
    const comAcerto = await call('consultar_financeiro', { mes: '2026-11' });
    assert.equal(comAcerto.encomenda.custoDosVendidos, 10.5);
    assert.equal(comAcerto.encomenda.lucroBruto, 19.5);
    assert.equal(comAcerto.encomenda.margemBruta, 65);
    assert.equal(comAcerto.pedidos, 2);
    const porCanal = await call('consultar_okrs', { ano: '2026' });
    assert.deepEqual(porCanal.objetivos[0].okr_resultados.map(r => r.atual), [6, 16]);
    assert.equal(porCanal.meses[9].encomendas, 4);
    assert.equal(porCanal.meses[10].pedidos, 6);
    assert.equal(porCanal.meses[10].encomendas, 12);
    const semanaCanal = await call('consultar_okrs', { semana: '2026-11-05' });
    assert.deepEqual(semanaCanal.objetivos[0].okr_resultados.map(r => r.atual), [6, 11]);
    await call('cadastrar_okr', { objetivo: 'Canais', mes: '2026-11', resultados: metasCanal });
    assert.deepEqual(requests.findLast(r => r.url.includes('/rpc/salvar_meta_crm')).body.p_resultados, metasCanal);
    incluirAcerto = false;
    const anual = await call('consultar_okrs', { ano: '2026' });
    assert.equal(anual.meses.length, 12);
    assert.equal(anual.meses[10].vendas, 10.9);
    assert.equal(anual.meses[10].pedidos, 1);
    assert.equal(anual.meses[10].cookiesProduzidos, 20);
    assert.equal(anual.meses[11].lucro, -80);
    assert.ok(requests.some(r => r.url.includes('anual=eq.true') && r.url.includes('competencia=eq.2026-01-01')));
    anoCheio = true;
    const paginado = await call('consultar_okrs', { ano: '2026' });
    assert.equal(paginado.meses[10].pedidos, 1001);
    assert.equal(paginado.objetivos[0].okr_resultados[0].atual, 7007);
    anoCheio = false;
    await reject('consultar_okrs', { mes: '2026-11', ano: '2026' });
    await reject('consultar_okrs', { mes: '2026-11', semana: '2026-11-05' });
    const semanal = await call('consultar_okrs', { semana: '2026-11-05' });
    assert.equal(semanal.inicio, '2026-11-01');
    assert.equal(semanal.fim, '2026-11-07');
    assert.ok(requests.some(r => r.url.includes('semanal=eq.true') && r.url.includes('anual=eq.false') && r.url.includes('competencia=eq.2026-11-01')));
    await call('cadastrar_okr', { objetivo: 'Crescer', semana: '2027-01-02', resultados: [{ descricao: 'Vendas', metrica: 'vendas', alvo: 500 }] });
    assert.ok(requests.some(r => r.url.includes('/rpc/salvar_meta_crm') && r.body.p_semanal && !r.body.p_anual && r.body.p_competencia === '2026-12-27'));
    await call('cadastrar_okr', { objetivo: 'Crescer', ano: '2027', resultados: [{ descricao: 'Vendas', metrica: 'vendas', alvo: 5000 }] });
    assert.ok(requests.some(r => r.url.includes('/rpc/salvar_meta_crm') && r.body.p_anual && r.body.p_competencia === '2027-01-01'));
    assert.equal((await call('consultar_okrs', { mes: '2026-11' })).objetivos[0].okr_resultados[0].atual, 10.9);
    assert.equal((await call('consultar_custo_receita', { receitaId })).custoPorCookie, 4);
    const ingredientes = [
      { insumo_id: insumoId, etapa: 'recheio', quantidade: 165 },
      { insumo_id: insumoId, etapa: 'finalizacao', quantidade: 55 },
    ];
    await call('atualizar_receita', { id: receitaId, nome: 'Massa', rendimento_cookies: 11, itens: ingredientes });
    assert.deepEqual(requests.find(r => r.url.includes('/rpc/salvar_receita_crm')).body.p_itens, ingredientes);
    await reject('cadastrar_receita', { nome: 'Massa', rendimento_cookies: 11, itens: [{ ...ingredientes[0], etapa: 'checkout' }] });
    assert.equal((await call('consultar_dashboard', { mes: '2026-11' })).cookiesProduzidos, 20);
    failTable = 'insumos'; await reject('consultar_financeiro', { mes: '2026-11' }); failTable = '';
    const imagem = await call('gerar_cartao_fidelidade', { clienteId });
    assert.equal(imagem.type, 'image'); assert.equal(imagem.mimeType, 'image/png');
    assert.equal(Buffer.from(imagem.data, 'base64').readUInt32BE(0), 0x89504e47);
    assert.equal((await call('preparar_fidelidade', { clienteId })).fidelidade.cortesias, 1);
    await call('cadastrar_nota_fiscal', { foto: { nome: 'nota.png', tipo: 'image/png', base64: png }, data_compra: '2026-10-10' });
    assert.ok(requests.some((r) => r.url.startsWith('/functions/v1/parse-nota-fiscal')));
    await call('validar_item_nota', { itemId: notaItemId, insumoId, quantidade: 1000, valor: 40 });
    const entrada = requests.find((r) => r.url.includes('/rpc/validar_item_nota_crm'));
    assert.deepEqual(entrada.body, { p_nota_id: notaId, p_item_id: notaItemId, p_insumo_id: insumoId, p_quantidade: 1000, p_valor: 40 });
    itemValidado = true;
    const entradasAntes = requests.filter((r) => r.url.includes('/rpc/validar_item_nota_crm')).length;
    await reject('validar_item_nota', { itemId: notaItemId, insumoId, quantidade: 1000, valor: 40 });
    await reject('reprocessar_nota_fiscal', { notaId }); await reject('excluir_item_nota', { itemId: notaItemId });
    assert.equal(requests.filter((r) => r.url.includes('/rpc/validar_item_nota_crm')).length, entradasAntes);
    failTable = 'produtos'; await reject('excluir_produto', { id: produtoId }); failTable = '';
    pedidoAcertado = true; await reject('excluir_pedido', { id: pedidoId });
    assert.ok(!requests.some((r) => r.method === 'DELETE' && r.url.startsWith('/rest/v1/pedidos')));
    await call('excluir_producao', { id: produtoId });
    assert.equal(requests.find((r) => r.url.includes('/rpc/estornar_producao')).body.p_producao_id, produtoId);
    await call('consultar', { entidade: 'pedidos', tipoVenda: 'encomenda', filtro: { campo: 'cliente_id', id: clienteId } });
    assert.ok(requests.some((r) => r.url.includes('tipo_venda=eq.encomenda') && r.url.includes(`cliente_id=eq.${clienteId}`)));
    await reject('consultar', { entidade: 'produtos', filtro: { campo: 'cliente_id', id: clienteId } });
  } catch (error) { error.message += `\nNext logs:\n${logs}`; throw error; }
  finally {
    await Promise.all(clients.map((c) => c.close()));
    app.kill('SIGTERM'); await once(app, 'exit');
    await new Promise((resolve) => mock.close(resolve));
  }
});
