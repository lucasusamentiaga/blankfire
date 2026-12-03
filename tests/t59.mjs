// Aprender en segundo plano: sin sesión, el observador sigue monedas sin dinero, nunca compra y lo pasa al historial.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); };
const ROOT = new URL('../Fogueo/', import.meta.url);
// Reloj y azar controlados: misma semilla, mismo resultado.
let seed = Number(process.env.BF_SEED || 42); const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
let clock = Date.UTC(2026, 10, 20, 9, 0); const realNow = Date.now;
Date.now = () => clock;
const SOL = 'So11111111111111111111111111111111111111112';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const mint = (i) => { let s = ''; for (let k = 0; k < 40; k++) s += B58[(i * 7 + k * 13) % 58]; return s + 'pump'; };
let gen = 0;
const newCoins = () => (gen++, Array.from({ length: 14 }, (_, i) => ({ addr: mint(i + 1 + gen * 20), sym: 'C' + i, px: 0.0001 * (1 + rnd() * 9), liq: 30000 + rnd() * 150000, born: clock - (1 + rnd() * 40) * 3600e3, h1: 0, risk: rnd() < 0.25 })));
let coins = newCoins();
let rcDown = false, dsDown = false;
function step() {
  for (const c of coins) {
    const r = rnd();
    let m = (rnd() - 0.48) * 0.04;                 // ruido con leve deriva
    if (r < 0.004) m = -0.85;                       // rug
    else if (r < 0.012) m = 0.25 + rnd() * 0.4;     // pump
    c.px = Math.max(1e-9, c.px * (1 + m));
    c.h1 = Math.max(-95, Math.min(900, c.h1 * 0.97 + m * 100));
    if (m === -0.85) c.liq *= 0.1;
  }
}
const pairOf = (c) => ({ chainId: 'solana', dexId: 'pumpswap', pairAddress: 'P' + c.addr.slice(1), pairCreatedAt: c.born, baseToken: { address: c.addr, name: 'Coin ' + c.sym, symbol: c.sym }, quoteToken: { symbol: 'SOL' },
  priceUsd: String(c.px), liquidity: { usd: c.liq }, marketCap: c.px * 1e9, fdv: c.px * 1e9, volume: { m5: 5000 + rnd() * 30000, h1: 20000 + rnd() * 200000 },
  txns: { m5: { buys: 20 + Math.floor(rnd() * 80), sells: 10 + Math.floor(rnd() * 60) }, h1: { buys: 200 + Math.floor(rnd() * 400), sells: 100 + Math.floor(rnd() * 300) } },
  priceChange: { m5: (rnd() - 0.4) * 10, h1: c.h1 }, info: { websites: [{ url: 'https://x' }], socials: [{ type: 'twitter', url: 'https://x' }] } });
const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('dexscreener')) {
    if (dsDown) throw new Error('red caída');
    if (u.includes('/token-boosts/')) return json(coins.slice(0, 10).map((c) => ({ chainId: 'solana', tokenAddress: c.addr })));
    if (u.includes('/token-profiles/')) return json(coins.slice(6).map((c) => ({ chainId: 'solana', tokenAddress: c.addr })));
    if (u.includes(SOL)) return json([{ chainId: 'solana', baseToken: { address: SOL }, quoteToken: { symbol: 'USDC' }, priceUsd: '180', liquidity: { usd: 9e6 }, priceChange: { h1: (rnd() - 0.5) * 3 } }]);
    if (u.includes('/search')) return json({ pairs: [] });
    const list = coins.filter((c) => u.includes(c.addr)).map(pairOf);
    return json(list);
  }
  if (u.includes('rugcheck')) {
    if (rcDown) return json({}, 503);
    const c = coins.find((x) => u.includes(x.addr));
    return json({ risks: c?.risk ? [{ name: 'Freeze Authority still enabled', level: 'danger', value: '' }] : [], score_normalised: c?.risk ? 80 : 5, lpLockedPct: 100 });
  }
  if (u.includes('geckoterminal')) {
    if (u.includes('trending_pools')) return json({ data: coins.slice(3, 9).map((c) => ({ relationships: { base_token: { data: { id: 'solana_' + c.addr } } } })) });
    if (u.includes('new_pools')) return json({ data: coins.slice(11).map((c) => ({ relationships: { base_token: { data: { id: 'solana_' + c.addr } } } })) });
    if (u.includes('/pools?')) { const c = coins.find((x) => u.includes(x.addr)); return json({ data: c ? [{ attributes: { address: 'P' + c.addr.slice(1) } }] : [] }); }
    if (u.includes('/ohlcv/')) { const c = coins.find((x) => u.includes(x.addr.slice(1))); const base = c ? c.px : 1; const rows = Array.from({ length: 60 }, (_, i) => { const p = base * (1 + (rnd() - 0.5) * 0.1); return [Math.floor(clock / 1000) - (60 - i) * 60, p, p * 1.02, p * 0.98, p * (1 + (rnd() - 0.5) * 0.02), 100 + rnd() * 900]; }); return json({ data: { attributes: { ohlcv_list: rows.reverse() } } }); }
    return json({}, 404);
  }
  if (u.includes('jup.ag')) return json({ inAmount: '1', outAmount: '1000000', priceImpactPct: '0.004', routePlan: [{ swapInfo: { label: 'Pump.fun Amm' } }] });
  return json({}, 404);
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bfsoak-'));
const { makeChrome } = await import(pathToFileURL(path.resolve('../desktop/shim.mjs')).href);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', ROOT), 'utf8'));
const eng = makeChrome({ dataDir: dir, baseUrl: 'blankfire://app/', manifest, notify: () => {}, broadcast: () => {} });
globalThis.chrome = eng.chrome; globalThis.BLANKFIRE_DESKTOP = true; globalThis.BLANKFIRE_TEST = true;
await import(new URL('background.js', ROOT).href);
const page = (msg) => eng.dispatch(msg, { id: 'blankfire-desktop', url: 'blankfire://app/bot/bot.html' });
await page({ type: 'saveSettings', settings: { lang: 'es' } });
const state = async () => (await page({ type: 'botState' })).data;
const tick = async (n = 1, ms = 15000) => { for (let i = 0; i < n; i++) { clock += ms; step(); await globalThis.__bfTick(); } };
const bal = (s) => s.config.budgetSol - Object.values(s.positions).reduce((a, p) => a + p.costSol, 0) + s.closed.reduce((a, c) => a + c.pnlSol, 0);
import { learnModel } from "../Fogueo/lib/bot.js";
// Precios de Jupiter = los del mercado simulado (la Sombra y el precio fresco los usan).
const baseFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  const u = String(url);
  if (u.includes('/price/v3')) { const out = {}; for (const c of coins) if (u.includes(c.addr)) out[c.addr] = { usdPrice: c.px }; return json(out); }
  return baseFetch(url, o);
};
// Migración de ajustes: el mínimo de liquidez viejo por defecto (15.000 $) pasa al nuevo; uno elegido a mano se respeta.
for (const [had, want] of [[15000, 60000], [30000, 30000]]) {
  await chrome.storage.local.set({ blankfireBot: { config: { filters: { minLiqUsd: had } }, session: null, past: [] } });
  await page({ type: 'botConfig', config: {} });
  const got = (await chrome.storage.local.get('blankfireBot')).blankfireBot;
  ok(got.config.filters.minLiqUsd === want && got.cfgV === 2, `liquidez mínima guardada ${had} → ${got.config.filters.minLiqUsd}`);
}
await chrome.storage.local.set({ blankfireBot: { config: {}, session: null, past: [] } });
const obs = async (n, ms = 30000) => { for (let i = 0; i < n; i++) { clock += ms; step(); await globalThis.__bfObserve(); } };
let full = await state();
ok(!full.session && !full.observer, 'sin sesión y antes de la primera vuelta, no hay observador');
for (const c of coins) c.h1 = 20;
let every = [...coins];
for (let i = 0; i < 8; i++) { await obs(30); coins = newCoins(); every.push(...coins); for (const c of coins) c.h1 = 10 + rnd() * 30; }   // 2 h
full = await state();
ok(full.observer?.observe && full.observer.closed.length === 0 && Object.keys(full.observer.positions).length === 0, 'el observador nunca compra');
ok((full.pastClosed || []).length > 0 && full.pastClosed.every((c) => c.shadow && c.observed), `lo que sigue pasa al historial para aprender (${(full.pastClosed || []).length})`);
ok(full.observedN === full.pastClosed.length, 'cuenta cuánto ha aprendido sin operar');
ok(learnModel(full.pastClosed).n === full.pastClosed.length, 'el aprendizaje lo usa');
// Al arrancar una sesión, el observador se apaga y lo suyo queda guardado.
const before = full.pastClosed.length;
let st = await page({ type: 'botStart', config: { budgetSol: 1 } });
ok(!st.data.observer && st.data.pastClosed.length >= before, 'al arrancar una sesión se aparta y no pierde nada');
await obs(3);
ok(!(await state()).observer, 'con una sesión en marcha no observa');
await page({ type: 'botStop' });
// Apagado por el usuario: no observa.
await page({ type: 'botConfig', config: { autoLearn: false } });
await obs(5);
ok(!(await state()).observer, 'si lo apagas, no observa');
await page({ type: 'botConfig', config: { autoLearn: true } });
await obs(2);
ok(!!(await state()).observer, 'si lo vuelves a encender, vuelve a observar');
Date.now = realNow;
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
