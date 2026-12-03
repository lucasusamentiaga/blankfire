// Reiniciar la cuenta con un saldo concreto: lo escrito no se pierde al pedir confirmación.
import { chromium } from 'playwright';
import fs from 'node:fs';
const EXT = new URL('../Fogueo', import.meta.url).pathname;
const dir = new URL('./p60-' + Date.now(), import.meta.url).pathname;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); };
const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', viewport: { width: 420, height: 800 }, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
await ctx.route(/dexscreener|geckoterminal|rugcheck|jup\.ag|coingecko|binance/, (r) => r.fulfill({ json: [] }));
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = sw.url().split('/')[2];
const pg = await ctx.newPage();
const st = () => pg.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'state' }, r)));
await pg.goto(`chrome-extension://${id}/popup/popup.html`); await pg.waitForTimeout(400);
await pg.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'saveUi', ui: { popupToured: true } }, r)));
await pg.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'saveSettings', settings: { lang: 'es' } }, r)));
await pg.waitForTimeout(600); await pg.goto(`chrome-extension://${id}/popup/popup.html`); await pg.waitForTimeout(800);
await pg.click('[data-tab="settings"]'); await pg.waitForTimeout(300);
for (const [typed, want] of [['2,5', 2.5], ['37', 37], ['0.75', 0.75]]) {
  await pg.fill('#s-start', typed);
  await pg.click('[data-act="reset"]'); await pg.waitForTimeout(200);
  ok((await pg.inputValue('#s-start')) === typed, `«${typed}»: lo escrito sigue ahí al pedir confirmación`);
  ok(/reiniciar con/i.test(await pg.locator('[data-act="resetYes"]').innerText()), 'el botón de confirmar dice con cuánto');
  await pg.click('[data-act="resetYes"]'); await pg.waitForTimeout(500);
  const r = await st();
  const acc = r.data?.account || r.account;
  ok(Math.abs(acc.startBalance - want) < 1e-9 && Math.abs(acc.balance - want) < 1e-9, `la cuenta nueva empieza con ${want} SOL (tiene ${acc.startBalance})`);
  await pg.click('[data-tab="settings"]'); await pg.waitForTimeout(200);
}
// Un saldo no válido no reinicia nada.
await pg.fill('#s-start', 'abc');
await pg.click('[data-act="reset"]'); await pg.waitForTimeout(200);
ok((await pg.locator('[data-act="resetYes"]').count()) === 0 && (await pg.getAttribute('#s-start', 'aria-invalid')) === 'true', 'un saldo no válido no deja reiniciar y lo marca');
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
