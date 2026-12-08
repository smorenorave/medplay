'use strict';

const EDITOR = '#main footer [contenteditable="true"][role="textbox"]';
const normalize = text => String(text).replace(/[\u200b\u200e\u200f\ufeff]/g, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();

// Snapshot message IDs as well as text: an old matching reminder is not evidence
// that this attempt succeeded. An unreadable composer is never confirmation.
async function outgoing(page) {
  return page.locator('#main .message-out').evaluateAll(nodes => nodes.map(node => ({
    id: node.closest('[data-id]')?.getAttribute('data-id') || node.getAttribute('data-id'),
    text: (node.querySelector('[data-testid="msg-text"], .selectable-text') || node).textContent,
  })));
}

async function sendChatMessage(page, expectedText, { timeoutMs = 15000, pollMs = 250 } = {}) {
  let attempted = false;
  try {
    const editor = page.locator(EDITOR).last();
    await editor.waitFor({ state: 'visible', timeout: 20000 });
    if (!normalize(expectedText) || normalize(await editor.innerText()) !== normalize(expectedText)) {
      throw new Error('mensaje_no_coincide');
    }
    const before = await outgoing(page);
    const matches = rows => rows.filter(row => normalize(row.text) === normalize(expectedText));
    const oldIds = new Set(before.map(row => row.id).filter(Boolean));
    const previousCount = matches(before).length;
    const button = page.locator('#main footer button[aria-label="Enviar"], #main footer button[aria-label="Send"], #main footer [role="button"][aria-label="Enviar"], #main footer [role="button"][aria-label="Send"], #main footer button:has([data-icon="send"]), #main footer [role="button"]:has([data-icon="send"])').last();
    const useButton = await button.isVisible();
    attempted = true;
    // Choose one action. Never press again after an ambiguous click/Enter.
    if (useButton) await button.click({ timeout: 5000 });
    else await editor.press('Enter', { timeout: 5000 });
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = await editor.innerText({ timeout: 1000 }).catch(() => null);
      const after = await outgoing(page).catch(() => null);
      if (remaining !== null && !normalize(remaining) && after !== null) {
        const found = matches(after);
        if (found.some(row => row.id && !oldIds.has(row.id)) || found.length > previousCount) {
          return { sent: true, confirmed: true };
        }
      }
      await new Promise(resolve => setTimeout(resolve, pollMs));
    }
    return { sent: true, confirmed: false };
  } catch (error) {
    error.sendAttempted = attempted;
    throw error;
  }
}

module.exports = { sendChatMessage, normalize };
