// Uso: node tools/optimize-exits.mjs  (desde la raíz del repo; tarda ~20 min por el límite de GeckoTerminal)
// Busca los mejores ajustes de salida con velas reales de 1 min (GeckoTerminal) y las salidas reales del bot.
// Validación: las monedas se parten en dos mitades; solo vale una combinación que gane en las dos.
import { runCoin } from '../Fogueo/lib/backtest.js';
import { cleanConfig, applyPace } from '../Fogueo/lib/bot.js';
import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GT = 'https://api.geckoterminal.com/api/v2';
const H = { accept: 'application/json;version=20230302' };
async function get(u) { for (let k = 0; k < 14; k++) { try { const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(15000) }); if (r.status === 429) { console.log('429, espero'); await sleep(45000); continue; } if (!r.ok) { console.log('http', r.status); return null; } return await r.json(); } catch (e) { console.log('fallo', e.message); await sleep(3000); } } return null; }
const pools = new Map();
for (const path of ['trending_pools?duration=1h&page=1', 'trending_pools?duration=1h&page=2', 'trending_pools?duration=6h&page=1', 'trending_pools?duration=6h&page=2', 'trending_pools?duration=24h&page=1', 'pools?page=1&sort=h24_volume_usd_desc', 'pools?page=2&sort=h24_volume_usd_desc']) {
  const j = await get(`${GT}/networks/solana/${path}`); await sleep(4000);
  for (const p of j?.data || []) {
    const a = p.attributes || {}, liq = Number(a.reserve_in_usd), base = p.relationships?.base_token?.data?.id || '';
    if (base.endsWith('So11111111111111111111111111111111111111112') || base.includes('EPjFWdd5') || base.includes('Es9vMFrz')) continue;   // SOL/USDC/USDT
    if (liq >= 15000 && liq <= 3e6 && !pools.has(a.address)) pools.set(a.address, { addr: a.address, symbol: (a.name || '').split(' / ')[0], liq });
  }
}
const list = [...pools.values()].slice(0, 70);
console.log('pools', pools.size);
const CF = new URL('./grid-coins.json', import.meta.url);
const coins = fs.existsSync(CF) ? JSON.parse(fs.readFileSync(CF, 'utf8')) : [];   // se reanuda donde se quedó
const done = new Set(coins.map((c) => c.addr));
for (const p of list) {
  if (done.has(p.addr)) continue;
  const j = await get(`${GT}/networks/solana/pools/${p.addr}/ohlcv/minute?aggregate=1&limit=1000&currency=usd`); await sleep(4000);
  const rows = j?.data?.attributes?.ohlcv_list;
  console.log('moneda', coins.length, p.symbol, rows?.length ?? 0);
  if (Array.isArray(rows) && rows.length >= 200) { coins.push({ addr: p.addr, symbol: p.symbol, ohlcv: rows, costPct: p.liq < 60000 ? 3.5 : p.liq < 250000 ? 2.5 : 1.8 }); fs.writeFileSync(CF, JSON.stringify(coins)); }
}
const half = [coins.filter((_, i) => i % 2 === 0), coins.filter((_, i) => i % 2 === 1)];
const base = cleanConfig(applyPace(cleanConfig({}), 'balanced'));
function evalCfg(cfg, set) {
  const t = []; for (const c of set) for (const x of runCoin(c.ohlcv, cfg, { costPct: c.costPct })) if (x.exit !== 'open') t.push(x);
  const n = t.length, avg = n ? t.reduce((a, x) => a + x.netPct, 0) / n : 0;
  return { n, avg, win: n ? t.filter((x) => x.netPct > 0).length / n : 0, exits: t.reduce((a, x) => ((a[x.exit] = (a[x.exit] || 0) + 1), a), {}) };
}
const res = [];
for (const stopPct of [6, 7, 8]) for (const tpPct of [12, 18, 25, 40]) for (const trailArmPct of [6, 10, 15]) for (const trailPct of [5, 8, 10]) for (const maxHoldMin of [8, 15, 20, 45]) {
  if (trailArmPct >= tpPct) continue;
  const cfg = cleanConfig({ ...base, stopPct, tpPct, trailArmPct, trailPct, maxHoldMin });
  const a = evalCfg(cfg, half[0]), b = evalCfg(cfg, half[1]), all = evalCfg(cfg, coins);
  res.push({ stopPct, tpPct, trailArmPct, trailPct, maxHoldMin, a: +a.avg.toFixed(3), b: +b.avg.toFixed(3), na: a.n, nb: b.n, all: +all.avg.toFixed(3), n: all.n, win: +all.win.toFixed(3), exits: all.exits, robust: Math.min(a.avg, b.avg) });
}
res.sort((x, y) => y.robust - x.robust);
const cur = res.find((r) => r.stopPct === base.stopPct && r.tpPct === base.tpPct && r.trailArmPct === base.trailArmPct && r.trailPct === base.trailPct && r.maxHoldMin === base.maxHoldMin);
const out = { coins: coins.length, candles: coins.reduce((a, c) => a + c.ohlcv.length, 0), current: cur, top: res.filter((r) => r.na >= 15 && r.nb >= 15).slice(0, 12), at: new Date().toISOString() };
fs.writeFileSync(new URL('./grid-result.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('HECHO', out.coins, 'monedas');
