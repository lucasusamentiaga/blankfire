// Acciones a mano con el bot en marcha: pausa, reanudar, cambiar de ritmo con abiertas, vender a mano, terminar y empezar otra.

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
// Mercado que sube suave: así compra.
for (const c of coins) { c.risk = false; c.h1 = 20; }
let st = await page({ type: 'botStart', config: { budgetSol: 1, pace: 'balanced', usePace: true } });
ok(st.ok, 'arranca');
let s;
for (let i = 0; i < 40; i++) { await tick(); s = (await state()).session; if (Object.keys(s.positions).length) break; }
ok(Object.keys(s.positions).length > 0, 'llega a comprar con el mercado a favor');
// 1) Pausa: no compra nada nuevo, pero sigue vigilando (un desplome activa el stop).
await page({ type: 'botPause' });
const before = Object.keys((await state()).session.positions).length;
const k0 = Object.keys((await state()).session.positions)[0];
const held = (await state()).session.positions[k0];
const coin = coins.find((c) => c.addr === held.addr);
for (let i = 0; i < 10; i++) { await tick(); }
s = (await state()).session;
ok(s.status === 'paused' && Object.keys(s.positions).length <= before && !s.log.slice(-30).some((l) => l.kind === 'buy' && l.at > clock - 150000), 'en pausa no compra nada nuevo');
coin.px *= 0.5;   // desplome
await tick(2);
s = (await state()).session;
ok(!s.positions[k0] && s.closed.some((c) => c.addr === held.addr && c.exit === 'stop'), 'en pausa el stop sigue funcionando');
ok(Math.abs(s.balance - bal(s)) < 1e-6, 'las cuentas cuadran tras el stop en pausa');
// 2) Reanudar y cambiar de ritmo con posiciones abiertas.
await page({ type: 'botResume' });
for (const c of coins) c.h1 = 25;
for (let i = 0; i < 60 && !Object.keys((await state()).session.positions).length; i++) await tick();
const openBefore = Object.keys((await state()).session.positions);
const r = await page({ type: 'botConfig', config: { pace: 'fast', usePace: true } });
s = (await state()).session;
ok(r.ok && s.config.stopPct === 6 && s.config.budgetSol === 1 && openBefore.every((k) => s.positions[k]), 'cambiar a Rápido con abiertas: aplica sus límites, mantiene saldo y posiciones');
await tick(5, 5000);
s = (await state()).session;
ok(Math.abs(s.balance - bal(s)) < 1e-6 && s.status === 'running', 'sigue cuadrando y en marcha tras el cambio');
// 3) Vender a mano.
for (let i = 0; i < 60 && !Object.keys((await state()).session.positions).length; i++) await tick(1, 5000);
const k1 = Object.keys((await state()).session.positions)[0];
if (k1) {
  await page({ type: 'botSell', key: k1 });
  s = (await state()).session;
  ok(!s.positions[k1] && s.closed.at(-1).exit === 'manual' && Math.abs(s.balance - bal(s)) < 1e-6, 'vender a mano cierra la posición y cuadra');
  await page({ type: 'botSell', key: k1 });
  ok(((await state()).session.closed.filter((c) => c.closedAt === s.closed.at(-1).closedAt && c.addr === s.closed.at(-1).addr).length) === 1, 'pulsar «Vender ya» dos veces no vende dos veces');
} else ok(false, 'no hubo posición para vender a mano');
// 4) Terminar con abiertas: las cierra todas; empezar otra guarda la anterior.
for (let i = 0; i < 60 && !Object.keys((await state()).session.positions).length; i++) await tick(1, 5000);
await page({ type: 'botStop' });
s = (await state()).session;
ok(s.status === 'stopped' && !Object.keys(s.positions).length && Math.abs(s.balance - bal(s)) < 1e-6, 'terminar cierra todas las abiertas y cuadra');
const endBal = s.balance, nClosed = s.closed.length;
const again = await page({ type: 'botStart', config: { budgetSol: 0.3, pace: 'calm', usePace: true } });
const store = (await state());
ok(again.ok && store.session.config.budgetSol === 0.3 && store.session.balance === 0.3 && store.past[0].balance === endBal && store.past[0].trades === nClosed, 'una sesión nueva empieza limpia y guarda la anterior en el historial');
const dup = await page({ type: 'botStart', config: { budgetSol: 1 } });
ok(!dup.ok, 'no deja arrancar dos sesiones a la vez');
// 5) Pausar/reanudar/terminar sin sesión: no revienta.
await page({ type: 'botStop' });
const x = await Promise.all([page({ type: 'botPause' }), page({ type: 'botResume' }), page({ type: 'botSell', key: 'solana:nada' }), page({ type: 'botStop' })]);
ok(x.every((y) => y.ok !== false), 'botones sin sesión en marcha no dan error');
Date.now = realNow;
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} fallos` : 'TODO OK');
process.exit(fails ? 1 : 0);
