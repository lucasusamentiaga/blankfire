// Blankfire · vídeos de TikTok hechos en tu PC, gratis.
// 1) Graba la app (con datos de ejemplo, sin tocar tu cuenta) en vertical 1080x1920.
// 2) Pone encima el gancho, los textos y el cierre con la tipografía de Blankfire.
// 3) Pone la voz en off (tu voz clonada en Voicebox, gratis y en tu PC: UNA sola toma para todo el vídeo).
// 4) Monta el MP4 con ffmpeg y guarda la miniatura (.jpg) al lado. La música, si quieres, se elige en TikTok.
//
// Uso:  node make.mjs --today            (los dos de hoy: ES y EN)
//       node make.mjs --idea=rug --lang=es
//       node make.mjs --all               (todas las ideas, para revisar)
//       añade --mudo para hacerlo sin voz (si Voicebox no está)
// Que las peticiones del motor de la extensión (service worker) también pasen por los datos de ejemplo.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const { chromium } = await import('playwright');
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const EXT = path.join(ROOT, 'Fogueo');
const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').split('=').slice(1).join('=') || d;
const has = (k) => process.argv.includes(`--${k}`);
// Los vídeos se guardan en el disco D: (o donde diga BLANKFIRE_TIKTOK_DIR); si no hay D:, junto al proyecto.
const OUT = path.resolve(arg('out', process.env.BLANKFIRE_TIKTOK_DIR || (fs.existsSync('D:\\') ? 'D:\\Blankfire TikTok' : path.join(HERE, 'cola'))));
const W = 432, H = 768, DPR = 2.5;            // 1080x1920 de verdad, con la letra grande (como en el móvil)
const FPS = 30;
let FFMPEG = process.env.FFMPEG || 'ffmpeg';
try { const m = await import('ffmpeg-static'); if (m.default && fs.existsSync(m.default)) FFMPEG = m.default; } catch { /* se usa el del sistema */ }
const IDEAS = JSON.parse(fs.readFileSync(path.join(HERE, 'ideas.json'), 'utf8')).ideas;
// Todo lo que pasa queda también en registro.txt, en la misma carpeta que los vídeos.
const log = (...a) => { const l = `[${new Date().toISOString().replace('T', ' ').slice(0, 19)}] ${a.join(' ')}`; console.log(l); try { fs.mkdirSync(OUT, { recursive: true }); fs.appendFileSync(path.join(OUT, 'registro.txt'), l + '\n'); } catch { /* */ } };

// ---------- Voz en off (Voicebox en tu PC: gratis, sin internet) ----------
// Siempre la misma voz: el perfil clonado del primer vídeo, con la misma semilla. Una sola generación por vídeo
// (nada de pegar trozos), para que la voz no cambie de tono a mitad.
const VB_DIR = process.env.VOICEBOX_DIR || 'D:\\Blankfire TikTok\\voz\\voicebox';
const VB_URLS = [process.env.VOICEBOX_URL, 'http://127.0.0.1:8000', 'http://127.0.0.1:17493'].filter(Boolean);
const VB_PROFILE = process.env.VOICEBOX_PROFILE || 'Voz C (clonada)';
const VB_SEED = Number(process.env.VOICEBOX_SEED || 5);
let vbUrl = null;
async function vbAlive() {
  for (const u of VB_URLS) { try { const r = await fetch(`${u}/profiles`, { signal: AbortSignal.timeout(4000) }); if (r.ok) return u; } catch { /* siguiente */ } }
  return null;
}
async function voicebox() {
  if (vbUrl) return vbUrl;
  vbUrl = await vbAlive();
  if (vbUrl) return vbUrl;
  const py = path.join(VB_DIR, 'backend', 'venv', 'Scripts', 'python.exe');
  if (!fs.existsSync(py)) throw new Error(`no encuentro Voicebox en ${VB_DIR}`);
  log('arrancando Voicebox (la voz) …');
  const p = spawn(py, ['-m', 'backend.main', '--data-dir', path.join(VB_DIR, 'data')], { cwd: VB_DIR, detached: true, stdio: 'ignore', windowsHide: true });
  p.unref();
  for (let i = 0; i < 60 && !vbUrl; i++) { await new Promise((r) => setTimeout(r, 3000)); vbUrl = await vbAlive(); }
  if (!vbUrl) throw new Error('Voicebox no arrancó en 3 minutos');
  return vbUrl;
}
// Duración de un WAV leyendo su cabecera (sin ffprobe).
export function wavSeconds(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null;
  let off = 12, rate = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') rate = buf.readUInt32LE(off + 16);           // bytes por segundo
    if (id === 'data') return rate ? Math.min(size, buf.length - off - 8) / rate : null;
    off += 8 + size + (size % 2);
  }
  return null;
}
async function makeVoice(text, lang, file) {
  const api = await voicebox();
  const j = async (pth, opt = {}) => { const r = await fetch(api + pth, { ...opt, headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(opt.timeout || 30000) }); if (!r.ok) throw new Error(`Voicebox ${pth}: ${r.status}`); return r; };
  const profs = await (await j('/profiles')).json();
  const prof = profs.find((p) => p.name === VB_PROFILE);
  if (!prof) throw new Error(`no existe el perfil de voz «${VB_PROFILE}» en Voicebox`);
  const g = await (await j('/generate', { method: 'POST', timeout: 900000, body: JSON.stringify({ profile_id: prof.id, text, language: lang, engine: 'qwen', model_size: '1.7B', seed: VB_SEED, normalize: true, max_chunk_chars: 2000, crossfade_ms: 0 }) })).text();
  const gid = JSON.parse(g.trim().startsWith('data:') ? g.trim().split('\n').filter((l) => l.startsWith('data:')).at(-1).slice(5) : g).id;
  // El estado puede llegar como flujo que no se cierra hasta acabar (y la primera vez carga el modelo): se espera sin rendirse.
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 15 * 60e3) throw new Error('la voz tardó más de 15 min');
    let st;
    try { st = await (await j(`/generate/${gid}/status`, { timeout: 900000 })).text(); } catch { await new Promise((r) => setTimeout(r, 5000)); continue; }
    const s = JSON.parse(st.trim().startsWith('data:') ? st.trim().split('\n').filter((l) => l.startsWith('data:')).at(-1).slice(5) : st);
    if (s.status === 'completed') break;
    if (['failed', 'error'].includes(s.status)) throw new Error(`la voz falló: ${s.error || s.status}`);
    await new Promise((r) => setTimeout(r, 3000));
  }
  const buf = Buffer.from(await (await j(`/audio/${gid}`, { timeout: 60000 })).arrayBuffer());
  const secs = wavSeconds(buf);
  if (!secs || secs < 3) throw new Error('la voz salió vacía');
  fs.writeFileSync(file, buf);
  return secs;
}

// ---------- Subtítulos a la vez que la voz ----------
// Whisper da cuándo empieza cada palabra; el texto se toma del guion (sin faltas de oído) y se reparte por posición.
function voiceWords(wav, lang, dir) {
  const py = path.join(VB_DIR, 'backend', 'venv', 'Scripts', 'python.exe');
  const out = path.join(dir, 'words.json');
  if (process.env.BLANKFIRE_WORDS_JSON) return JSON.parse(fs.readFileSync(process.env.BLANKFIRE_WORDS_JSON, 'utf8'));   // pruebas
  execFileSync(fs.existsSync(py) ? py : 'python', [path.join(HERE, 'words.py'), wav, out, lang], { stdio: 'inherit', windowsHide: true, timeout: 10 * 60e3 });
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}
export function alignScript(script, heard) {
  const toks = String(script).split(/\s+/).filter(Boolean);
  if (!heard.length || !toks.length) return [];
  if (heard.length === toks.length) return toks.map((w, i) => ({ w, s: heard[i].s, e: heard[i].e }));
  // Cada palabra del guion toma el tiempo de la palabra oída que ocupa la misma posición en el texto.
  const pos = (arr) => { const tot = arr.reduce((a, x) => a + x.length + 1, 0); let c = 0; return arr.map((x) => { const p = (c + x.length / 2) / tot; c += x.length + 1; return p; }); };
  const pt = pos(toks), ph = pos(heard.map((h) => h.w));
  let j = 0, prev = 0;
  return toks.map((w, i) => {
    while (j + 1 < ph.length && Math.abs(ph[j + 1] - pt[i]) <= Math.abs(ph[j] - pt[i])) j++;
    const s0 = Math.max(prev, heard[j].s); prev = s0;
    return { w, s: s0, e: heard[j].e };
  });
}
const assEsc = (t) => String(t).replace(/\\/g, '\\\\').replace(/[{}]/g, '');
const assTime = (t) => { const c = Math.max(0, Math.round(t * 100)); const h = Math.floor(c / 360000), m = Math.floor(c / 6000) % 60, sec = Math.floor(c / 100) % 60; return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
// Frases cortas (máx. 3 palabras o 18 letras, cortando en los signos) y la palabra que suena, en amarillo.
export function buildAss(toks, { offset = 0.25, endAt = Infinity } = {}) {
  const chunks = []; let cur = [];
  for (const t of toks) {
    cur.push(t);
    const chars = cur.reduce((a, x) => a + x.w.length + 1, 0);
    if (cur.length >= 3 || chars >= 18 || /[.,:;!?¡¿]$/.test(t.w)) { chunks.push(cur); cur = []; }
  }
  if (cur.length) chunks.push(cur);
  let ev = '';
  // Todo en el reloj del vídeo (la voz entra con «offset»). Una frase sigue en pantalla hasta que empieza la
  // siguiente (sin parpadeos), salvo en una pausa larga, donde se quita medio segundo después de la última palabra.
  chunks.forEach((ch, ci) => {
    const nextStart = chunks[ci + 1] ? chunks[ci + 1][0].s + offset : Infinity;
    const chunkEnd = Math.min(nextStart, ch.at(-1).e + offset + 0.5, endAt);
    ch.forEach((t, k) => {
      const a = t.s + offset, b = k + 1 < ch.length ? ch[k + 1].s + offset : chunkEnd;
      if (b - a < 0.04) return;
      const txt = ch.map((x, i) => (i === k ? `{\\c&H3DB8F5&\\fscx106\\fscy106}${assEsc(x.w)}{\\c&HFFFFFF&\\fscx100\\fscy100}` : assEsc(x.w))).join(' ');
      ev += `Dialogue: 0,${assTime(a)},${assTime(Math.min(b, endAt))},Voz,,0,0,0,,${txt}\n`;
    });
  });
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Voz,Outfit Thin ExtraBold,96,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,0,0,1,7,3,2,80,80,600,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${ev}`;
}

// ---------- Datos de ejemplo (nunca tu cuenta ni dinero real) ----------
const SOL = 'So11111111111111111111111111111111111111112';
const NOW = Date.now();
const T = {
  GOOD: { sym: 'FROG', name: 'Moon Frog', px: 0.0005, liq: 80000, mc: 500000, h1: 40, m5: 4, b5: 80, s5: 30, v5: 30000, v1: 200000 },
  RUG: { sym: 'RUGME', name: 'Frog Cash', px: 0.0002, liq: 50000, mc: 300000, h1: 25, m5: 2, b5: 90, s5: 20, v5: 30000, v1: 200000 },
  BABY: { sym: 'BFROG', name: 'Baby Frog', px: 0.00009, liq: 30000, mc: 90000, h1: -8, m5: 1, b5: 30, s5: 25, v5: 8000, v1: 60000 },
  KING: { sym: 'KFROG', name: 'King Frog', px: 0.0002, liq: 40000, mc: 200000, h1: 12, m5: 3, b5: 50, s5: 20, v5: 12000, v1: 90000 },
  LATE: { sym: 'LATE', name: 'Late Train', px: 0.001, liq: 90000, mc: 900000, h1: 650, m5: 10, b5: 60, s5: 40, v5: 9000, v1: 90000 },
  TINY: { sym: 'TINY', name: 'Tiny Thing', px: 0.00001, liq: 2000, mc: 9000, h1: 10, m5: 1, b5: 10, s5: 10, v5: 100, v1: 1000 },
};
// Direcciones de ejemplo válidas en base58 (sin 0, O, I ni l), para que la app las acepte.
const SAFE = { GOOD: 'FRoGm', RUG: 'RuGme', BABY: 'BFRoG', KING: 'KFRoG', LATE: 'LATEt', TINY: 'TiNYt' };
const ADDR = Object.fromEntries(Object.keys(T).map((k) => [k, (SAFE[k] + 'x'.repeat(40)).slice(0, 40) + 'pump']));
const pairOf = (k) => { const t = T[k]; return {
  chainId: 'solana', dexId: 'pumpswap', pairAddress: 'P' + ADDR[k], pairCreatedAt: NOW - 3 * 3600e3,
  baseToken: { address: ADDR[k], name: t.name, symbol: t.sym }, quoteToken: { symbol: 'SOL' },
  priceUsd: String(t.px), liquidity: { usd: t.liq }, marketCap: t.mc, fdv: t.mc,
  volume: { m5: t.v5, h1: t.v1 }, txns: { m5: { buys: t.b5, sells: t.s5 }, h1: { buys: t.b5 * 5, sells: t.s5 * 5 } },
  priceChange: { m5: t.m5, h1: t.h1 }, info: { websites: [{ url: 'https://x' }], socials: [{ type: 'twitter', url: 'https://x' }] },
}; };
const candles = (rug) => Array.from({ length: 60 }, (_, i) => { const t = Math.floor(NOW / 1000) - (60 - i) * 60; const o = 1 + i * 0.006 + Math.sin(i / 3) * 0.01; const c = rug && i === 50 ? o * 0.35 : o * 1.006; return [t, o, Math.max(o, c) * 1.01, Math.min(o, c) * 0.99, c, 600 + ((i * 137) % 700) + (i > 54 ? 1500 : 0)]; });

async function mockNetwork(ctx) {
  await ctx.route('https://api.dexscreener.com/**', (route) => {
    const u = route.request().url();
    if (u.includes('/token-boosts/')) return route.fulfill({ json: ['GOOD', 'KING'].map((k) => ({ chainId: 'solana', tokenAddress: ADDR[k], amount: 100 })) });
    if (u.includes('/token-profiles/')) return route.fulfill({ json: ['RUG', 'BABY', 'LATE', 'TINY'].map((k) => ({ chainId: 'solana', tokenAddress: ADDR[k] })) });
    if (u.includes('/search')) return route.fulfill({ json: { pairs: [] } });
    if (u.includes(SOL)) return route.fulfill({ json: [{ chainId: 'solana', baseToken: { address: SOL, symbol: 'SOL' }, quoteToken: { symbol: 'USDC' }, priceUsd: '140', liquidity: { usd: 9e6 }, priceChange: { h1: 0.4 } }] });
    return route.fulfill({ json: Object.keys(T).filter((k) => u.includes(ADDR[k])).map(pairOf) });
  });
  await ctx.route('https://api.rugcheck.xyz/**', (r) => {
    const u = r.request().url();
    const bad = u.includes(ADDR.BABY);
    return r.fulfill({ json: bad ? { risks: [{ name: 'Freeze Authority still enabled', level: 'danger', value: '' }], score_normalised: 78, lpLockedPct: 0 } : { risks: [], score_normalised: 1, lpLockedPct: 100 } });
  });
  await ctx.route('https://api.geckoterminal.com/**', (route) => {
    const u = route.request().url();
    const k = Object.keys(T).find((x) => u.includes(ADDR[x]));
    if (u.includes('/pools?')) return route.fulfill({ json: { data: [{ attributes: { address: 'POOL' + (k || '') } }] } });
    if (u.includes('/trades')) return route.fulfill({ json: { data: Array.from({ length: 12 }, (_, i) => ({ attributes: { kind: i % 3 ? 'buy' : 'sell', volume_in_usd: String(300 + ((i * 977) % 4000)), tx_from_address: ['Wha1e', 'Dump', 'BoTz', 'Ape'][i % 4] + 'x'.repeat(39), block_timestamp: new Date(NOW - i * 70e3).toISOString() } })) } });
    return route.fulfill({ json: { data: { attributes: { ohlcv_list: candles(u.includes('POOLRUG')) } } } });
  });
  await ctx.route('https://lite-api.jup.ag/**', (r) => {
    const u = r.request().url();
    if (u.includes('/swap/v1/quote')) return r.fulfill({ json: { priceImpactPct: '0.004', routePlan: [{ swapInfo: { label: 'Pump.fun Amm' } }] } });
    return r.fulfill({ json: u.includes('/price/v3') ? {} : [] });
  });
  await ctx.route('https://trade.padre.gg/**', (r) => r.fulfill({ status: 204, body: '' }));
}

// ---------- Escenas: lo que se ve de la app ----------
const smooth = (page, y, ms = 1400) => page.evaluate(([y, ms]) => new Promise((res) => {
  const from = scrollY, t0 = performance.now(), ease = (t) => 1 - (1 - t) ** 4;
  const step = (now) => { const k = Math.min(1, (now - t0) / ms); scrollTo(0, from + (y - from) * ease(k)); k < 1 ? requestAnimationFrame(step) : res(); };
  requestAnimationFrame(step);
}), [y, ms]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SCENES = {
  // El bot decidiendo: registro, compra abierta con sus agentes y el repaso de sí / no.
  async bot(page, send) {
    await send({ type: 'botStart', config: { budgetSol: 2, pace: 'balanced', usePace: true } });
    await page.waitForSelector('.ev.k-buy', { timeout: 30000 });   // (waitForFunction no vale aquí: la CSP de la extensión prohíbe eval)
    await page.reload(); await page.waitForSelector('.ev.k-buy');
    // Si no son los datos de ejemplo (p. ej. el navegador se saltó la simulación), no se graba: el vídeo diría «demo» y no lo sería.
    const bought = await page.innerText('.ev.k-buy .sym');
    if (!Object.values(T).some((x) => x.sym === bought.trim())) throw new Error('la grabación no está usando los datos de ejemplo');
    await page.evaluate(() => scrollTo(0, 0));
    return async () => {
      const top = (sel) => page.evaluate((sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect().top + scrollY - 90 : null; }, sel);
      await wait(2600);
      await smooth(page, await top('.ev.k-buy'), 1200); await wait(500);
      await page.click('.ev.k-buy .ev-row'); await wait(1400);
      // Recorre los agentes en el orden en que hablan los textos: seguridad, dinero, indicadores, debate.
      for (const sel of ['.ev.k-buy .agent:nth-child(1)', '.ev.k-buy .agent:nth-child(2)', '.ev.k-buy .agent:nth-child(4)', '.ev.k-buy .agent:nth-child(5)', '.ev.k-buy .ag-checks']) {
        const y = await top(sel); if (y != null) { await smooth(page, y, 1300); await wait(1900); }
      }
      await wait(1500);
    };
  },
  // Lo que cuestan las comisiones según lo que metes, y los ritmos.
  async costs(page, send) {
    return async () => {
      await wait(2200);
      const inp = page.locator('input[name="budgetSol"][form="startForm"]');
      for (const v of ['0.05', '0.3', '2']) { await inp.fill(''); await inp.type(v, { delay: 120 }); await wait(1500); }
      await smooth(page, await page.evaluate(() => document.querySelector('.paces').getBoundingClientRect().top + scrollY - 140), 1400); await wait(600);
      for (const k of ['fast', 'calm', 'balanced']) { await page.locator(`.pace input[value="${k}"]`).check(); await wait(1500); }
      await smooth(page, await page.evaluate(() => document.querySelector('[data-ref="cost"]').getBoundingClientRect().top + scrollY - 260), 1600); await wait(3200);
    };
  },
  // El radar: temas que se repiten y su detalle.
  async radar(page, send) {
    await page.goto(page.url().replace(/bot\/bot\.html.*/, 'radar/radar.html'));
    await page.waitForSelector('.th-row', { timeout: 20000 });
    if (!/frog/i.test(await page.innerText('.th-w'))) throw new Error('la grabación no está usando los datos de ejemplo');
    return async () => {
      await wait(2400);
      await page.locator('.th-row').first().click(); await wait(2200);
      await smooth(page, 200, 1600); await wait(1800);
      const w = page.locator('.coins [data-act="whales"]').first();
      if (await w.count()) { await w.click(); await page.waitForSelector('.flows', { timeout: 8000 }).catch(() => {}); await wait(800); await smooth(page, await page.evaluate(() => (document.querySelector('.flows, .tape, .whales') || document.body).getBoundingClientRect().top + scrollY - 120), 2200); }
      await wait(3600);
    };
  },
};

// ---------- Grabación (fotogramas JPEG con su instante, como hace Chrome al compartir pantalla) ----------
async function record(sceneName, lang, dir, minSec = 0) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-tiktok-'));
  const ctx = await chromium.launchPersistentContext(prof, { headless: true, channel: 'chromium', viewport: { width: W, height: H }, deviceScaleFactor: DPR, locale: lang === 'en' ? 'en-US' : 'es-ES',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, `--lang=${lang === 'en' ? 'en-US' : 'es-ES'}`] });
  try {
    await mockNetwork(ctx);
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    const id = sw.url().split('/')[2];
    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${id}/bot/bot.html`); await page.waitForTimeout(600);
    const send = (m) => page.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
    await send({ type: 'saveUi', ui: { popupToured: true, onboarded: true, panelToured: true } });
    await send({ type: 'saveSettings', settings: { lang } });
    await page.reload(); await page.waitForTimeout(900);
    // Sin barra de desplazamiento en el vídeo.
    await page.addStyleTag({ content: 'html{scrollbar-width:none}::-webkit-scrollbar{display:none}' });
    const play = await SCENES[sceneName](page, send);
    await page.addStyleTag({ content: 'html{scrollbar-width:none}::-webkit-scrollbar{display:none}' });
    const frames = [];
    const cdp = await ctx.newCDPSession(page);
    let t0 = 0, n = 0, on = false;
    cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      if (!on) return;
      const f = path.join(dir, `f${String(n++).padStart(5, '0')}.jpg`);
      fs.writeFileSync(f, Buffer.from(data, 'base64'));
      frames.push({ f, t: (Date.now() - t0) / 1000 });
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1 });
    t0 = Date.now(); on = true;
    await play();
    // Si la voz dura más que la escena, se sigue grabando la app en marcha con un desplazamiento suave.
    let dir2 = 1;
    while ((Date.now() - t0) / 1000 < minSec) {
      const moved = await page.evaluate((d) => { const y = scrollY; scrollBy(0, d * 3); return scrollY !== y; }, dir2).catch(() => false);
      if (!moved) dir2 = -dir2;
      await page.waitForTimeout(40);
    }
    on = false;
    const total = (Date.now() - t0) / 1000;
    await cdp.send('Page.stopScreencast').catch(() => {});
    return { frames, total };
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(prof, { recursive: true, force: true });
  }
}

// ---------- Textos encima (PNG transparentes con la tipografía de Blankfire) ----------
const FONT = (f) => pathToFileURL(path.join(EXT, 'fonts', f)).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
@font-face { font-family: D; font-weight: 800; src: url(${FONT('outfit-800.woff2')}) format('woff2'); }
@font-face { font-family: B; font-weight: 600; src: url(${FONT('barlow-latin-600-normal.woff2')}) format('woff2'); }
html, body { margin: 0; background: transparent; width: 1080px; height: 1920px; overflow: hidden; }
.hook { position: absolute; left: 70px; right: 70px; top: 300px; padding: 44px 48px; border-radius: 28px; background: oklch(0.83 0.15 78); color: oklch(0.21 0.045 70);
  font: 800 76px/1.08 D; letter-spacing: -0.01em; text-wrap: balance; box-shadow: 0 6px 0 oklch(0.6 0.12 70); }
.beat { position: absolute; left: 60px; right: 60px; bottom: 360px; display: flex; justify-content: center; }
.beat span { padding: 26px 36px; border-radius: 22px; background: oklch(0.16 0.01 75 / 0.94); color: #fff; font: 800 62px/1.12 D; text-align: center; text-wrap: balance; outline: 3px solid oklch(0.83 0.15 78 / 0.9); }
.tag { position: absolute; bottom: 150px; left: 50%; transform: translateX(-50%); white-space: nowrap; padding: 12px 20px; border-radius: 999px; background: oklch(0.16 0.01 75 / 0.85); color: oklch(0.88 0.15 84); font: 600 30px B; }
.out { position: absolute; inset: 0; display: grid; place-content: center; gap: 34px; text-align: center; background: oklch(0.185 0.008 75); color: #fff; }
.out .mark { font: 800 120px/1 D; color: oklch(0.83 0.15 78); letter-spacing: -0.01em; }
.out p { margin: 0 90px; font: 800 64px/1.15 D; text-wrap: balance; }
.out small { font: 600 36px B; color: oklch(0.8 0.01 80); }
`;
const COVER_CSS = `
.cv { position: absolute; inset: 0; overflow: hidden; background: #0b0a09; }
.cv .bg { position: absolute; inset: -60px; background-size: cover; background-position: center; filter: blur(28px) brightness(0.45) saturate(1.1); }
.cv .head { position: absolute; left: 40px; right: 40px; top: 300px; height: 560px; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 22px; text-align: center; }
.cv .top { text-align: center; color: #fff; font: 800 62px/1.1 D; text-wrap: balance; text-shadow: 0 4px 0 #000, 0 0 24px #000; }
.cv .big { text-align: center; color: oklch(0.68 0.2 28); font: 800 150px/1 D; letter-spacing: -0.02em; text-wrap: balance; text-transform: uppercase; -webkit-text-stroke: 10px #000; paint-order: stroke fill; }
.cv .hi { text-align: center; color: oklch(0.83 0.15 78); font: 800 64px/1.1 D; text-wrap: balance; text-shadow: 0 4px 0 #000; }
.cv .shot { position: absolute; left: 170px; width: 740px; top: 900px; height: 520px; border-radius: 24px; background-size: cover; background-position: center 18%; outline: 3px solid oklch(0.83 0.15 78 / 0.7); box-shadow: 0 8px 0 #000; }
.cv .brand { position: absolute; left: 0; right: 0; top: 1500px; display: flex; align-items: center; justify-content: center; gap: 26px; color: #fff; font: 800 92px/1 D; }
.cv .brand img { width: 104px; height: 104px; border-radius: 22px; }
.cv .tagl { position: absolute; left: 30px; right: 30px; top: 1640px; text-align: center; color: #fff; font: 600 50px/1.1 B; text-shadow: 0 3px 0 #000; }
`;
// Miniatura: el texto grande con fondo de la propia grabación (como la del primer vídeo).
async function renderCover(idea, lang, dir, frame) {
  const t = idea[lang].thumb || { top: '', big: idea[lang].hook, hi: '' };
  const b = await chromium.launch({ headless: true });
  try {
    const page = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const img = pathToFileURL(frame).href, icon = pathToFileURL(path.join(EXT, 'icons', 'icon128.png')).href;
    const f = path.join(dir, 'cover.html');
    fs.writeFileSync(f, `<!doctype html><meta charset="utf-8"><style>${CSS}${COVER_CSS}</style><div class="cv"><div class="bg" style="background-image:url('${img}')"></div>
      <div class="head"><div class="top">${esc(t.top)}</div><div class="big">${esc(t.big)}</div><div class="hi">${esc(t.hi)}</div></div>
      <div class="shot" style="background-image:url('${img}')"></div>
      <div class="brand"><img src="${icon}" alt="">Blankfire</div>
      <div class="tagl">${esc(lang === 'en' ? 'Practice memecoins with fake money' : 'Practica memecoins con dinero de mentira')}</div></div>`);
    await page.goto(pathToFileURL(f).href); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
    const png = path.join(dir, 'cover.png');
    await page.screenshot({ path: png });
    return png;
  } finally { await b.close(); }
}
async function renderCards(idea, lang, dir) {
  const v = idea[lang];
  const b = await chromium.launch({ headless: true });
  const page = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const shot = async (name, html) => {
    const f = path.join(dir, `${name}.html`);
    fs.writeFileSync(f, `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${html}`);
    await page.goto(pathToFileURL(f).href); await page.evaluate(() => document.fonts.ready);
    const png = path.join(dir, `${name}.png`);
    await page.screenshot({ path: png, omitBackground: true });
    return png;
  };
  const cards = {
    hook: await shot('hook', `<div class="hook">${esc(v.hook)}</div>`),
    tag: await shot('tag', `<div class="tag">${esc(lang === 'en' ? 'Demo · example data' : 'Demo · datos de ejemplo')}</div>`),
    beats: [],
    out: await shot('out', `<div class="out"><div class="mark">Blankfire</div><p>${esc(v.cta)}</p><small>${esc(lang === 'en' ? 'Practice first. Real money later.' : 'Primero practica. El dinero real, después.')}</small></div>`),
  };
  for (let i = 0; i < v.beats.length; i++) cards.beats.push(await shot(`beat${i}`, `<div class="beat"><span>${esc(v.beats[i])}</span></div>`));
  await b.close();
  return cards;
}

// ---------- Montaje ----------
function compose({ frames, total }, cards, outFile, dir, voice = null, subs = null) {
  // Fotogramas con su duración real (la grabación no va a ritmo fijo).
  const list = path.join(dir, 'frames.txt');
  let txt = '';
  for (let i = 0; i < frames.length; i++) {
    const d = (frames[i + 1]?.t ?? total) - frames[i].t;
    txt += `file '${frames[i].f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'\nduration ${Math.max(0.001, d).toFixed(3)}\n`;
  }
  txt += `file '${frames.at(-1).f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'\n`;
  fs.writeFileSync(list, txt);
  const OUTRO = 2.6, HOOK = 3.2;
  const len = Math.max(12, total) + OUTRO;
  const beatStart = HOOK, beatEnd = len - OUTRO - 0.3;
  const per = (beatEnd - beatStart) / cards.beats.length;
  const inputs = ['-f', 'concat', '-safe', '0', '-i', list];
  const over = [];
  const add = (png, a, b, fade = 0.25) => { inputs.push('-loop', '1', '-t', String(len), '-i', png); over.push({ i: over.length + 1, a, b, fade }); };
  add(cards.tag, 0.3, len - OUTRO);
  add(cards.hook, 0, HOOK, 0.2);
  // Con voz, los subtítulos siguen a la voz (karaoke) y sobran los textos fijos de en medio.
  if (!subs) cards.beats.forEach((p, k) => add(p, beatStart + k * per + 0.15, beatStart + (k + 1) * per - 0.15));   // sin solaparse al cambiar de texto
  add(cards.out, len - OUTRO, len + 1, 0.3);
  // La miniatura, en el primer instante: TikTok la usa de portada por defecto.
  if (cards.cover) add(cards.cover, 0, 0.4, 0.01);
  if (voice) inputs.push('-i', voice);
  else inputs.push('-f', 'lavfi', '-t', String(len), '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  let fc = `[0:v]fps=${FPS},scale=1080:1920:flags=lanczos,setsar=1,tpad=stop_mode=clone:stop_duration=${OUTRO + 1}[v0];`;
  let last = 'v0';
  for (const o of over) {
    fc += `[${o.i}:v]format=rgba,fade=t=in:st=${o.a.toFixed(2)}:d=${o.fade}:alpha=1,fade=t=out:st=${Math.max(o.a, o.b - o.fade).toFixed(2)}:d=${o.fade}:alpha=1[o${o.i}];`;
    fc += `[${last}][o${o.i}]overlay=0:0:enable='between(t,${o.a.toFixed(2)},${o.b.toFixed(2)})'[v${o.i}];`;
    last = `v${o.i}`;
  }
  if (subs) {
    // libass con la fuente de la marca (copiada junto al .ass: rutas relativas, sin líos de «C:» en el filtro).
    fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
    fs.copyFileSync(path.join(HERE, 'fonts', 'outfit-800.ttf'), path.join(dir, 'fonts', 'outfit-800.ttf'));
    fs.writeFileSync(path.join(dir, 'subs.ass'), subs);
    fc += `[${last}]ass=subs.ass:fontsdir=fonts[vs];`;
    last = 'vs';
  }
  const audioIdx = over.length + 1;
  // Voz: entra a los 0,25 s, volumen de TikTok (−14 LUFS) y silencio hasta el final.
  if (voice) fc += `[${audioIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=250|250,apad,atrim=0:${len.toFixed(3)},loudnorm=I=-14:TP=-1.5:LRA=7[aout];`;
  fc = fc.replace(/;$/, '');
  // Tope de tamaño: la subida automática a TikTok (Claude en Chrome) solo acepta archivos de hasta 3,8 MB.
  // Se reparte ese tope entre los segundos del vídeo; si aun así se pasa, se vuelve a codificar más ajustado.
  const MAX_BYTES = Number(process.env.BLANKFIRE_TIKTOK_MAX_MB || 3.5) * 1e6;
  let kbps = Math.max(500, Math.floor((MAX_BYTES * 8) / len / 1000) - 64);
  for (let tries = 0; tries < 4; tries++) {
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', `[${last}]`, '-map', voice ? '[aout]' : `${audioIdx}:a`,
      '-t', len.toFixed(2), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-tune', 'animation', '-crf', '21',
      '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', 'yuv420p', '-profile:v', 'high',
      '-c:a', 'aac', '-b:a', '64k', '-ar', '44100', '-movflags', '+faststart', outFile], { stdio: 'inherit', windowsHide: true, cwd: dir });
    if (fs.statSync(outFile).size <= MAX_BYTES * 1.08) break;
    kbps = Math.floor(kbps * 0.8);
  }
  return len;
}

async function makeOne(idea, lang) {
  const day = new Date().toISOString().slice(0, 10);
  const name = `${day}-${idea.id}-${lang}`;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `bf-${name}-`));
  try {
    log(`grabando «${idea.id}» (${lang}) …`);
    // Primero la voz (una sola toma): su duración marca lo que dura el vídeo.
    let voice = null, vsecs = 0;
    if (!has('mudo') && idea[lang].voice) {
      voice = path.join(work, 'voz.wav');
      vsecs = await makeVoice(idea[lang].voice, lang, voice);
      log(`voz lista (${vsecs.toFixed(1)} s)`);
    }
    const rec = await record(idea.scene, lang, work, vsecs ? vsecs + 0.85 - 2.6 : 0);
    if (rec.frames.length < 30) throw new Error(`muy pocos fotogramas (${rec.frames.length})`);
    const cards = await renderCards(idea, lang, work);
    cards.cover = await renderCover(idea, lang, work, rec.frames[Math.floor(rec.frames.length * 0.45)].f);
    fs.mkdirSync(OUT, { recursive: true });
    const mp4 = path.join(OUT, `${name}.mp4`);
    let subs = null;
    if (voice) {
      const heard = voiceWords(voice, lang, work);
      const toks = alignScript(idea[lang].voice, heard);
      if (toks.length) subs = buildAss(toks, { offset: 0.25 });
      log(`subtítulos: ${toks.length} palabras a la vez que la voz`);
    }
    const secs = compose(rec, cards, mp4, work, voice, subs);
    // Miniatura aparte, para subirla como portada en TikTok.
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', cards.cover, '-q:v', '3', path.join(OUT, `${name}.jpg`)], { windowsHide: true });
    fs.writeFileSync(path.join(OUT, `${name}.txt`), `${idea[lang].desc}\n`);
    log(`listo: ${mp4} (${secs.toFixed(1)} s, ${(fs.statSync(mp4).size / 1e6).toFixed(1)} MB)`);
    return mp4;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// La idea de cada día rota por la fecha (misma idea en ES y EN, con textos propios).
const dayIndex = Math.floor(Date.now() / 864e5);
let jobs = [];
if (has('all')) jobs = IDEAS.flatMap((i) => (arg('lang') ? [[i, arg('lang')]] : [[i, 'es'], [i, 'en']]));
else if (arg('idea')) jobs = [[IDEAS.find((i) => i.id === arg('idea')), arg('lang', 'es')]];
else { const i = IDEAS[dayIndex % IDEAS.length]; jobs = [[i, 'es'], [i, 'en']]; }
if (jobs.some(([i]) => !i)) { console.error('No existe esa idea. Mira ideas.json.'); process.exit(1); }
let bad = 0;
for (const [i, l] of jobs) { try { await makeOne(i, l); } catch (e) { bad++; log(`falló «${i.id}» (${l}): ${e.message}`); } }




process.exit(bad ? 1 : 0);
