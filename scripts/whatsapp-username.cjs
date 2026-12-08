'use strict';
const { buildWhatsAppChatUrls } = require('./whatsapp-contact');

function headerMatchesUsername(header, username) {
  const escaped = username.replace(/^@/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\s)@?${escaped}(?=$|\\s)`, 'i').test(header);
}

function restrictionReason(text) {
  if (/too many|rate limit|try again later|demasiad[oa]s|int[eé]ntalo m[aá]s tarde|temporalmente restringid/i.test(text)) return 'limite_plataforma';
  if (/username key|clave de usuario/i.test(text)) return 'requiere_clave_usuario';
  if (/blocked|bloquead|privacy|privacidad|can.t (?:send|message)|no puedes enviar|no permite/i.test(text)) return 'contacto_restringido';
  if (/no (?:existe|se encontr|es v[aá]lid)|not (?:found|valid)|invalid|doesn.t exist/i.test(text)) return 'usuario_no_disponible';
  return null;
}

function omitted(reason) { return Object.assign(new Error(reason), { omitReason: reason }); }

async function verifyUsername(page, username) {
  const header = page.locator('#main header');
  if (headerMatchesUsername(await header.innerText({ timeout: 3000 }).catch(() => ''), username)) return true;
  // A saved contact may show only a display name. Check its contact-info panel,
  // never the chat transcript or just the requested URL, for the exact username.
  const info = header.locator('[data-testid="conversation-info-header-chat-title"], [role="button"]').first();
  if (!await info.isVisible().catch(() => false)) return false;
  await info.click({ timeout: 3000 });
  try {
    const panel = page.locator('[data-testid="drawer-right"]').last();
    await panel.waitFor({ state: 'visible', timeout: 5000 });
    return headerMatchesUsername(await panel.innerText(), username);
  } catch { return false; }
  finally { await page.keyboard.press('Escape'); }
}

async function sendUsernameMessage(page, expectedText) {
  return require('./whatsapp-send.cjs').sendChatMessage(page, expectedText);
}

async function openUsernameChat(page, username, message) {
  const url = buildWhatsAppChatUrls(username, encodeURIComponent(message))[0];
  console.log(`Abriendo enlace de usuario: https://wa.me/${encodeURIComponent(username)}`);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  const deadline = Date.now() + 120000;
  const followed = new Set();
  while (Date.now() < deadline) {
    const current = new URL(page.url());
    if (current.hostname === 'web.whatsapp.com') {
      const dialogs = [...await page.getByRole('dialog').allTextContents(), ...await page.getByRole('alert').allTextContents()].join(' ');
      const reason = restrictionReason(dialogs);
      if (reason) throw omitted(reason);
      const editor = page.locator('#main footer [contenteditable="true"][role="textbox"]').last();
      if (await editor.isVisible().catch(() => false)) {
        if (!await verifyUsername(page, username)) {
          console.warn(`No se pudo verificar @${username} en la cabecera del chat; no se enviará.`);
          return false;
        }
        const normalize = text => text.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
        const previous = await page.locator('#main .message-out').allTextContents();
        if (previous.some(text => normalize(text).includes(normalize(message)))) {
          throw omitted('recordatorio_ya_visible_en_chat_no_reenviar');
        }
        await editor.fill(message);
        return true;
      }
    } else if (['wa.me', 'api.whatsapp.com', 'www.whatsapp.com'].includes(current.hostname)) {
      if (current.hostname === 'api.whatsapp.com' && current.searchParams.get('type') === 'username' &&
          current.searchParams.get('username')?.toLowerCase() === username.toLowerCase()) {
        const web = new URL('https://web.whatsapp.com/send');
        web.searchParams.set('username', current.searchParams.get('username'));
        web.searchParams.set('type', 'username');
        web.searchParams.set('text', message);
        if (!followed.has(web.href)) {
          followed.add(web.href);
          console.log('Abriendo WhatsApp Web conservando el destinatario por usuario.');
          await page.goto(web.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
          continue;
        }
      }
      // Follow only a WhatsApp Web link actually provided by the official landing page.
      const links = await page.locator('a[href]').evaluateAll(elements => elements.map(el => el.href));
      const next = links.find(href => {
        try { const target = new URL(href); return target.protocol === 'https:' && target.hostname === 'web.whatsapp.com' && target.searchParams.get('username')?.toLowerCase() === username.toLowerCase() && !followed.has(href); }
        catch { return false; }
      });
      if (next) { followed.add(next); await page.goto(next, { waitUntil: 'domcontentloaded', timeout: 30000 }); continue; }
    } else {
      return false;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  console.warn(`El enlace de @${username} no abrió un chat verificable.`);
  return false;
}

module.exports = { headerMatchesUsername, verifyUsername, openUsernameChat, sendUsernameMessage, restrictionReason };
