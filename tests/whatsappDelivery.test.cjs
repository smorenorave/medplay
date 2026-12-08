const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const ts = require('typescript');
const { deliverUsername, exclusionReason } = require('../scripts/whatsapp-delivery.cjs');
const { headerMatchesUsername, restrictionReason, sendUsernameMessage, openUsernameChat } = require('../scripts/whatsapp-username.cjs');
const { buildWhatsAppChatUrls, parseWhatsAppContact } = require('../scripts/whatsapp-contact');

test('saved display name uses exact username from contact info and closes panel', async () => {
  const { verifyUsername } = require('../scripts/whatsapp-username.cjs');
  let closed = 0, opened = 0, identity = '@Some.User';
  const button = { first() { return this; }, isVisible: async () => true, click: async () => { opened++; } };
  const header = { innerText: async () => 'Nombre guardado', locator: () => button };
  const panel = { last() { return this; }, waitFor: async () => {}, innerText: async () => identity };
  const page = { locator: selector => selector.includes('header') ? header : panel,
    keyboard: { press: async () => { closed++; } } };
  assert.equal(await verifyUsername(page, 'some.user'), true);
  identity = '@some.user.other';
  assert.equal(await verifyUsername(page, 'some.user'), false);
  assert.equal(opened, 2); assert.equal(closed, 2);
});

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'medplay-wa-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const events = [];
  return { directory, scope: '2026-10-13', page: {}, recipient: { phone: 'Some.User', text: 'Hola, renovación' },
    openChat: async () => true, send: async () => ({ confirmed: true }), log: event => events.push(event), events };
}

test('business queries, formatting and unchanged helpers remain preserved', () => {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/enviar_vencidos.js'), 'utf8');
  const ast = ts.createSourceFile('script.js', source, ts.ScriptTarget.Latest, true);
  const expected = require('./vencidos-preserved-functions.json');
  for (const [name, hash] of Object.entries(expected)) {
    const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
    assert.ok(node, name);
    assert.equal(crypto.createHash('sha256').update(node.getText(ast).replace(/\r\n/g, '\n')).digest('hex'), hash, name);
  }
});

test('expiry queries support the schema without estado and combine both services', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../scripts/enviar_vencidos.js'), 'utf8');
  const ast = ts.createSourceFile('script.js', source, ts.ScriptTarget.Latest, true);
  const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'fetchExpiringRows');
  const fetchRows = require('node:vm').runInNewContext(`(${node.getText(ast)})`);
  const pantalla = { servicio: 'Pantalla', contacto: '573001234567' };
  const completa = { servicio: 'Cuenta completa', contacto: '573009876543' };
  const queries = [];
  const result = await fetchRows({ query: async sql => {
    assert.doesNotMatch(sql, /\bestado\b/i, 'estado was removed by the assignment status migration');
    const alias = queries.length === 0 ? 'p' : 'c';
    assert.match(sql, new RegExp(`WHERE ${alias}\\.fecha_vencimiento <= DATE_ADD\\(CURDATE\\(\\), INTERVAL 1 DAY\\)`));
    queries.push(sql);
    return [queries.length === 1 ? [pantalla] : [completa]];
  } });
  assert.equal(queries.length, 2);
  assert.match(queries[0], /FROM pantallas p/);
  assert.match(queries[1], /FROM cuentascompletas c/);
  assert.deepEqual(Array.from(result), [pantalla, completa]);
});

test('phone URLs unchanged and username URL preserves message encoding', () => {
  assert.equal(parseWhatsAppContact('+57 300 1234567').type, 'phone');
  assert.equal(parseWhatsAppContact('@Some.User').type, 'username');
  const text = encodeURIComponent('Hola\n$ 4.900 & renovación');
  assert.deepEqual(buildWhatsAppChatUrls('+57 300 1234567', text), [
    `https://web.whatsapp.com/send?phone=573001234567&text=${text}`,
    `https://web.whatsapp.com/send/?phone=573001234567&text=${text}`,
    `https://web.whatsapp.com/send?phone=573001234567&text=${text}&app_absent=0`,
  ]);
  assert.equal(buildWhatsAppChatUrls('@Some.User', text)[0], `https://wa.me/Some.User?text=${text}`);
});

test('successful send is logged before and after Enter; duplicate and case variation blocked', async t => {
  const f = fixture(t); let calls = 0;
  f.send = async () => { calls++; assert.equal(f.events.at(-1).status, 'EN_PROCESO'); return { confirmed: true }; };
  assert.equal((await deliverUsername(f)).status, 'ENVIADO');
  assert.equal((await deliverUsername({ ...f, recipient: { ...f.recipient, phone: 'some.user' } })).status, 'OMITIDO');
  assert.equal(calls, 1);
  assert.equal((await deliverUsername({ ...f, scope: '2026-10-14' })).status, 'ENVIADO');
});

test('parallel attempts claim recipient once', async t => {
  const f = fixture(t); let calls = 0;
  f.send = async () => { calls++; return { confirmed: true }; };
  const results = await Promise.all([deliverUsername(f), deliverUsername(f)]);
  assert.equal(calls, 1); assert.deepEqual(results.map(r => r.status).sort(), ['ENVIADO', 'OMITIDO']);
});

test('inaccessible user skipped and next recipient still sent', async t => {
  const f = fixture(t);
  assert.equal((await deliverUsername({ ...f, openChat: async () => false })).status, 'OMITIDO');
  assert.equal((await deliverUsername({ ...f, recipient: { phone: 'another', text: 'Hola' } })).status, 'ENVIADO');
});

test('uncertain send and errors never automatically retried', async t => {
  const f = fixture(t); let calls = 0;
  f.send = async () => { calls++; throw new Error('Connection lost after Enter'); };
  assert.equal((await deliverUsername(f)).motivo, 'envio_incierto_revisar_manualmente');
  assert.equal((await deliverUsername(f)).status, 'OMITIDO'); assert.equal(calls, 1);
});

test('proven pre-send failure preserves error and releases claim for a later attempt', async t => {
  const f = fixture(t);
  const result = await deliverUsername({ ...f, send: async () => { throw Object.assign(new Error('mensaje_no_coincide'), { sendAttempted: false }); } });
  assert.equal(result.motivo, 'error_antes_de_enviar');
  assert.equal(result.detalle, 'mensaje_no_coincide');
  assert.equal(result.reintentable, true);
  assert.equal((await deliverUsername(f)).status, 'ENVIADO');
});

test('restrictions and opt-out lists retain precise reasons', async t => {
  const f = fixture(t);
  for (const [message, reason] of [['Enter username key', 'requiere_clave_usuario'], ['You blocked this contact', 'contacto_restringido'], ['Usuario no existe', 'usuario_no_disponible'], ['Try again later', 'limite_plataforma']]) {
    assert.equal(restrictionReason(message), reason);
  }
  assert.equal(restrictionReason('Chat available'), null);
  fs.writeFileSync(path.join(f.directory, 'no-contactar.json'), JSON.stringify(['@Some.User', '+57 300 1234567']));
  assert.equal(exclusionReason('some.user', f.directory), 'solicitud_no_contactar');
  assert.equal(exclusionReason('573001234567', f.directory), 'solicitud_no_contactar');
  assert.equal(exclusionReason('another', f.directory), null);
  const result = await deliverUsername({ ...f, openChat: async () => { throw Object.assign(new Error(), { omitReason: 'requiere_clave_usuario' }); } });
  assert.equal(result.status, 'OMITIDO'); assert.equal(result.motivo, 'requiere_clave_usuario');
});

test('exact username identity, no partial matches', () => {
  assert.ok(headerMatchesUsername('@G3.German\nInfo', 'G3.German'));
  assert.ok(!headerMatchesUsername('@G3xGerman', 'G3.German'));
  assert.ok(!headerMatchesUsername('@G3.German2', 'G3.German'));
});

test('official username redirect keeps recipient and message; identity verified before filling', async () => {
  let current, filled, visited = [];
  const editor = { last() { return this; }, async isVisible() { return true; }, async fill(text) { filled = text; } };
  const page = {
    async goto(url) { visited.push(url); current = url.startsWith('https://wa.me/') ? 'https://api.whatsapp.com/send/?username=Some.User&type=username' : url; },
    url() { return current; },
    getByRole() { return { async allTextContents() { return []; } }; },
    locator(selector) {
      if (selector.includes('footer')) return editor;
      if (selector.includes('header')) return { async innerText() { return '@Some.User'; } };
      if (selector.includes('message-out')) return { async allTextContents() { return []; } };
      throw Error(`Unexpected locator ${selector}`);
    },
  };
  assert.equal(await openUsernameChat(page, 'Some.User', 'Hola & renovación'), true);
  const target = new URL(visited[1]);
  assert.equal(target.hostname, 'web.whatsapp.com');
  assert.equal(target.searchParams.get('username'), 'Some.User');
  assert.equal(target.searchParams.get('text'), 'Hola & renovación');
  assert.equal(filled, 'Hola & renovación');
  page.getByRole = () => ({ async allTextContents() { return ['Username not found']; } });
  await assert.rejects(openUsernameChat(page, 'Some.User', 'Hola'), error => error.omitReason === 'usuario_no_disponible');
});

test('mixed batch dispatches username through shared module and phone through original flow', async () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '../scripts/enviar_vencidos.js'), 'utf8');
  const ast = ts.createSourceFile('script.js', source, ts.ScriptTarget.Latest, true);
  const fn = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'sendAll').getText(ast);
  const calls = [], events = [];
  const context = {
    console: { log() {}, warn() {}, error() {} },
    openFreshSession: async () => ({ page: { isClosed: () => false } }),
    parseWhatsAppContact, deliverUsername: async ({ recipient }) => { calls.push(`username:${recipient.phone}`); return { status: 'OMITIDO', motivo: 'contacto_restringido' }; },
    sendUsernameMessage, LOCAL_MODE: false, LOG_DIR: '.', path, todayStr: () => '2026-10-13',
    appendSendLog: event => events.push(event), RESTART_EVERY: 15, GAP_BETWEEN_CONTACTS: 18000,
    sleep: async () => {}, MAX_ATTEMPTS_PER_CONTACT: 3, MAX_CONSECUTIVE_BROKEN_SESSIONS: 5,
    ensureChatReady: async (_, phone) => { calls.push(`phone:${phone}`); return true; },
    sendMessage: async () => ({ confirmed: true }),
  };
  vm.createContext(context);
  const run = vm.runInContext(`(${fn})`, context);
  const result = await run([{ phone: 'some.user', text: 'Hola' }, { phone: '573001234567', text: 'Hola' }], new Set());
  assert.deepEqual(calls, ['username:some.user', 'phone:573001234567']);
  assert.equal(result.enviados, 1); assert.equal(result.omitidos, 1); assert.equal(result.pendientes, 0);
});
