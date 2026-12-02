// Entrenar: opera mucho y rápido, aprende, no cuenta para el dinero real y no toca tu configuración normal.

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
import { copilotGate, learnModel, perfStats } from '../Fogueo/lib/bot.js';
for (const c of coins) { c.risk = false; c.h1 = 20; }
await page({ type: 'botConfig', config: { pace: 'balanced', usePace: true } });
let st = await page({ type: 'botStart', config: { budgetSol: 2 }, train: true });
let s = st.data.session;
ok(st.ok && s.config.training && s.config.maxOpen === 5 && s.config.sizePct === 8 && s.config.minScore === 0.05 && s.config.maxLossStreak === 0, 'arranca en entrenamiento con sus valores');
ok(st.data.config.maxOpen === 2 && !st.data.config.training, 'tu configuración normal no cambia');
// Dos horas de mercado que se mueve (cada vuelta, 12 s).
let maxOpen = 0;
for (let i = 0; i < 600; i++) {
  if (i % 40 === 0) { coins = newCoins(); for (const c of coins) { c.risk = rnd() < 0.15; c.h1 = 10 + rnd() * 40; } }
  for (const c of coins) c.px *= 1 + (rnd() - 0.48) * 0.06;
  await tick(1, 12000);
  if (i % 20 === 0) { s = (await state()).session; maxOpen = Math.max(maxOpen, Object.keys(s.positions).length); }
}
s = (await state()).session;
const perH = s.closed.length / 2;
ok(s.closed.length >= 20, `opera mucho: ${s.closed.length} operaciones en 2 h (${perH}/h)`);
ok(maxOpen > 2, `llega a tener más de 2 a la vez (${maxOpen})`);
ok(s.closed.every((c) => c.train === true), 'cada operación queda marcada como de entrenamiento');
ok(s.status === 'running' || s.status === 'halted', 'sigue en marcha (o parada por el freno del 60 %)');
const sum = s.config.budgetSol - Object.values(s.positions).reduce((a, p) => a + p.costSol, 0) + s.closed.reduce((a, c) => a + c.pnlSol, 0);
ok(Math.abs(s.balance - sum) < 1e-6, 'las cuentas cuadran');
let full = await state();
ok(copilotGate(full).trades === 0 && !copilotGate(full).ok, 'no cuenta para desbloquear el dinero real');
ok(!(full.signals || []).length, 'no manda ninguna señal al copiloto');
ok(Number.isFinite(s.learnN) && s.learnN >= 12, `aprende de lo que opera (${s.learnN} operaciones)`);
// Un cambio de ajustes durante el entrenamiento no lo saca del modo entrenamiento.
await page({ type: 'botConfig', config: { learn: false } });
s = (await state()).session;
ok(s.config.training && s.config.maxOpen === 5 && s.config.learn === false, 'cambiar un ajuste mientras entrena mantiene el entrenamiento');
await page({ type: 'botConfig', config: { learn: true } });
// Terminar y arrancar una sesión normal: lo aprendido se conserva, el entrenamiento sigue sin contar.
await page({ type: 'botStop' });
st = await page({ type: 'botStart', config: { budgetSol: 1 } });
full = st.data;
ok(!full.session.config.training && full.session.config.maxOpen === 2, 'la siguiente sesión normal vuelve a tus valores');
ok(full.past[0].training === true && full.pastClosed.length >= 20 && full.pastClosed.every((c) => c.train), 'el historial guarda que fue entrenamiento');
ok(learnModel(full.pastClosed).n >= 12, 'lo aprendido entrenando sirve en la sesión normal');
ok(perfStats(full.pastClosed.filter((c) => !c.train)).n === 0, '«Cómo le va de verdad» no mezcla el entrenamiento');
ok(copilotGate(full).trades === 0, 'el desbloqueo sigue a cero tras entrenar');
Date.now = realNow;
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
