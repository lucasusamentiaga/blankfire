// Cerebros Guardián y Sombra: vende si vacían la liquidez y sigue sin dinero lo que descarta para aprender de ello.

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
import { SHADOW_MAX, shadowStats, learnModel, perfStats } from '../Fogueo/lib/bot.js';
// Precios de Jupiter = los del mercado simulado (la Sombra y el precio fresco los usan).
const baseFetch = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  const u = String(url);
  if (u.includes('/price/v3')) { const out = {}; for (const c of coins) if (u.includes(c.addr)) out[c.addr] = { usdPrice: c.px }; return json(out); }
  return baseFetch(url, o);
};
for (const c of coins) { c.h1 = 25; }
let st = await page({ type: 'botStart', config: { budgetSol: 1, pace: 'balanced', usePace: true, filters: { minLiqUsd: 15000 } } });
ok(st.ok, 'arranca');
let s, maxShadow = 0; const every = [...coins];
for (let i = 0; i < 480; i++) {
  if (i % 60 === 0) { coins = newCoins(); every.push(...coins); for (const c of coins) c.h1 = 10 + rnd() * 30; }
  await tick();
  if (i % 10 === 0) { s = (await state()).session; maxShadow = Math.max(maxShadow, Object.keys(s.shadow || {}).length); }
}
s = (await state()).session;
const S = shadowStats(s.shadowClosed);
ok((s.shadowClosed || []).length >= 5, `la Sombra sigue lo que descarta y lo cierra con las mismas salidas (${(s.shadowClosed || []).length} cerradas)`);
ok(S.vetoed.n > 0, `también sigue las vetadas (${S.vetoed.n})`);
ok(maxShadow <= SHADOW_MAX, `nunca sigue más de ${SHADOW_MAX} a la vez (${maxShadow})`);
ok(s.shadowClosed.every((c) => c.shadow && Number.isFinite(c.pnlPct) && c.feat) && !s.closed.some((c) => c.shadow), 'lo de la Sombra va aparte y con sus datos para aprender');
const sum = s.config.budgetSol - Object.values(s.positions).reduce((a, p) => a + p.costSol, 0) + s.closed.reduce((a, c) => a + c.pnlSol, 0);
ok(Math.abs(s.balance - sum) < 1e-6, 'la Sombra no toca el saldo: las cuentas cuadran');
// Guardián: con una abierta, le quitan el 50 % de la liquidez sin que caiga el precio → vende ya.
for (let i = 0; i < 120 && !Object.keys((await state()).session.positions).length; i++) { for (const c of coins) c.h1 = 25; await tick(); }
s = (await state()).session;
const k = Object.keys(s.positions)[0];
if (k) {
  const p = s.positions[k], c = every.find((x) => x.addr === p.addr);
  if (!coins.includes(c)) coins.push(c);
  ok(p.entryLiq > 0, 'guarda la liquidez con la que entró');
  c.liq *= 0.5;
  clock += 15000; await globalThis.__bfTick();
  s = (await state()).session;
  ok(!s.positions[k] && s.closed.some((x) => x.addr === p.addr && x.exit === 'guard'), 'el Guardián vende al desplomarse la liquidez, sin esperar al stop');
} else ok(false, 'no llegó a comprar para probar el Guardián');
// Nueva sesión: lo de la Sombra pasa al historial para aprender, pero no a «Cómo le va de verdad».
await page({ type: 'botStop' });
st = await page({ type: 'botStart', config: { budgetSol: 1 } });
const pc = st.data.pastClosed;
ok(pc.some((c) => c.shadow) && pc.some((c) => !c.shadow), 'el historial guarda lo real y lo de la Sombra');
ok(learnModel(pc).n === pc.length, 'aprende de todo (real + Sombra)');
ok(perfStats(pc.filter((c) => !c.shadow && !c.train)).n === pc.filter((c) => !c.shadow).length, '«Cómo le va de verdad» solo cuenta lo real');
Date.now = realNow;
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
