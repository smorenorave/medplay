const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });

test('failed refresh retries the same deletion after its revision was consumed; unmount cancels retries', async t => {
  const effects = [];
  let subscriber, timer, cleanup, calls = 0;
  const change = { revision: '7', correos: [], deletedRecords: [{ tipo: 'completa', id: '9007199254740993' }] };
  global.window = new EventTarget();
  t.after(() => { delete global.window; });
  t.mock.method(global, 'setTimeout', callback => { timer = callback; return 1; });
  t.mock.method(global, 'clearTimeout', () => { timer = undefined; });
  const original = Module._load;
  t.mock.method(Module, '_load', function(name, ...rest) {
    if (name === 'react') return { useEffect: fn => effects.push(fn), useRef: value => ({ current: value }) };
    if (name === '@/lib/accountDataChanges') return { subscribeAccountDeletion: fn => { subscriber = fn; return () => { subscriber = undefined; }; } };
    return original.call(this, name, ...rest);
  });
  const { useAccountDataRefresh } = require('../src/hooks/useAccountDataRefresh.ts');
  useAccountDataRefresh(async received => { assert.deepEqual(received, change); return ++calls >= 2; });
  cleanup = effects[0]();
  subscriber(change);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls, 1); assert.equal(typeof timer, 'function');
  const retry = timer; timer = undefined; retry();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(calls, 2); assert.equal(timer, undefined);
  cleanup(); assert.equal(subscriber, undefined);
});
