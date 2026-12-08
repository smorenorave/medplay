const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sendChatMessage } = require('../scripts/whatsapp-send.cjs');

function fixture({ button = true, clear = true, bubble = true, unreadable = false } = {}) {
  let draft = 'Hola', actions = 0;
  let rows = [{ id: 'old', text: 'Hola' }];
  const act = async () => { actions++; if (clear) draft = ''; if (bubble) rows.push({ id: 'new', text: 'Hola' }); };
  const editor = { last() { return this; }, waitFor: async () => {},
    innerText: async () => { if (actions && unreadable) throw Error('detached'); return draft; }, press: act };
  const control = { last() { return this; }, isVisible: async () => button, click: act };
  const page = { locator: selector => selector.includes('message-out') ? { evaluateAll: async () => rows.slice() }
    : selector.includes('contenteditable') ? editor : control };
  return { page, actions: () => actions, setDraft: value => { draft = value; } };
}
const send = page => sendChatMessage(page, 'Hola', { timeoutMs: 20, pollMs: 1 });
test('click sends exactly once and requires a new matching bubble, including single/final recipient', async () => {
  const f = fixture(); assert.equal((await send(f.page)).confirmed, true); assert.equal(f.actions(), 1);
});
test('uses editor Enter only when no send button is visible', async () => {
  const f = fixture({ button: false }); assert.equal((await send(f.page)).confirmed, true); assert.equal(f.actions(), 1);
});
test('different draft fails before any send action', async () => {
  const f = fixture(); f.setDraft('Otro');
  await assert.rejects(send(f.page), e => e.message === 'mensaje_no_coincide' && e.sendAttempted === false);
  assert.equal(f.actions(), 0);
});
for (const [name, options] of [['old bubble only', { bubble: false }], ['draft remains', { clear: false }], ['editor detached', { unreadable: true }]]) {
  test(`does not confirm or resend when ${name}`, async () => {
    const f = fixture(options); assert.equal((await send(f.page)).confirmed, false); assert.equal(f.actions(), 1);
  });
}
