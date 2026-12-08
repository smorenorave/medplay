/* eslint-disable @typescript-eslint/no-require-imports -- Standalone browser regression with mocked APIs. */
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:3147';
const dist = '.logs/expiry-visibility-next';

async function main() {
  const originalConfig = fs.readFileSync('tsconfig.json', 'utf8');
  const originalNextEnv = fs.readFileSync('next-env.d.ts', 'utf8');
  const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '-p', '3147', '-H', '127.0.0.1'], { windowsHide: true, stdio: ['ignore', fs.openSync('.logs/expiry-visibility-server.log','w'), fs.openSync('.logs/expiry-visibility-server-error.log','w')], env: { ...process.env, MEDPLAY_NEXT_DIST_DIR: dist, AUTH_SECRET: 'inventory-ui-test-only', DATABASE_URL: 'mysql://test:test@127.0.0.1:1/test' } });
  let browser;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 200; attempt++) {
      try { ready = (await fetch(base)).ok; } catch (error) { if (attempt === 199) console.error(error); }
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    assert.ok(ready, 'Test server did not start');
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, timezoneId: process.env.CALENDAR_TZ || 'America/Los_Angeles', locale: 'en-US' });
    await context.addInitScript(() => localStorage.setItem('timer_open', '0'));

    await context.addInitScript(() => localStorage.clear());
    const platform = { id: 1, nombre: 'Test', cantidad_pantallas: 6 };
    const baseRow = { cuenta_id: 71, plataforma_id: 1, correo: 'same@example.com', contrasena: 'key', contacto: '3001234567', nombre: 'Prueba', fecha_compra: '2026-09-12', fecha_vencimiento: '2026-10-13', estado: 'ACTIVA', meses_pagados: 1, total_pagado: 6900 };
    let rows = [], tipo = 'completa', calls = [], revision = 0;
    await context.route('**/api/**', async route => {
      const req = route.request(), pathname = new URL(req.url()).pathname;
      let data = { ok: true }, status = 200, headers = {};
      if (req.method() === 'PATCH') {
        calls.push(req.postDataJSON());
        for (const row of rows) if (row.correo === baseRow.correo && row.plataforma_id === 1) { row.passwordManagedAt = '2026-10-13T15:00:00Z'; row.contrasena = req.postDataJSON().contrasena; }
        headers['X-Password-Records-Managed'] = JSON.stringify({ revision: String(++revision), managed: 3, correos: [] }); data = {};
      }
      else if (pathname === '/api/password-managed-records') data = { items: rows.filter(r => r.passwordManagedAt).map(r => ({...r, tipo: tipo === 'completa' ? 'cuenta' : 'pantalla', plataforma: 'Test'})) };
      else if (pathname === '/api/record-deletions') {
        const body = req.postDataJSON();
        if (req.method() === 'POST') data = { cuentaId: tipo === 'completa' ? body.target.id : '71', count: 3, last: false };
        else { assert.equal(body.decision.action, 'assignment'); rows = rows.filter(r => String(r.id) !== body.target.id); data = { revision: String(++revision), correos: [], archived: false }; }
      }
      else if (pathname === '/api/account-deletions') throw Error('Unexpected global deletion');
      else if (pathname === '/api/session/me') data = { authenticated: true, expiresAt: Date.now() + 3600000 };
      else if (pathname === '/api/plataformas') data = [platform];
      else if (pathname === '/api/dashboard') data = { salesToday: 0, activeScreens: 0, expiringSoon: 0, pendingAttention: 0, businessDate: '2026-10-13', topServices: [], lowStock: [], stockRotation: [] };
      else if (pathname === '/api/account-data-revision') data = { revision: String(revision), correos: [] };
      else if (pathname.endsWith('/stamp')) data = { stamp: revision };
      else if (pathname === '/api/cuentasvencidas') data = { items: rows.map(r => ({ ...r, tipo: tipo === 'completa' ? 'cuenta' : 'pantalla' })) };
      else if (pathname === '/api/cuentascompletas') data = { items: tipo === 'completa' ? rows : [], nextCursor: null };
      else if (pathname === '/api/pantallas') data = { items: tipo === 'pantalla' ? rows : [], nextCursor: null };
      else if (pathname === '/api/cuentascompartidas' || pathname === '/api/inventario' || pathname === '/api/usuarios') data = [];
      await route.fulfill({ status, headers, json: data });
    });
    const page = await context.newPage(); page.setDefaultTimeout(20000);
    await page.clock.install({ time: new Date('2026-10-14T02:30:00Z') });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    let dialogs = 0; page.on('dialog', async dialog => { dialogs++; await dialog.dismiss(); });
    for (const type of ['completa', 'pantalla']) {
      tipo = type;
      rows = [
        { ...baseRow, id: 1, correo: 'yesterday@example.com', fecha_vencimiento: '2026-10-12' },
        { ...baseRow, id: 2, correo: 'today@example.com' },
        { ...baseRow, id: 3, correo: 'tomorrow@example.com', fecha_vencimiento: '2026-10-14' },
        { ...baseRow, id: 4, correo: 'old@example.com', fecha_vencimiento: '2026-09-13' },
        { ...baseRow, id: 5, correo: 'time@example.com', fecha_vencimiento: '2026-10-13T23:59:59Z' },
        { ...baseRow, id: 6, correo: 'paid@example.com', estado: 'PAGADA' },
        { ...baseRow, id: 7, correo: 'cancel@example.com', estado: 'ANULADA' },
        { ...baseRow, id: 8, correo: 'managed@example.com', passwordManagedAt: '2026-10-12T15:00:00Z' },
      ];
      await page.goto(base);
      await page.getByRole('navigation').getByRole('button', { name: 'Vencimientos', exact: true }).click();
      await page.locator('tbody tr').filter({ hasText: 'managed@example.com' }).waitFor();
      assert.equal(await page.locator('tbody tr').count(), 7);
      const text = await page.locator('tbody').innerText();
      for (const name of ['yesterday', 'today', 'old', 'time', 'managed', 'paid', 'cancel']) assert.ok(text.includes(name + '@example.com'));
      for (const name of ['tomorrow']) assert.ok(!text.includes(name + '@example.com'));
      await page.clock.setSystemTime(new Date('2026-10-14T05:00:00Z'));
      await page.clock.runFor(1500);
      await page.locator('tbody tr').filter({ hasText: 'tomorrow@example.com' }).waitFor();
      assert.equal(await page.locator('tbody tr').count(), 8);
      await page.clock.setSystemTime(new Date('2026-10-14T02:30:00Z'));
      console.log('PASS expiry visibility and midnight', type);
    }
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    if (process.platform === 'win32' && server.exitCode === null) {
      spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else server.kill();
    fs.writeFileSync('next-env.d.ts', originalNextEnv);
    // Next adds its isolated generated types to tsconfig during development.
    const current = JSON.parse(fs.readFileSync('tsconfig.json', 'utf8'));
    const original = JSON.parse(originalConfig);
    const currentIncludes = current.include.filter(item => item !== `${dist}/types/**/*.ts`);
    if (JSON.stringify([...currentIncludes].sort()) === JSON.stringify([...original.include].sort())) current.include = original.include;
    if (JSON.stringify(current) === JSON.stringify(JSON.parse(originalConfig))) fs.writeFileSync('tsconfig.json', originalConfig);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
