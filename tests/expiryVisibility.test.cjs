const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({ transpileOnly: true, compilerOptions: { module: 'CommonJS', moduleResolution: 'node' } });
const { isExpiredAssignment, expiryQueryWhere } = require('../lib/expiredAccountSafety.ts');
const { fetchAllExpiryPages } = require('../lib/fetchAllExpiryPages.ts');

test('calendar boundaries, stale states, password management and terminal states', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-11T02:30:00Z') });
  for (const fecha of ['2026-11-09', '2026-11-10', '2026-10-11', '2026-11-10T23:59:59Z', new Date('2026-11-10T18:00:00Z')]) {
    const row = { fecha_vencimiento: fecha, estado: 'ACTIVA', passwordManagedAt: '2026-11-01' };
    assert.equal(isExpiredAssignment(row), true);
    for (const estado of ['PAGADA', 'ANULADA', 'CANCELADA', 'pagado', ' anulado ']) {
      assert.equal(isExpiredAssignment({ ...row, estado }), true);
    }
  }
  assert.equal(isExpiredAssignment({ fecha_vencimiento: '2026-11-11', estado: 'VENCIDA' }), false);
  for (const fecha of [null, '', 'invalid', '2026-02-31']) assert.equal(isExpiredAssignment({ fecha_vencimiento: fecha }), false);
  assert.equal(expiryQueryWhere('2026-11-10').fecha_vencimiento.lte.toISOString(), '2026-11-10T00:00:00.000Z');
});

test('Bogota day changes at 05:00 UTC, irrespective of host timezone', t => {
  const row = { fecha_vencimiento: '2026-11-11' };
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-11T04:59:59Z') });
  assert.equal(isExpiredAssignment(row), false);
  t.mock.timers.tick(1000);
  assert.equal(isExpiredAssignment(row), true);
});

test('loads beyond 50 pages, deduplicates IDs and reports broken cursors', async t => {
  let requests = 0;
  t.mock.method(global, 'fetch', async () => {
    const id = ++requests;
    return Response.json({ items: [{ id }, ...(id > 1 ? [{ id: id - 1 }] : [])], nextCursor: id < 55 ? id : null });
  });
  const rows = await fetchAllExpiryPages('/api/pantallas?limit=1');
  assert.equal(requests, 55);
  assert.equal(rows.length, 55);
  assert.equal(rows.at(-1).id, 55);
  global.fetch = async () => Response.json({ items: [{ id: 1 }], nextCursor: 1 });
  await assert.rejects(fetchAllExpiryPages('/api/pantallas?limit=1'), /paginación/);
  global.fetch = async () => new Response('', { status: 500 });
  await assert.rejects(fetchAllExpiryPages('/api/pantallas?limit=1'), /500/);
});
