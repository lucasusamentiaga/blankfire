// Blankfire — Bot de práctica (lógica pura, sin red ni DOM).
// Cuatro agentes opinan por separado sobre cada moneda candidata y un ejecutor decide con límites duros.
// Todo en SOL ficticios con un saldo propio de sesión: nunca toca la cuenta del usuario ni una wallet real.
//
// Las notas de cada agente se guardan como { t: texto en español, v: variables } y se traducen al pintarlas,
// así el registro cambia de idioma con el resto de la extensión.

export const BOT_KEY = 'blankfireBot';
export const STOP_MIN = 6, STOP_MAX = 8;
export const RECAP_MS = 12 * 3600e3;
export const LOG_MAX = 400;

export const BOT_DEFAULTS = {
  pace: 'balanced',      // ritmo: calm | balanced | fast
  costModel: 'wallet',   // costes de la wallet del bot (Jupiter, sin comisión de Padre) o 'padre'
  budgetSol: 0.3,        // saldo fijo de la sesión: lo mismo que piensas meter de verdad (la ventana lo traduce a euros)
  sizePct: 20,           // cada entrada usa este % del saldo de la sesión
  maxOpen: 2,            // posiciones abiertas a la vez
  stopPct: 7,            // stop duro, siempre entre 6 % y 8 %
  tpPct: 25,             // recoge todo al +25 %
  trailArmPct: 10,       // a partir de +10 % activa el stop que sigue al precio…
  trailPct: 8,           // …que vende si cae un 8 % desde el máximo
  maxHoldMin: 20,        // si en 20 min no ha hecho nada (< +5 %), fuera
  maxLossPct: 25,        // si la sesión pierde un 25 %, el bot se para solo
  cooldownMin: 30,       // no repite la misma moneda en 30 min
  minScore: 0.3,         // nota mínima del consejo (de −1 a +1) para entrar
  maxImpactPct: 3,       // la ruta reduce el tamaño hasta mover el precio ≤ 3 %
  maxCostPct: 8,         // entrar y salir al momento no puede costar más de un 8 % (comisiones + impacto)
  // Restricciones: momentos en los que el bot no compra aunque vea algo bueno.
  maxLossStreak: 3,      // tras 3 pérdidas seguidas descansa…
  streakPauseMin: 30,    // …30 min (0 = sin descanso)
  solDropPct: 3,         // si SOL cae un 3 % en una hora, no compra (0 = no mirar)
  avoidBadHours: true,   // no compra en las horas en que el propio bot pierde de forma clara
  learn: true,          // aprende de sus operaciones: ajusta la nota, el listón y la memoria de errores
  autoLearn: true,      // en la app de escritorio, sin sesión: sigue monedas sin dinero para llegar entrenado
  filters: {
    minLiqUsd: 60000,   // con datos reales: por debajo, comisiones e impacto se comen la operación
    minMcUsd: 25000,
    maxMcUsd: 5000000,
    minAgeMin: 15,
    maxAgeH: 72,
    minVolH1Usd: 5000,
    maxH1Pct: 300,       // ya subió más de ×4 en la última hora: llegas tarde
    needSocials: true,
    needSafety: true,    // sin informe de seguridad (RugCheck) no compra
    minTxnsH1: 40,       // operaciones mínimas en la última hora
  },
};

// Ritmos: lo único que hace falta elegir. Cada uno ajusta a la vez la frecuencia y la forma de salir.
// «Rápido» hace muchas más operaciones, pero cada una paga comisiones: solo compensa si acierta más.
export const PACES = {
  calm: { scanSec: 120, watchSec: 30, sizePct: 20, maxOpen: 2, tpPct: 40, trailArmPct: 15, trailPct: 10, maxHoldMin: 45, minScore: 0.35, cooldownMin: 60, stopPct: 7 },
  balanced: { scanSec: 60, watchSec: 15, sizePct: 20, maxOpen: 2, tpPct: 25, trailArmPct: 10, trailPct: 8, maxHoldMin: 20, minScore: 0.3, cooldownMin: 30, stopPct: 7 },
  fast: { scanSec: 20, watchSec: 5, sizePct: 20, maxOpen: 3, tpPct: 12, trailArmPct: 6, trailPct: 5, maxHoldMin: 8, minScore: 0.25, cooldownMin: 15, stopPct: 6 },
};
export function applyPace(cfg, pace) {
  const p = PACES[pace] || PACES.balanced;
  const { scanSec, watchSec, ...rest } = p;
  return { ...cfg, ...rest, pace: PACES[pace] ? pace : 'balanced' };
}
import { creatorLevel } from './creator.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
const note = (t, v) => (v ? { t, v } : { t });
// Los números de las notas se guardan marcados y la ventana los formatea en el idioma de cada momento:
// «%+:12.5» → «+12,5 %» / «+12.5%», «%:12.5» sin signo, «$:15000» → «$15K», «S:1.25» → «1,25» SOL.
const pctTxt = (x, d = 0, signed = true) => `${signed ? '%+' : '%'}:${Math.round(x * 10 ** d) / 10 ** d}`;
const usdTxt = (x) => `$:${Math.round(x)}`;
const pctAbs = (x, d = 0) => pctTxt(x, d, false);

// Configuración saneada: lo que venga de la ventana nunca rompe los límites duros.
export function cleanConfig(c = {}) {
  const d = BOT_DEFAULTS, f = { ...d.filters, ...(c.filters || {}) };
  const n = (v, def, a, b) => { const x = Number(v); return Number.isFinite(x) ? clamp(x, a, b) : def; };
  return {
    pace: PACES[c.pace] ? c.pace : d.pace,
    costModel: c.costModel === 'padre' ? 'padre' : 'wallet',
    budgetSol: n(c.budgetSol, d.budgetSol, 0.05, 1000),
    sizePct: n(c.sizePct, d.sizePct, 2, 40),
    maxOpen: Math.round(n(c.maxOpen, d.maxOpen, 1, 6)),
    stopPct: n(c.stopPct, d.stopPct, STOP_MIN, STOP_MAX),
    tpPct: n(c.tpPct, d.tpPct, 10, 300),
    trailArmPct: n(c.trailArmPct, d.trailArmPct, 5, 100),
    trailPct: n(c.trailPct, d.trailPct, 4, 30),
    maxHoldMin: Math.round(n(c.maxHoldMin, d.maxHoldMin, 5, 480)),
    maxLossPct: n(c.maxLossPct, d.maxLossPct, 5, 60),
    cooldownMin: Math.round(n(c.cooldownMin, d.cooldownMin, 5, 1440)),
    minScore: n(c.minScore, d.minScore, 0, 0.9),
    maxImpactPct: n(c.maxImpactPct, d.maxImpactPct, 0.5, 10),
    maxCostPct: n(c.maxCostPct, d.maxCostPct, 2, 15),
    maxLossStreak: Math.round(n(c.maxLossStreak, d.maxLossStreak, 0, 10)),
    streakPauseMin: Math.round(n(c.streakPauseMin, d.streakPauseMin, 0, 240)),
    solDropPct: n(c.solDropPct, d.solDropPct, 0, 20),
    avoidBadHours: c.avoidBadHours !== false,
    learn: c.learn !== false,
    training: c.training === true,
    autoLearn: c.autoLearn !== false,
    filters: {
      minLiqUsd: n(f.minLiqUsd, d.filters.minLiqUsd, 0, 1e8),
      minMcUsd: n(f.minMcUsd, d.filters.minMcUsd, 0, 1e10),
      maxMcUsd: n(f.maxMcUsd, d.filters.maxMcUsd, 1e4, 1e11),
      minAgeMin: n(f.minAgeMin, d.filters.minAgeMin, 0, 1440),
      maxAgeH: n(f.maxAgeH, d.filters.maxAgeH, 1, 24 * 365),
      minVolH1Usd: n(f.minVolH1Usd, d.filters.minVolH1Usd, 0, 1e9),
      maxH1Pct: n(f.maxH1Pct, d.filters.maxH1Pct, 20, 10000),
      needSocials: f.needSocials !== false,
      needSafety: f.needSafety !== false,
      minTxnsH1: Math.round(n(f.minTxnsH1, d.filters.minTxnsH1, 0, 100000)),
    },
  };
}

// Costes con los que se simula: los de la wallet del bot (lo que de verdad pagará con dinero real:
// sin comisión de Padre ni propina de Jito, solo la comisión del pool y una priority fee pequeña)
// o los de tu configuración de Padre (para practicar como en la terminal).
export const WALLET_COSTS = { feePct: 0, tipSol: 0, priorityFee: 0.0002, mevSecure: false, poolFees: true, latencySlipPct: 0.3 };
export function costSettings(settings, cfg) {
  return cfg?.costModel === 'padre' ? settings : { ...settings, ...WALLET_COSTS };
}
export function paceTimes(cfg, desktop = false) {
  const p = PACES[cfg?.pace] || PACES.balanced;
  // Entrenamiento: lo más rápido que deja cada sitio (12 s en la app de escritorio, 30 s en Opera).
  if (cfg?.training) return { scanMs: (desktop ? 12 : 30) * 1e3, watchMin: (desktop ? 5 : 30) / 60 };
  // En Opera el mínimo de Chrome es 30 s por vuelta; en la app de escritorio no hay ese límite.
  return { scanMs: Math.max(desktop ? 15 : 30, p.scanSec) * 1e3, watchMin: (desktop ? p.watchSec : 30) / 60 };
}

// ---------- Entrenamiento ----------
// Opera mucho y rápido para que aprenda antes: entradas pequeñas, más a la vez, salidas cortas y un listón
// bajo (explora también monedas «normales» para saber si de verdad pierden). Los vetos de seguridad siguen.
// Nunca cuenta para desbloquear el dinero real ni se copia al copiloto ni al modo real.
export const TRAIN = { sizePct: 8, maxOpen: 5, tpPct: 10, trailArmPct: 5, trailPct: 4, maxHoldMin: 6, minScore: 0.05, cooldownMin: 10, stopPct: 6, maxLossPct: 60, maxLossStreak: 0, solDropPct: 0, avoidBadHours: false };
export function trainConfig(cfg) { return cleanConfig({ ...cfg, ...TRAIN, filters: { ...(cfg?.filters || {}) }, training: true }); }

export function freshSession(config, now = Date.now()) {
  const cfg = cleanConfig(config);
  return {
    id: 's' + now.toString(36), startedAt: now, status: 'running', haltReason: null,
    config: cfg, balance: cfg.budgetSol, positions: {}, closed: [], log: [], recaps: [],
    lastScanAt: 0, lastRecapAt: now, seen: {}, stats: { scanned: 0, skipped: 0, buys: 0 },
  };
}

// ---------- Filtros: descartes rápidos antes de gastar peticiones en los agentes ----------
export function filterPair(pair, cfg, { now = Date.now(), held = {}, recent = {} } = {}) {
  const f = cfg.filters, why = [];
  const addr = pair?.baseToken?.address;
  if (pair?.chainId !== 'solana' || !addr) return [note('no es de Solana')];
  if (held[addr]) return [note('ya la tiene abierta')];
  if (recent[addr] > now) return [note('ya le hizo perder con un stop: no la vuelve a tocar en {h} h', { h: Math.ceil((recent[addr] - now) / 3600e3) })];
  if (recent[addr] && now - recent[addr] < cfg.cooldownMin * 60e3) return [note('la tocó hace poco (espera {m} min)', { m: cfg.cooldownMin })];
  const liq = num(pair.liquidity?.usd) || 0, mc = num(pair.marketCap ?? pair.fdv) || 0;
  const ageMin = pair.pairCreatedAt ? (now - pair.pairCreatedAt) / 60e3 : null;
  const volH1 = num(pair.volume?.h1) || 0, h1 = num(pair.priceChange?.h1);
  if (liq < f.minLiqUsd) why.push(note('liquidez {v} (mínimo {m})', { v: usdTxt(liq), m: usdTxt(f.minLiqUsd) }));
  if (mc < f.minMcUsd) why.push(note('market cap {v} (mínimo {m})', { v: usdTxt(mc), m: usdTxt(f.minMcUsd) }));
  if (mc > f.maxMcUsd) why.push(note('market cap {v} (máximo {m})', { v: usdTxt(mc), m: usdTxt(f.maxMcUsd) }));
  if (ageMin != null && ageMin < f.minAgeMin) why.push(note('tiene {m} min: demasiado nueva', { m: Math.max(0, Math.round(ageMin)) }));
  if (ageMin != null && ageMin > f.maxAgeH * 60) why.push(note('tiene más de {h} h', { h: f.maxAgeH }));
  if (volH1 < f.minVolH1Usd) why.push(note('volumen de la última hora {v}', { v: usdTxt(volH1) }));
  const tx1 = (+pair.txns?.h1?.buys || 0) + (+pair.txns?.h1?.sells || 0);
  if (pair.txns?.h1 && tx1 < f.minTxnsH1) why.push(note('solo {n} operaciones en una hora (mínimo {m})', { n: tx1, m: f.minTxnsH1 }));
  if (!(num(pair.priceUsd) > 0)) why.push(note('sin precio'));
  if (h1 != null && h1 > f.maxH1Pct) why.push(note('ya subió {v} en una hora: llega tarde', { v: pctTxt(h1) }));
  const info = pair.info || {};
  if (f.needSocials && !(info.socials?.length || info.websites?.length)) why.push(note('sin web ni redes'));
  return why;
}

// ---------- Agente 1 · Dinero inteligente ----------
// Mientras no sigamos wallets concretas (fase 4), lee el flujo de órdenes: quién compra, cuánto y con qué prisa.
export function smartsAgent(pair, { tracked = null, now = Date.now() } = {}) {
  const t5 = pair?.txns?.m5, t1 = pair?.txns?.h1;
  // Wallets que sigues (Radar): si alguna ha comprado hace poco, es la señal más fuerte que hay.
  const follow = tracked?.length ? note('{n}, que sigues, compró hace {m} min', { n: tracked[0].name || tracked[0].wallet.slice(0, 4) + '…', m: Math.max(0, Math.round((now - Math.max(...tracked.map((x) => x.at))) / 60e3)) }) : null;
  if (!t5 || !t1) return { id: 'smarts', score: follow ? 0.4 : null, notes: follow ? [follow] : [note('sin datos de operaciones')] };
  const b5 = +t5.buys || 0, s5 = +t5.sells || 0, b1 = +t1.buys || 0, s1 = +t1.sells || 0;
  const v5 = num(pair.volume?.m5) || 0, v1 = num(pair.volume?.h1) || 0;
  if (b1 + s1 < 20) return { id: 'smarts', score: follow ? 0.1 : -0.3, notes: [...(follow ? [follow] : []), note('solo {n} operaciones en una hora: nadie mira', { n: b1 + s1 })] };
  const r5 = b5 + s5 ? b5 / (b5 + s5) : 0.5, r1 = b1 / (b1 + s1);
  const avg = v1 / (b1 + s1), accel = v1 > 0 ? (v5 * 12) / v1 : 0;
  let score = 0; const notes = [];
  if (r5 >= 0.6) { score += 0.4; notes.push(note('{p} de las órdenes de 5 min son compras', { p: pctAbs(r5 * 100) })); }
  else if (r5 <= 0.42) { score -= 0.4; notes.push(note('dominan las ventas ({p} compras)', { p: pctAbs(r5 * 100) })); }
  if (avg >= 300 && r1 >= 0.55) { score += 0.3; notes.push(note('compras grandes: {v} de media', { v: usdTxt(avg) })); }
  else if (avg < 40) { score -= 0.2; notes.push(note('órdenes diminutas ({v} de media): huele a bots', { v: usdTxt(avg) })); }
  if (accel >= 1.5 && r5 > 0.5) { score += 0.3; notes.push(note('el volumen acelera (×{x} sobre la media de la hora)', { x: accel.toFixed(1) })); }
  else if (accel < 0.5) { score -= 0.3; notes.push(note('el volumen se apaga')); }
  if (follow) { score += 0.4; notes.unshift(follow); }
  if (!notes.length) notes.push(note('flujo neutro'));
  return { id: 'smarts', score: clamp(score, -1, 1), notes, data: { r5, r1, avg, accel } };
}

// ---------- Agente 2 · Tendencias ----------
const STOP_WORDS = new Set(['the', 'of', 'and', 'coin', 'token', 'sol', 'on', 'a', 'el', 'la', 'de', 'inu', 'ai']);
export const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
// Temas que se repiten entre las monedas que están saliendo ahora (el «meta»).
export function metaWords(pairs) {
  const count = new Map();
  for (const p of pairs || []) for (const w of new Set([...words(p?.baseToken?.name), ...words(p?.baseToken?.symbol)])) count.set(w, (count.get(w) || 0) + 1);
  return count;
}
export function trendsAgent(pair, ctx = {}) {
  const addr = pair?.baseToken?.address;
  let score = 0; const notes = [];
  const h1 = num(pair?.priceChange?.h1), m5 = num(pair?.priceChange?.m5);
  if (h1 != null) {
    if (h1 >= 10 && h1 <= 150) { score += 0.3; notes.push(note('sube {v} en la última hora', { v: pctTxt(h1) })); }
    else if (h1 > 150) { score -= 0.2; notes.push(note('ya ha corrido mucho ({v} en 1 h)', { v: pctTxt(h1) })); }
    else if (h1 <= -30) { score -= 0.4; notes.push(note('cae {v} en la última hora', { v: pctTxt(h1) })); }
  }
  if (m5 != null && m5 <= -15) { score -= 0.3; notes.push(note('se desploma ahora mismo ({v} en 5 min)', { v: pctTxt(m5) })); }
  const meta = ctx.meta;
  if (meta) {
    const hot = [...new Set(words(pair?.baseToken?.name).concat(words(pair?.baseToken?.symbol)))].map((w) => [w, (meta.get(w) || 0) - 1]).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1])[0];
    if (hot) { score += 0.3; notes.push(note('tema de moda: «{w}» ({n} monedas más)', { w: hot[0], n: hot[1] })); }
  }
  // Lo que más mueve Solana ahora mismo por actividad real (GeckoTerminal), no por anuncio pagado.
  const src = ctx.src?.get?.(addr);
  if (src === 'hot5') { score += 0.15; notes.push(note('entre las más activas de Solana en los últimos 5 min')); }
  else if (src === 'hot1') { score += 0.1; notes.push(note('entre las más activas de Solana en la última hora')); }
  else if (src === 'cto') { score += 0.05; notes.push(note('la comunidad tomó el control tras irse el creador')); }
  // Pagar promoción en DexScreener atrae compradores tarde (a menudo para venderles): no suma, resta un poco.
  if (ctx.boosted?.has(addr)) { score -= 0.05; notes.push(note('paga promoción en DexScreener: más compradores, pero llegan tarde')); }
  if (!notes.length) notes.push(note('sin tendencia clara'));
  return { id: 'trends', score: clamp(score, -1, 1), notes };
}

// ---------- Agente 7 · Estructura del mercado ----------
// Lo que más separa una memecoin sana de una trampa, con los datos que hay (DexScreener):
// · ¿el volumen es de verdad? (volumen enorme frente a la liquidez = gente comprándose a sí misma)
// · ¿la presión compradora dura? (5 min, 1 h y 6 h en la misma dirección)
// · ¿el interés crece o se apaga? (última hora frente a la media de 6 h)
// · ¿en qué fase está? (subió mucho en 24 h y ahora cae = están repartiendo)
// · ¿qué edad tiene? (los primeros minutos son los de más rugs)
export function structureAgent(pair, { now = Date.now() } = {}) {
  const bullW = [], bearW = [], facts = [];
  const liq = num(pair?.liquidity?.usd) || 0;
  const t = pair?.txns || {}, v = pair?.volume || {}, pc = pair?.priceChange || {};
  const ratio = (x) => { const b = +x?.buys || 0, s2 = +x?.sells || 0; return b + s2 >= 10 ? b / (b + s2) : null; };
  const r5 = ratio(t.m5), r1 = ratio(t.h1), r6 = ratio(t.h6);
  const v1 = num(v.h1) || 0, v6 = num(v.h6) || 0, v24 = num(v.h24) || 0;
  // Volumen frente a liquidez: lo normal en una memecoin viva es 1–10 veces al día.
  if (liq > 0 && v24 > 0) {
    const turn = v24 / liq;
    facts.push(note('volumen de 24 h: ×{x} su liquidez', { x: turn.toFixed(1) }));
    if (turn > 40) bearW.push([0.3, note('mueve ×{x} su liquidez en un día: mucho volumen falso (bots comprándose a sí mismos)', { x: turn.toFixed(0) })]);
    else if (turn >= 1.5 && turn <= 15) bullW.push([0.1, note('volumen real para su liquidez')]);
    else if (turn < 0.5) bearW.push([0.15, note('casi nadie la opera para la liquidez que tiene')]);
  }
  // Presión compradora en varias ventanas.
  if (r5 != null && r1 != null) {
    facts.push(note('compras: {a} en 5 min · {b} en 1 h', { a: pctAbs(r5 * 100), b: pctAbs(r1 * 100) }));
    if (r5 >= 0.55 && r1 >= 0.53 && (r6 == null || r6 >= 0.5)) bullW.push([0.2, note('la presión compradora dura (5 min, 1 h y 6 h)')]);
    else if (r1 >= 0.55 && r6 != null && r6 < 0.45) bearW.push([0.15, note('compran en la última hora pero llevan 6 h vendiendo: rebote dentro de una caída')]);
    else if (r5 < 0.45 && r1 < 0.48) bearW.push([0.2, note('venden más de lo que compran desde hace rato')]);
  }
  // ¿El interés crece?
  if (v6 > 0) {
    const pace = (v1 * 6) / v6;
    if (pace >= 1.8) bullW.push([0.15, note('el interés crece: la última hora mueve ×{x} su media de 6 h', { x: pace.toFixed(1) })]);
    else if (pace <= 0.4) bearW.push([0.15, note('el interés se apaga: la última hora mueve ×{x} su media', { x: pace.toFixed(1) })]);
  }
  // Fase: después de una subida enorme, si cae, están repartiendo.
  const h1 = num(pc.h1), h6 = num(pc.h6), h24 = num(pc.h24), m5 = num(pc.m5);
  if (h24 != null && h24 > 400 && h1 != null && h1 < -5) bearW.push([0.3, note('subió {a} en 24 h y ahora baja: los primeros están vendiendo', { a: pctTxt(h24, 0) })]);
  // Mejor entrada que perseguir: pequeño respiro dentro de una subida.
  if (h6 != null && h6 > 20 && h1 != null && h1 > 0 && m5 != null && m5 < 0 && m5 > -8) bullW.push([0.15, note('respira dentro de una subida: mejor entrada que perseguir')]);
  if (m5 != null && m5 > 25) bearW.push([0.2, note('{v} en 5 min: entrar aquí es perseguir la vela', { v: pctTxt(m5, 0) })]);
  // Edad.
  const ageMin = pair?.pairCreatedAt ? (now - pair.pairCreatedAt) / 60e3 : null;
  if (ageMin != null) {
    facts.push(note('edad: {d}', { d: ageMin < 120 ? `${Math.round(ageMin)} min` : `${Math.round(ageMin / 60)} h` }));
    if (ageMin < 30) bearW.push([0.15, note('menos de 30 min de vida: la franja con más rugs')]);
    else if (ageMin >= 60 && ageMin <= 24 * 60) bullW.push([0.05, note('ha sobrevivido a su primera hora')]);
  }
  const score = clamp(bullW.reduce((a, [w]) => a + w, 0) - bearW.reduce((a, [w]) => a + w, 0), -1, 1);
  return { id: 'struct', score, veto: null, bullW, bearW, notes: facts, data: { r5, r1, r6, turn: liq ? v24 / liq : null, ageMin } };
}

// ---------- Agente 3 · Debate (toro contra oso, con derecho a veto) ----------
export function debateAgent(pair, { smarts, trends, shield, safety, ind, struct } = {}) {
  const bull = [], bear = []; let veto = null;
  // Lo que dicen Seguridad e Indicadores también entra en la discusión (y su veto manda).
  for (const a of [safety, ind, struct]) { if (!a) continue; bull.push(...(a.bullW || [])); bear.push(...(a.bearW || [])); veto = veto || a.veto || null; }
  const liq = num(pair?.liquidity?.usd) || 0, mc = num(pair?.marketCap ?? pair?.fdv) || 0;
  const ratio = mc ? liq / mc : 0;
  if (ratio >= 0.12) bull.push([0.2, note('liquidez sana para su tamaño ({p} del market cap)', { p: pctAbs(ratio * 100) })]);
  else if (ratio < 0.05) bear.push([0.35, note('poca liquidez para su tamaño ({p} del market cap)', { p: pctAbs(ratio * 100, 1) })]);
  if (smarts?.score > 0.3) bull.push([0.3, note('el dinero entra con fuerza')]);
  if (smarts?.score < -0.2) bear.push([0.3, note('el dinero sale')]);
  if (trends?.score > 0.3) bull.push([0.25, note('va con la tendencia')]);
  if (trends?.score < -0.2) bear.push([0.25, note('va contra la tendencia')]);
  const info = pair?.info || {};
  if ((info.socials?.length || 0) + (info.websites?.length || 0) >= 2) bull.push([0.1, note('tiene web y redes')]);
  const ch = shield?.chart, cp = shield?.copies;
  if (ch?.level === 'bad') veto = note('el gráfico tiene dibujo de rug');
  else if (ch?.level === 'warn') bear.push([0.3, note('el gráfico enseña señales raras')]);
  if (cp?.level === 'bad') veto = veto || note('copia de una moneda famosa anterior');
  else if (cp?.level === 'warn') bear.push([0.25, note('hay copias con el mismo nombre')]);
  else if (cp?.kind === 'leader') bull.push([0.15, note('es la que va ganando entre las de su nombre')]);
  if (ratio > 0 && ratio < 0.02) veto = veto || note('liquidez ridícula: no podrías salir');
  const sum = (a) => a.reduce((s, [w]) => s + w, 0);
  const score = clamp(sum(bull) - sum(bear), -1, 1);
  return { id: 'debate', score: veto ? -1 : score, veto, bull: bull.map(([, n]) => n), bear: bear.map(([, n]) => n), notes: veto ? [veto] : [] };
}

// ---------- Agente 5 · Seguridad (informe de RugCheck) ----------
// rep: respuesta de /v1/tokens/{mint}/report/summary → { risks:[{name,value,level}], score_normalised, lpLockedPct }.
// Lo que puede vaciarte la cartera de golpe veta; lo demás pesa en contra.
const RISK_RULES = [
  [/mint authority/i, 'veto', 'pueden fabricar más tokens (autoridad de emisión activa)'],
  [/freeze authority/i, 'veto', 'pueden congelar tus tokens (autoridad de congelar activa)'],
  [/permanent delegate/i, 'veto', 'alguien puede mover tus tokens (delegado permanente)'],
  [/transfer fee|transfer tax/i, 'veto', 'cobra un impuesto oculto en cada transferencia'],
  [/rugged|history of rugged/i, 'veto', 'el creador ya ha hecho rug con otras monedas'],
  [/low liquidity/i, 'danger', 'liquidez muy baja según RugCheck'],
  [/single holder/i, 'holder', 'una sola wallet tiene {v} del suministro'],
  [/top 10|holder concentration|high ownership/i, 'bear', 'pocas wallets tienen casi todo el suministro'],
  [/lp unlocked|lp providers/i, 'bear', 'la liquidez no está bloqueada: la pueden retirar'],
  [/insider|bundle|sniper/i, 'bear', 'compras de gente de dentro al lanzar'],
  [/copycat/i, 'bear', 'RugCheck la marca como copia'],
  [/mutable metadata/i, 'soft', 'el creador puede cambiar nombre e imagen'],
];
export function safetyAgent(rep, { need = true } = {}) {
  const bullW = [], bearW = [], checks = []; let veto = null;
  if (!rep || !Array.isArray(rep.risks)) {
    const n = note('sin informe de seguridad (RugCheck no responde)');
    checks.push({ ok: null, n });
    if (need) veto = note('sin informe de seguridad: no compro a ciegas');
    return { id: 'safety', score: need ? -1 : null, veto, bullW, bearW, checks, notes: [veto || n] };
  }
  const seen = new Set();
  for (const r of rep.risks) {
    const rule = RISK_RULES.find(([re]) => re.test(r?.name || ''));
    const level = String(r?.level || '').toLowerCase();
    if (!rule) {
      const n = note('RugCheck avisa: «{r}»', { r: String(r?.name || '?').slice(0, 60) });
      if (level === 'danger') bearW.push([0.3, n]); else if (level === 'warn') bearW.push([0.1, n]);
      checks.push({ ok: false, n }); continue;
    }
    const [, kind, t] = rule;
    if (seen.has(t)) continue; seen.add(t);
    const pct = parseFloat(String(r.value || '').replace(',', '.'));
    const n = note(t, Number.isFinite(pct) ? { v: pctAbs(pct, 0) } : undefined);
    checks.push({ ok: false, n });
    if (kind === 'veto') veto = veto || n;
    else if (kind === 'danger') { if (level === 'danger') veto = veto || n; else bearW.push([0.3, n]); }
    else if (kind === 'holder') { if (pct >= 25 || level === 'danger') veto = veto || n; else bearW.push([0.25, n]); }
    else if (kind === 'bear') bearW.push([level === 'danger' ? 0.35 : 0.2, n]);
    else bearW.push([0.05, n]);
  }
  const sc = num(rep.score_normalised);
  if (sc != null) {
    if (sc >= 70) veto = veto || note('RugCheck la puntúa {s}/100 de riesgo', { s: Math.round(sc) });
    else if (sc >= 40) bearW.push([0.25, note('RugCheck la puntúa {s}/100 de riesgo', { s: Math.round(sc) })]);
  }
  const lp = num(rep.lpLockedPct);
  if (lp != null) {
    if (lp >= 90) { bullW.push([0.1, note('liquidez bloqueada o quemada ({p})', { p: pctAbs(lp) })]); checks.push({ ok: true, n: note('liquidez bloqueada o quemada ({p})', { p: pctAbs(lp) }) }); }
    else if (lp < 50 && !seen.has('la liquidez no está bloqueada: la pueden retirar')) { const n = note('solo {p} de la liquidez está bloqueada', { p: pctAbs(lp) }); bearW.push([0.3, n]); checks.push({ ok: false, n }); }
  }
  // Historial del creador: muchas monedas muertas = lanza y abandona (el rug de manual).
  const ch = rep.creatorHist;
  if (ch && ch.total > 0) {
    const lv = creatorLevel(ch);
    const n = note('el creador ha lanzado {t} monedas antes: {d} muertas', { t: ch.total, d: ch.dead });
    if (lv === 'bad') { veto = veto || note('el creador ya dejó morir {d} monedas: lanza y abandona (rug de manual)', { d: ch.dead }); checks.push({ ok: false, n }); }
    else if (lv === 'warn') { bearW.push([0.3, ch.young >= 3 ? note('el creador ha sacado {y} monedas en las últimas 6 h', { y: ch.young }) : n]); checks.push({ ok: false, n }); }
    else if (ch.alive > 0) { bullW.push([0.1, note('el creador tiene otra moneda que sigue viva')]); checks.push({ ok: true, n }); }
    else checks.push({ ok: true, n });
  } else if (ch) checks.push({ ok: true, n: note('primera moneda de este creador') });
  if (Number.isFinite(rep.top10Pct) && rep.top10Pct > 0) {
    const n = note('las 10 mayores wallets tienen {p}', { p: pctAbs(rep.top10Pct, 0) });
    if (rep.top10Pct > 80) { veto = veto || n; checks.push({ ok: false, n }); }
    else if (rep.top10Pct > 50) { bearW.push([0.3, n]); checks.push({ ok: false, n }); }
    else checks.push({ ok: true, n });
  }
  if (rep.insiders >= 5) { const n = note('{n} wallets conectadas entre sí (insiders)', { n: rep.insiders }); bearW.push([rep.insiders >= 15 ? 0.3 : 0.15, n]); checks.push({ ok: false, n }); }
  if (Number.isFinite(rep.holders) && rep.holders > 0 && rep.holders < 100) { const n = note('solo {n} holders', { n: rep.holders }); bearW.push([0.1, n]); checks.push({ ok: false, n }); }
  if (!rep.risks.some((r) => /mint authority/i.test(r?.name || ''))) checks.unshift({ ok: true, n: note('nadie puede fabricar más tokens') });
  if (!rep.risks.some((r) => /freeze authority/i.test(r?.name || ''))) checks.unshift({ ok: true, n: note('nadie puede congelar tus tokens') });
  if (!rep.risks.length) bullW.push([0.2, note('RugCheck no ve ningún riesgo')]);
  const score = veto ? -1 : clamp(bullW.reduce((a, [w]) => a + w, 0) - bearW.reduce((a, [w]) => a + w, 0), -1, 1);
  // Lo que se ve en su recuadro: los datos, no la discusión (esa está en el Debate).
  const facts = [];
  if (sc != null) facts.push(note('riesgo según RugCheck: {s}/100', { s: Math.round(sc) }));
  facts.push(note(rep.risks.length ? (rep.risks.length === 1 ? '1 aviso' : '{n} avisos') : 'sin avisos', { n: rep.risks.length }));
  if (lp != null) facts.push(note('liquidez bloqueada: {p}', { p: pctAbs(lp) }));
  if (ch && ch.total > 0) facts.push(note('creador: {d} de {t} monedas muertas', { d: ch.dead, t: ch.total }));
  return { id: 'safety', score, veto, bullW, bearW, checks, notes: facts };
}

// ---------- Agente 6 · Indicadores del gráfico (velas de 1 min) ----------
// ohlcv: filas [ts, open, high, low, close, volume] en cualquier orden.
export function rsi(closes, n = 14) {
  if (closes.length <= n) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = closes[i] - closes[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < closes.length; i++) { const d = closes[i] - closes[i - 1]; g = (g * (n - 1) + Math.max(0, d)) / n; l = (l * (n - 1) + Math.max(0, -d)) / n; }
  if (l === 0) return g === 0 ? 50 : 100;
  return 100 - 100 / (1 + g / l);
}
export function ema(xs, n) { if (!xs.length) return null; const k = 2 / (n + 1); let e = xs[0]; for (let i = 1; i < xs.length; i++) e = xs[i] * k + e * (1 - k); return e; }
export function indicators(ohlcv) {
  const rows = (ohlcv || []).filter((r) => Array.isArray(r) && r.length >= 6 && [1, 2, 3, 4, 5].every((i) => Number.isFinite(Number(r[i])))).map((r) => r.map(Number)).sort((a, b) => a[0] - b[0]);
  if (rows.length < 25) return null;
  const closes = rows.map((r) => r[4]), vols = rows.map((r) => r[5]);
  const last = closes.at(-1), high = Math.max(...rows.map((r) => r[2]));
  const recent = vols.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const prior = vols.slice(-35, -5).slice().sort((a, b) => a - b);
  const med = prior.length ? prior[Math.floor(prior.length / 2)] : 0;
  const green = rows.slice(-5).filter((r) => r[4] >= r[1]).length;
  return { n: rows.length, rsi: rsi(closes), ema9: ema(closes.slice(-40), 9), ema21: ema(closes.slice(-60), 21), last, fromHigh: high > 0 ? (last / high - 1) * 100 : 0, volSpike: med > 0 ? recent / med : recent > 0 ? 3 : 0, green };
}
export function indicatorAgent(ind) {
  const bullW = [], bearW = [], checks = []; let veto = null;
  if (!ind) return { id: 'ind', score: null, veto, bullW, bearW, checks: [{ ok: null, n: note('sin velas suficientes para calcular indicadores') }], notes: [note('sin velas suficientes para calcular indicadores')] };
  // En memecoins un RSI alto es fuerza, no aviso de giro: lo que de verdad sale caro es entrar
  // muy estirado sobre la media (persiguiendo). Por eso manda la distancia a la media de 21.
  const r = ind.rsi;
  const ext = ind.ema21 > 0 ? (ind.last / ind.ema21 - 1) * 100 : null;
  if (ext != null && ext > 25) { const n = note('{p} por encima de su media: muy estirada, entrar aquí es perseguir', { p: pctAbs(ext, 0) }); bearW.push([ext > 50 ? 0.35 : 0.2, n]); checks.push({ ok: false, n }); }
  if (r != null) {
    const n = note('RSI {v}', { v: Math.round(r) });
    if (r >= 90 && ext != null && ext > 15) { bearW.push([0.2, note('RSI {v} y lejos de su media: subida agotándose', { v: Math.round(r) })]); checks.push({ ok: false, n }); }
    else if (r <= 25) { bearW.push([0.25, note('RSI {v}: cae sin freno (no cojas el cuchillo)', { v: Math.round(r) })]); checks.push({ ok: false, n }); }
    else if (r >= 55 && r < 85) { bullW.push([0.1, note('RSI {v}: tiene fuerza', { v: Math.round(r) })]); checks.push({ ok: true, n }); }
    // RSI 85+ cerca de la media: fuerza, pero ya sin margen para sumar (ni resta ni suma).
    else if (r >= 85) checks.push({ ok: null, n: note('RSI {v}: mucha fuerza, poco margen', { v: Math.round(r) }) });
    else checks.push({ ok: null, n });
  }
  // La mejor entrada en tendencia: vuelve a tocar su media sin romperla.
  if (ind.ema9 > ind.ema21 && ext != null && ext >= -2 && ext <= 4 && (r == null || (r >= 40 && r <= 65))) {
    const n = note('vuelve a apoyarse en su media dentro de la subida: la mejor entrada'); bullW.push([0.25, n]); checks.push({ ok: true, n });
  }
  if (ind.ema9 != null && ind.ema21 != null) {
    if (ind.ema9 > ind.ema21 && ind.last >= ind.ema21) { const n = note('media rápida sobre la lenta: tendencia de subida'); bullW.push([0.15, n]); checks.push({ ok: true, n }); }
    else if (ind.ema9 < ind.ema21 && ind.last < ind.ema21) { const n = note('media rápida bajo la lenta: tendencia de bajada'); bearW.push([0.2, n]); checks.push({ ok: false, n }); }
  }
  if (ind.volSpike >= 3 && ind.green >= 3) { const n = note('volumen ×{x} sobre lo normal con velas verdes', { x: ind.volSpike.toFixed(1) }); bullW.push([0.2, n]); checks.push({ ok: true, n }); }
  else if (ind.volSpike >= 3 && ind.green <= 1) { const n = note('volumen ×{x} con velas rojas: están vendiendo', { x: ind.volSpike.toFixed(1) }); bearW.push([0.3, n]); checks.push({ ok: false, n }); }
  else if (ind.volSpike < 0.4) { const n = note('el volumen se ha secado'); bearW.push([0.15, n]); checks.push({ ok: false, n }); }
  if (ind.fromHigh <= -50) { const n = note('está un {p} por debajo de su máximo reciente', { p: pctAbs(-ind.fromHigh) }); bearW.push([0.3, n]); checks.push({ ok: false, n }); }
  else if (ind.fromHigh >= -8 && (r == null || r < 85)) { const n = note('cerca de su máximo reciente'); bullW.push([0.05, n]); checks.push({ ok: true, n }); }
  const score = clamp(bullW.reduce((a, [w]) => a + w, 0) - bearW.reduce((a, [w]) => a + w, 0), -1, 1);
  const facts = [];
  if (r != null) facts.push(note('RSI (14): {v}', { v: Math.round(r) }));
  if (ind.ema9 != null && ind.ema21 != null) facts.push(note(ind.ema9 >= ind.ema21 ? 'medias 9/21: subiendo' : 'medias 9/21: bajando'));
  facts.push(note('volumen reciente: ×{x} lo normal', { x: ind.volSpike.toFixed(1) }));
  facts.push(note('distancia al máximo: {p}', { p: pctTxt(ind.fromHigh, Math.abs(ind.fromHigh) < 10 ? 1 : 0) }));
  if (ind.ema21 > 0) facts.push(note('sobre su media de 21: {p}', { p: pctTxt((ind.last / ind.ema21 - 1) * 100, 1) }));
  return { id: 'ind', score, veto, bullW, bearW, checks, notes: facts };
}

// ---------- Restricciones: cuándo no se compra aunque haya algo bueno ----------
// Horas en las que el propio bot pierde de forma clara (al menos 4 operaciones, saldo negativo y < 35 % de aciertos).
export function badHours(closed, tzOffsetMin = 0) {
  const by = new Map();
  for (const c of closed || []) {
    if (!Number.isFinite(c?.closedAt) || !Number.isFinite(c?.pnlSol)) continue;
    const h = new Date((c.openedAt || c.closedAt) - tzOffsetMin * 60e3).getUTCHours();
    const b = by.get(h) || { n: 0, w: 0, pnl: 0 }; b.n++; if (c.pnlSol > 0) b.w++; b.pnl += c.pnlSol; by.set(h, b);
  }
  return [...by].filter(([, b]) => b.n >= 4 && b.pnl < 0 && b.w / b.n < 0.35).map(([h]) => h).sort((a, b) => a - b);
}
export function guardrails(session, { now = Date.now(), solH1 = null, tzOffsetMin = 0, pastClosed = [] } = {}) {
  const c = session.config;
  if (c.maxLossStreak > 0 && c.streakPauseMin > 0) {
    let streak = 0, lastAt = 0;
    for (let i = session.closed.length - 1; i >= 0 && session.closed[i].pnlSol < 0; i--) { streak++; lastAt = Math.max(lastAt, session.closed[i].closedAt); }
    if (streak >= c.maxLossStreak && now - lastAt < c.streakPauseMin * 60e3) return note('{n} pérdidas seguidas: descansa {m} min antes de volver a comprar', { n: streak, m: Math.ceil((c.streakPauseMin * 60e3 - (now - lastAt)) / 60e3) });
  }
  if (c.solDropPct > 0 && Number.isFinite(solH1) && solH1 <= -c.solDropPct) return note('SOL cae {v} en una hora: con el mercado en contra no compra', { v: pctTxt(solH1, 1) });
  if (c.avoidBadHours) {
    const hours = badHours([...pastClosed, ...session.closed], tzOffsetMin);
    const h = new Date(now - tzOffsetMin * 60e3).getUTCHours();
    if (hours.includes(h)) return note('a esta hora ({h}:00) el bot pierde de forma clara: no compra', { h });
  }
  return null;
}

// Lo que tenía cada operación al entrar (para aprender después qué funciona de verdad en TUS operaciones).
export function featuresOf({ pair, smarts, trends, safety, ind, struct, debate, score }, now = Date.now()) {
  const liq = num(pair?.liquidity?.usd) || 0, mc = num(pair?.marketCap ?? pair?.fdv) || 0;
  const r = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
  return {
    liqMc: r(mc ? liq / mc : null), turn: r(struct?.data?.turn), r5: r(smarts?.data?.r5), r1: r(smarts?.data?.r1), avg: r(smarts?.data?.avg),
    accel: r(smarts?.data?.accel), h1: r(num(pair?.priceChange?.h1)), m5: r(num(pair?.priceChange?.m5)),
    ageH: r(pair?.pairCreatedAt ? (now - pair.pairCreatedAt) / 3600e3 : null), mc: r(mc),
    smarts: r(smarts?.score), trends: r(trends?.score), safety: r(safety?.score), ind: r(ind?.score), struct: r(struct?.score), debate: r(debate?.score), score: r(score),
  };
}
const FEATURE_TXT = {
  liqMc: 'liquidez / market cap', turn: 'volumen 24 h / liquidez', r5: 'compras en 5 min', r1: 'compras en 1 h', avg: 'tamaño medio de orden',
  accel: 'aceleración del volumen', h1: 'subida en 1 h', m5: 'subida en 5 min', ageH: 'edad', mc: 'market cap',
  smarts: 'nota de Dinero inteligente', trends: 'nota de Tendencias', safety: 'nota de Seguridad', ind: 'nota de Indicadores', struct: 'nota de Estructura', debate: 'nota del Debate', scout: 'nota del Buscador', bias: 'nota del Sesgo del mercado', score: 'nota final',
};
// ¿Qué separa tus operaciones ganadoras de las perdedoras? Para cada dato, compara la mitad alta con la baja.
export function learnFromTrades(closed, { min = 12 } = {}) {
  const rows = (closed || []).filter((c) => c.feat && Number.isFinite(c.pnlPct));
  if (rows.length < min) return { n: rows.length, min, findings: [] };
  const out = [];
  for (const k of Object.keys(FEATURE_TXT)) {
    const xs = rows.filter((c) => Number.isFinite(c.feat[k]));
    if (xs.length < min) continue;
    // Mitad baja y mitad alta por orden (así los empates en la mediana no dejan un grupo vacío).
    const sorted = xs.slice().sort((a, b) => a.feat[k] - b.feat[k]);
    const half = Math.floor(sorted.length / 2);
    const lo = sorted.slice(0, half), hi = sorted.slice(half);
    const med = lo.at(-1).feat[k];
    if (med === hi[0].feat[k] && sorted[0].feat[k] === sorted.at(-1).feat[k]) continue;   // todas iguales: nada que comparar
    if (hi.length < 4 || lo.length < 4) continue;
    const st = (g) => ({ n: g.length, win: g.filter((c) => c.pnlPct > 0).length / g.length, avg: g.reduce((a, c) => a + c.pnlPct, 0) / g.length });
    const H = st(hi), L = st(lo);
    out.push({ key: k, label: FEATURE_TXT[k], med, hi: H, lo: L, gap: H.avg - L.avg });
  }
  out.sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  return { n: rows.length, min, findings: out.slice(0, 5) };
}

// ---------- Aprendizaje: el bot se corrige con sus propios aciertos y errores ----------
// Prudente a propósito: con pocas operaciones casi no cambia nada (confianza = n / (n + 60)), cada señal
// mueve la nota como mucho ±0,04 y todo junto entre −0,2 y +0,15. Se puede apagar en cualquier momento.
export const LEARN_MIN = 12;
const LEARN_K = 60;
const SRC_TXT = { hot5: 'las más activas en 5 min', hot1: 'las más activas en 1 h', new: 'las recién creadas', cto: 'las que tomó la comunidad', profile: 'las que tienen perfil', boost: 'las que pagan promoción' };
// Lo reciente pesa más (vida media de 3 días: el mercado de memecoins cambia rápido) y un solo pump o rug
// no manda: cada resultado cuenta como mucho entre −60 % y +150 %.
const LEARN_HALF_LIFE = 3 * 86400e3;
const capPnl = (x) => clamp(x, -60, 150);
function wstats(g, wt) {
  let W = 0, W2 = 0, S = 0;
  for (const c of g) { const w = wt(c); W += w; W2 += w * w; S += w * capPnl(c.pnlPct); }
  const m = W > 0 ? S / W : 0;
  let V = 0;
  for (const c of g) { const w = wt(c); V += w * (capPnl(c.pnlPct) - m) ** 2; }
  return { m, v: W > 0 ? V / W : 0, neff: W2 > 0 ? (W * W) / W2 : 0, W };
}
export function learnModel(closed, { min = LEARN_MIN, now = Date.now() } = {}) {
  const wt = (c) => (Number.isFinite(c.closedAt) && c.closedAt < now ? 0.5 ** ((now - c.closedAt) / LEARN_HALF_LIFE) : 1);
  const all = (closed || []).filter((c) => c && Number.isFinite(c.pnlPct));
  // Memoria de errores: creadores que ya le hicieron perder con un stop (sirve desde la primera vez).
  const badCreators = {};
  for (const c of all) if (!c.shadow && c.creator && c.pnlPct < 0 && (c.exit === 'stop' || c.exit === 'halt')) badCreators[c.creator] = (badCreators[c.creator] || 0) + 1;
  const rows = all.filter((c) => c.feat || c.brains);
  const n = rows.length;
  // Confianza con el peso real de los datos: 100 operaciones de hace dos semanas valen menos que 100 de hoy.
  const eff = rows.reduce((a, c) => a + wt(c), 0), trust = eff / (eff + LEARN_K);
  const out = { n, eff, min, trust, signals: [], minAdj: 0, minWhy: null, src: {}, badCreators, exit: {} };
  if (n < min) return out;
  const val = (c, k) => { const v = c.brains?.[k] ?? c.feat?.[k]; return Number.isFinite(v) ? v : null; };
  const mean = (g) => wstats(g, wt).m;
  // 1) Señales: para cada cerebro y cada dato, ¿la mitad alta ganó más que la baja?
  for (const k of Object.keys(FEATURE_TXT)) {
    if (k === 'score') continue;
    const xs = rows.filter((c) => val(c, k) != null).sort((a, b) => val(a, k) - val(b, k));
    if (xs.length < min || val(xs[0], k) === val(xs.at(-1), k)) continue;
    const half = Math.floor(xs.length / 2), lo = xs.slice(0, half), hi = xs.slice(half);
    const A = wstats(hi, wt), B = wstats(lo, wt);
    const gap = A.m - B.m;
    // ¿La diferencia es grande comparada con lo que bailan los resultados? (t de Welch). Si no, es ruido.
    const se = Math.sqrt(A.v / Math.max(1, A.neff) + B.v / Math.max(1, B.neff));
    const t = se > 0 ? gap / se : (gap ? Infinity : 0);
    if (Math.abs(gap) < 2 || Math.abs(t) < 1.6) continue;
    const neff = A.W + B.W;
    const w = clamp(gap / 200, -0.04, 0.04) * (neff / (neff + LEARN_K)) * clamp(Math.abs(t) / 3, 0.5, 1);
    out.signals.push({ key: k, label: FEATURE_TXT[k], med: (val(lo.at(-1), k) + val(hi[0], k)) / 2, gap, t, w, n: xs.length });
  }
  out.signals.sort((a, b) => Math.abs(b.w) - Math.abs(a.w));
  out.signals = out.signals.slice(0, 6);
  // 2) El listón: si sus compras con la nota más justa pierden, lo sube; si ganan de sobra, lo baja un poco.
  const sc = rows.filter((c) => Number.isFinite(c.feat?.score ?? c.score)).sort((a, b) => (a.feat?.score ?? a.score) - (b.feat?.score ?? b.score));
  if (sc.length >= min) {
    const low = sc.slice(0, Math.ceil(sc.length / 3)), m = mean(low);
    if (m < 0) { out.minAdj = clamp(-m / 100, 0, 0.08) * trust; out.minWhy = { kind: 'up', avg: m }; }
    else if (m > 3 && mean(sc) > 0) { out.minAdj = -0.03 * trust; out.minWhy = { kind: 'down', avg: m }; }
  }
  // 4) Salidas: si muchas perdedoras llegaron a ir ganando, protege antes; si las que salen por tiempo pierden, sale antes.
  const pk = rows.filter((c) => Number.isFinite(c.peakPct));
  const losers = pk.filter((c) => c.pnlPct < 0);
  if (losers.length >= 8) {
    const f = losers.filter((c) => c.peakPct >= 5).length / losers.length;
    if (f >= 0.35) out.exit.armPct = 5, out.exit.armWhy = f;
  }
  const timed = rows.filter((c) => c.exit === 'time');
  if (timed.length >= 8 && mean(timed) < 0) out.exit.holdMul = 0.75, out.exit.holdWhy = mean(timed);
  // 3) De dónde salen: las fuentes que le hacen perder pesan menos.
  const bySrc = {};
  for (const c of rows) if (c.src) (bySrc[c.src] ||= []).push(c);
  for (const [k, g] of Object.entries(bySrc)) {
    if (g.length < 5) continue;
    const m = mean(g);
    if (Math.abs(m) < 2) continue;
    out.src[k] = { n: g.length, avg: m, w: clamp(m / 150, -0.08, 0.05) * (g.length / (g.length + 20)), label: SRC_TXT[k] || k };
  }
  return out;
}
// Salidas con lo aprendido (solo si aprender está encendido): nunca hace la salida más arriesgada, solo más prudente.
export function learnedExitCfg(cfg, exit) {
  if (!exit || cfg?.learn === false) return cfg;
  const out = { ...cfg };
  if (exit.armPct) out.trailArmPct = Math.min(cfg.trailArmPct, exit.armPct);
  if (exit.holdMul) out.maxHoldMin = Math.max(5, Math.round(cfg.maxHoldMin * exit.holdMul));
  return out;
}
export function learnAdjust(model, { brains = {}, feat = {}, src = null, creator = null } = {}) {
  const notes = [], parts = [];
  let adj = 0;
  if (!model) return { adj, minAdj: 0, notes, parts, trust: 0 };
  for (const g of model.signals) {
    const v = Number.isFinite(brains[g.key]) ? brains[g.key] : feat[g.key];
    if (!Number.isFinite(v)) continue;
    const d = (v > g.med ? 1 : -1) * g.w;
    if (Math.abs(d) < 0.003) continue;
    adj += d; parts.push({ key: g.key, d });
    notes.push(note(d > 0 ? 'aprendido: con {f} así le ha ido mejor' : 'aprendido: con {f} así le ha ido peor', { f: g.label }));
  }
  const sg = src && model.src[src];
  if (sg) { adj += sg.w; parts.push({ key: 'src', d: sg.w }); notes.push(note(sg.w > 0 ? 'aprendido: {f} le salen bien' : 'aprendido: {f} le salen mal', { f: sg.label })); }
  if (creator && model.badCreators[creator]) { adj -= 0.12; parts.push({ key: 'creator', d: -0.12 }); notes.push(note('aprendido: este creador ya le hizo perder')); }
  adj = clamp(adj, -0.2, 0.15);
  return { adj: Math.round(adj * 1000) / 1000, minAdj: model.minAdj, notes, parts, trust: model.trust };
}

// ---------- Rendimiento: lo que de verdad dice si el bot gana ----------
// Esperanza por operación (ya con comisiones), aciertos, ganancia y pérdida medias, factor de beneficio y
// el desglose por motivo de salida. «fiable» marca a partir de cuántas operaciones deja de ser casualidad.
export const PERF_RELIABLE = 100;
// Guardián: con una moneda abierta, si su liquidez cae este % desde que entró, vende sin esperar al stop.
export const GUARD_DROP = 40;
// Sombra: cuántos descartes sigue a la vez y cuánto tiempo como mucho.
export const SHADOW_MAX = 12;

// ---------- Sombra: ¿acertó al descartar? ----------
export function shadowStats(closed) {
  const rows = (closed || []).filter((c) => c?.shadow && Number.isFinite(c.pnlPct));
  const part = (g) => (g.length ? { n: g.length, win: g.filter((c) => c.pnlPct > 0).length / g.length, avg: g.reduce((a, c) => a + c.pnlPct, 0) / g.length } : { n: 0, win: 0, avg: 0 });
  const why = (c) => c.why || (c.vetoed ? 'veto' : 'score');
  return { all: part(rows), vetoed: part(rows.filter((c) => why(c) === 'veto')), scored: part(rows.filter((c) => why(c) === 'score')),
    full: part(rows.filter((c) => why(c) === 'full')), late: part(rows.filter((c) => why(c) === 'late')), would: part(rows.filter((c) => why(c) === 'would')) };
}
export function perfStats(closed) {
  const rows = (closed || []).filter((c) => Number.isFinite(c?.pnlPct) && Number.isFinite(c?.pnlSol));
  const n = rows.length;
  if (!n) return { n: 0, reliable: PERF_RELIABLE };
  const wins = rows.filter((c) => c.pnlSol > 0), losses = rows.filter((c) => c.pnlSol <= 0);
  const avg = (g, k) => (g.length ? g.reduce((a, c) => a + c[k], 0) / g.length : null);
  const gross = (g) => g.reduce((a, c) => a + c.pnlSol, 0);
  const byExit = {};
  for (const c of rows) { const k = c.exit || 'other'; (byExit[k] ||= { n: 0, sum: 0 }); byExit[k].n++; byExit[k].sum += c.pnlPct; }
  for (const v of Object.values(byExit)) v.avg = v.sum / v.n;
  const lossSum = -gross(losses);
  return {
    n, reliable: PERF_RELIABLE, winRate: wins.length / n,
    avgWinPct: avg(wins, 'pnlPct'), avgLossPct: avg(losses, 'pnlPct'), expPct: avg(rows, 'pnlPct'),
    netSol: gross(rows), feesSol: rows.reduce((a, c) => a + (c.feesSol || 0), 0),
    pf: lossSum > 0 ? gross(wins) / lossSum : wins.length ? Infinity : 0,
    byExit,
  };
}

// ---------- Qué cerebros aciertan ----------
// Para cada cerebro, parte las operaciones en dos mitades según la nota que dio al comprar y compara lo que
// ganaron: si sus notas altas ganan más que sus notas bajas, ese cerebro ve algo; si es al revés, despista.
export const SCORE_BRAINS = ['scout', 'safety', 'struct', 'smarts', 'trends', 'ind', 'bias', 'debate'];
export function brainScorecard(closed, { min = 12 } = {}) {
  const rows = (closed || []).filter((c) => c?.brains && Number.isFinite(c.pnlPct));
  if (rows.length < min) return { n: rows.length, min, list: [] };
  const list = [];
  for (const k of SCORE_BRAINS) {
    const xs = rows.filter((c) => Number.isFinite(c.brains[k])).sort((a, b) => a.brains[k] - b.brains[k]);
    if (xs.length < min || xs[0].brains[k] === xs.at(-1).brains[k]) continue;
    const half = Math.floor(xs.length / 2), lo = xs.slice(0, half), hi = xs.slice(half);
    const mean = (g) => g.reduce((a, c) => a + c.pnlPct, 0) / g.length;
    list.push({ key: k, n: xs.length, hi: mean(hi), lo: mean(lo), gap: mean(hi) - mean(lo) });
  }
  list.sort((a, b) => b.gap - a.gap);
  return { n: rows.length, min, list };
}

// Repaso final antes de comprar: todo lo que se ha mirado, en una lista de sí / no.
export function checklist({ pair, safety, ind, router, smarts, trends, struct }, cfg) {
  const out = [];
  const liq = num(pair?.liquidity?.usd) || 0, mc = num(pair?.marketCap ?? pair?.fdv) || 0;
  out.push({ ok: true, n: note('pasa los filtros (liquidez {l}, market cap {m})', { l: usdTxt(liq), m: usdTxt(mc) }) });
  for (const c of safety?.checks || []) out.push(c);
  for (const c of ind?.checks || []) out.push(c);
  for (const [, n] of struct?.bullW || []) out.push({ ok: true, n });
  for (const [, n] of struct?.bearW || []) out.push({ ok: false, n });
  if (smarts?.score != null) out.push({ ok: smarts.score > 0 ? true : smarts.score < 0 ? false : null, n: note('flujo de órdenes') });
  if (trends?.score != null) out.push({ ok: trends.score > 0 ? true : trends.score < 0 ? false : null, n: note('tendencia') });
  if (router) out.push({ ok: !!router.ok, n: router.ok && router.costPct != null ? note('ida y vuelta {v} (máximo {m})', { v: pctAbs(router.costPct, 1), m: pctAbs(cfg.maxCostPct) }) : router.notes?.[0] || note('ruta') });
  return out;
}

// ---------- Agente 4 · Ruta y slippage ----------
// simulateBuy viene de core.js (mismo modelo de impacto que el panel). jup: cotización de Jupiter si la hay.
export function routerAgent({ quote, sizeSol, solUsd, settings, cfg, simulateBuy, simulateSell, jup }) {
  let size = sizeSol, sim = null;
  for (let i = 0; i < 8; i++) {
    sim = simulateBuy({ solIn: size, quote, solUsd, settings: { ...settings, maxSlippagePct: 99 } });
    if (!sim || !(sim.qty > 0)) break;
    if (sim.impactPct <= cfg.maxImpactPct || size <= 0.01) break;
    size = Math.max(0.01, size * 0.7);
  }
  if (!sim || !(sim.qty > 0)) return { id: 'router', ok: false, score: null, notes: [note('sin precio para calcular la ruta')] };
  if (sim.impactPct > cfg.maxImpactPct) return { id: 'router', ok: false, score: -1, notes: [note('ni con la entrada mínima baja de {v} de impacto', { v: pctAbs(sim.impactPct, 1) })] };
  // Ida y vuelta al mismo precio: lo que se pierde solo por comisiones, coste por transacción e impacto.
  let costPct = null;
  if (simulateSell) {
    const back = simulateSell({ qty: sim.qty, quote, solUsd, settings: { ...settings, sellSlippagePct: 99 } });
    if (Number.isFinite(back?.netSol) && sim.totalDebit > 0) costPct = (1 - back.netSol / sim.totalDebit) * 100;
  }
  if (costPct != null && costPct > cfg.maxCostPct) {
    return { id: 'router', ok: false, score: -1, costPct, notes: [note('entrar y salir costaría un {v} solo en comisiones: con este tamaño no compensa', { v: pctAbs(costPct, 1) })] };
  }
  const vol = Math.abs(num(quote?.change?.m5) || 0);
  const slip = clamp(Math.ceil(sim.slipPct * 1.5 + vol / 2 + 3), 5, 25);
  const route = jup?.route || (quote?.stage === 'new' ? 'curva de lanzamiento' : quote?.dex || 'pool');
  const notes = [note('entrada de {s} SOL, impacto {i}', { s: `S:${Math.round(size * 1e4) / 1e4}`, i: pctAbs(sim.impactPct, 2) }), note('slippage máximo {v} · ruta: {r}', { v: pctAbs(slip), r: route })];
  if (costPct != null) notes.push(note('ida y vuelta: {v} en comisiones e impacto', { v: pctAbs(costPct, 1) }));
  if (size < sizeSol * 0.99) notes.unshift(note('reduce la entrada para no mover el precio'));
  if (jup?.impactPct != null && Math.abs(jup.impactPct - sim.impactPct) > 2) notes.push(note('Jupiter calcula {v} de impacto', { v: pctAbs(jup.impactPct, 1) }));
  return { id: 'router', ok: true, score: 0, sizeSol: size, slipPct: slip, impactPct: sim.impactPct, costPct, route, notes };
}

// ---------- Ejecutor: junta los votos y decide ----------
export const WEIGHTS = { smarts: 0.35, trends: 0.25, debate: 0.4 };
export function councilScore({ smarts, trends, debate }) {
  let s = 0, w = 0;
  for (const [k, a] of Object.entries({ smarts, trends, debate })) if (a && a.score != null) { s += a.score * WEIGHTS[k]; w += WEIGHTS[k]; }
  return w ? s / w : null;
}
export function decide({ smarts, trends, debate, router, bias, learn }, cfg) {
  const base = councilScore({ smarts, trends, debate });
  const score = base == null ? null : clamp(base + (learn?.adj || 0), -1, 1);
  if (debate?.veto) return { action: 'skip', score: -1, reason: debate.veto };
  if (score == null) return { action: 'skip', score, reason: note('los agentes no tienen datos suficientes') };
  // El cerebro de sesgo sube o baja el listón según el día (nunca por debajo de 0,15).
  const min = Math.max(0.15, cfg.minScore + (bias?.minAdj || 0) + (learn?.minAdj || 0));
  if (score < min) return { action: 'skip', score, reason: note('nota del consejo {s} (mínimo {m})', { s: `N:${score.toFixed(2)}`, m: `N:${min.toFixed(2)}` }) };
  if (!router?.ok) return { action: 'skip', score, reason: router?.notes?.[0] || note('sin ruta') };
  return { action: 'buy', score, reason: note('nota del consejo {s}', { s: `N:${score.toFixed(2)}` }) };
}

// ---------- Cerebro «Buscador» ----------
// Resume cómo llegó la moneda hasta aquí: de qué lista salió (actividad real o anuncio), cuántos filtros pasó
// y en qué puesto quedó entre las que los pasaron.
export function scoutAgent({ src = null, rank = 1, of = 1, seen = 0 } = {}) {
  const notes = [];
  const SRC = { hot5: 'entre las más activas de Solana en los últimos 5 min', hot1: 'entre las más activas de Solana en la última hora', new: 'recién creada', cto: 'la comunidad tomó el control tras irse el creador', profile: 'con perfil en DexScreener', boost: 'paga promoción en DexScreener' };
  if (src && SRC[src]) notes.push(note(SRC[src]));
  notes.push(note('puesto {r} de {n} que pasan los filtros (de {s} vistas)', { r: rank, n: of, s: seen }));
  // Ser la mejor de muchas vale más que ser la única que pasa.
  const score = clamp(0.5 - (rank - 1) / Math.max(1, of) * 0.6 + (src === 'hot5' ? 0.2 : src === 'hot1' ? 0.1 : src === 'boost' ? -0.15 : 0), -1, 1);
  return { id: 'scout', score, notes };
}

// ---------- Cerebro «Sesgo» (el ánimo del mercado) ----------
// No mira una moneda: mira el día. SOL, cuántas de las monedas vistas suben, y cómo le va al bot últimamente.
// Devuelve un multiplicador para el tamaño y un ajuste de la nota mínima: con viento en contra, menos y más exigente.
export function biasAgent({ solH1 = null, solH24 = null, pairs = [], closed = [] } = {}) {
  const notes = [];
  let score = 0;
  const ch = pairs.map((p) => num(p?.priceChange?.h1)).filter(Number.isFinite);
  const heat = ch.length >= 8 ? ch.filter((x) => x > 0).length / ch.length : null;
  if (heat != null) {
    notes.push(note('suben {p} de las monedas vistas en la última hora', { p: pctAbs(heat * 100, 0) }));
    score += clamp((heat - 0.5) * 1.6, -0.5, 0.5);
  }
  if (Number.isFinite(solH1)) {
    if (solH1 <= -1.5) { score -= 0.3; notes.push(note('SOL cae {v} en una hora', { v: pctTxt(solH1, 1) })); }
    else if (solH1 >= 1.5) { score += 0.15; notes.push(note('SOL sube {v} en una hora', { v: pctTxt(solH1, 1) })); }
  }
  if (Number.isFinite(solH24) && solH24 <= -6) { score -= 0.2; notes.push(note('SOL cae {v} en 24 h', { v: pctTxt(solH24, 1) })); }
  const last = closed.slice(-5);
  if (last.length >= 3) {
    const wins = last.filter((c) => c.pnlSol > 0).length;
    if (wins === 0) { score -= 0.25; notes.push(note('sus últimas {n} operaciones perdieron', { n: last.length })); }
    else if (wins >= last.length - 1) { score += 0.1; notes.push(note('{w} de sus últimas {n} operaciones ganaron', { w: wins, n: last.length })); }
  }
  score = clamp(score, -1, 1);
  if (!notes.length) notes.push(note('sin señales claras del mercado: tamaño y listón normales'));
  const mult = Math.round(clamp(1 + score * 0.5, 0.5, 1.25) * 100) / 100;
  const minAdj = Math.round(clamp(-score * 0.1, -0.05, 0.1) * 100) / 100;
  if (mult < 1) notes.push(note('entra con {p} del tamaño normal y exige más nota', { p: pctAbs(mult * 100, 0) }));
  else if (mult > 1) notes.push(note('mercado a favor: entra con {p} del tamaño normal', { p: pctAbs(mult * 100, 0) }));
  return { id: 'bias', score, mult, minAdj, heat, notes };
}

// ---------- Cerebro «Tamaño» (cuánto comprar) ----------
// El % del saldo que elegiste es el MÁXIMO por entrada. Este cerebro decide cuánto de ese máximo usar según:
// convicción (nota de los demás), urgencia (si se está moviendo ya), ánimo del mercado y lo que aguanta la liquidez.
export function sizerAgent({ session, score = 0, pair = null, bias = null, solUsd = null } = {}) {
  const c = session.config, notes = [];
  const max = (c.budgetSol * c.sizePct) / 100;
  const conv = clamp(0.55 + (score - c.minScore) / Math.max(0.05, 1 - c.minScore) * 0.9, 0.5, 1.1);
  const m5 = num(pair?.priceChange?.m5), h1 = num(pair?.priceChange?.h1);
  let urg = 1;
  if (Number.isFinite(m5) && Number.isFinite(h1) && m5 > 3 && m5 < 20 && h1 > 0) { urg = 1.1; notes.push(note('se está moviendo ahora (+{v} en 5 min): más urgencia', { v: pctAbs(m5, 1) })); }
  else if (Number.isFinite(m5) && Math.abs(m5) < 0.5) { urg = 0.85; notes.push(note('quieta en los últimos 5 min: sin prisa, entra con menos')); }
  const bm = Math.min(1, bias?.mult ?? 1);
  const f = clamp(conv * urg * bm, 0.3, 1);
  let size = max * f;
  notes.unshift(note('usa {p} de tu entrada máxima ({m} SOL): convicción {c}, urgencia {u}, mercado {k}', { p: pctAbs(f * 100, 0), m: `S:${max}`, c: pctAbs(conv * 100, 0), u: pctAbs(urg * 100, 0), k: pctAbs(bm * 100, 0) }));
  const liqSol = Number.isFinite(num(pair?.liquidity?.usd)) && solUsd ? num(pair.liquidity.usd) / solUsd : null;
  if (liqSol && size > liqSol * 0.01) { size = liqSol * 0.01; notes.push(note('limitada al 1 % de la liquidez ({l} SOL)', { l: `S:${size}` })); }
  size = Math.min(session.balance, Math.max(0.01, Math.floor(size * 1e4) / 1e4));
  return { id: 'size', score: clamp((f - 0.65) * 2, -1, 1), sizeSol: size, notes };
}

// Tamaño de la siguiente entrada: % del saldo de la sesión, nunca más de lo que queda.
export function entrySize(session) {
  const eq = session.config.budgetSol;
  return Math.min(session.balance, Math.max(0.01, (eq * session.config.sizePct) / 100));
}

// ---------- Gestión de cada posición abierta ----------
// pos: { entryPrice, peak, openedAt }. Devuelve el motivo de salida o null.
export function exitReason(pos, price, cfg, now = Date.now()) {
  if (!(price > 0) || !(pos?.entryPrice > 0)) return null;
  const ch = (price / pos.entryPrice - 1) * 100;
  const peak = Math.max(pos.peak || pos.entryPrice, price);
  const fromPeak = (price / peak - 1) * 100;
  const peakCh = (peak / pos.entryPrice - 1) * 100;
  if (ch <= -cfg.stopPct + 1e-9) return { id: 'stop', ch };
  if (ch >= cfg.tpPct - 1e-9) return { id: 'tp', ch };
  if (peakCh >= cfg.trailArmPct && fromPeak <= -cfg.trailPct) return { id: 'trail', ch };
  // Una ganadora no se convierte en perdedora: si llegó a cubrir de sobra las comisiones y vuelve a
  // ese punto, sale ahí (en ritmos rápidos el stop que sigue al precio quedaría por debajo del coste).
  const be = pos.costSol > 0 && pos.rtCostSol > 0 ? (pos.rtCostSol / pos.costSol) * 100 + 0.3 : null;
  if (be != null && peakCh >= cfg.trailArmPct && peakCh >= be + 1.5 && ch <= be) return { id: 'trail', ch };
  if (now - pos.openedAt > cfg.maxHoldMin * 60e3 && ch < Math.min(5, cfg.tpPct / 3)) return { id: 'time', ch };
  return null;
}
export const EXIT_TEXT = {
  stop: 'stop duro ({v})', tp: 'objetivo cumplido ({v})', trail: 'el precio se dio la vuelta desde el máximo ({v})',
  time: 'no se movió en {m} min ({v})', halt: 'sesión parada ({v})', manual: 'cerrada a mano ({v})',
  guard: 'el guardián vio desplomarse la liquidez: sale antes de que la vacíen ({v})',
};

// Valor de la sesión: saldo libre + lo que darían las abiertas si se vendieran ahora (valueSol[k], en SOL).
export function sessionEquity(session, valueSol = {}) {
  let v = session.balance;
  for (const [k, p] of Object.entries(session.positions)) v += Number.isFinite(valueSol[k]) ? valueSol[k] : (p.valueSol ?? p.costSol);
  return v;
}

// Pérdida máxima de la sesión: si se pasa, el bot se para (y no vuelve a arrancar solo).
export function lossHit(session, equity) {
  return (equity / session.config.budgetSol - 1) * 100 <= -session.config.maxLossPct;
}

// ---------- Registro ----------
export function pushLog(session, entry, now = Date.now()) {
  // Avisos repetidos seguidos («ninguna pasó los filtros»…) se juntan en una fila: en ritmo Rápido
  // llenarían el registro en minutos y echarían fuera las decisiones que importan.
  // Busca el mismo aviso unas filas atrás (los descartes de en medio no cuentan), siempre que desde entonces
  // no haya pasado nada importante (compra, venta, freno…); si está, se sube al final como una sola fila.
  if (entry.kind === 'info' && !entry.symbol) {
    for (let i = session.log.length - 1, n = 0; i >= 0 && n < 40; i--, n++) {
      const l = session.log[i];
      if (['buy', 'sell', 'halt', 'start', 'stop', 'recap'].includes(l.kind)) break;
      if (l.kind === 'info' && !l.symbol && l.reason?.t === entry.reason?.t) {
        session.log.splice(i, 1);
        session.log.push({ ...l, at: now, times: (l.times || 1) + 1, reason: entry.reason });
        return;
      }
    }
  }
  session.log.push({ at: now, ...entry });
  if (session.log.length > LOG_MAX) session.log.splice(0, session.log.length - LOG_MAX);
}

// ---------- Resumen de 12 horas ----------
export function makeRecap(session, from, to) {
  const closed = session.closed.filter((c) => c.closedAt >= from && c.closedAt < to);
  const pnl = closed.reduce((s, c) => s + c.pnlSol, 0);
  const wins = closed.filter((c) => c.pnlSol > 0).length;
  const reasons = new Map();
  session.log.filter((l) => l.at >= from && l.at < to && l.kind === 'skip' && l.reason).forEach((l) => {
    const r = reasons.get(l.reason.t) || { t: l.reason.t, v: l.reason.v, n: 0 };
    r.n++; reasons.set(l.reason.t, r);
  });
  const topSkips = [...reasons.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  const exits = {};
  closed.forEach((c) => { exits[c.exit] = (exits[c.exit] || 0) + 1; });
  const best = closed.slice().sort((a, b) => b.pnlPct - a.pnlPct)[0] || null;
  const worst = closed.slice().sort((a, b) => a.pnlPct - b.pnlPct)[0] || null;
  const scanned = session.log.filter((l) => l.at >= from && l.at < to && (l.kind === 'skip' || l.kind === 'buy')).length;
  return {
    from, to, trades: closed.length, wins, losses: closed.length - wins, pnlSol: pnl,
    winRate: closed.length ? wins / closed.length : null, best: best && { symbol: best.symbol, pnlPct: best.pnlPct },
    worst: worst && { symbol: worst.symbol, pnlPct: worst.pnlPct }, exits, topSkips, scanned,
    balance: session.balance, open: Object.keys(session.positions).length,
  };
}

// ---------- Fase 5 · Copiloto con dinero real ----------
// El bot no firma ni toca ninguna wallet: cuando decide comprar o vender en la simulación, te avisa con
// tamaño, slippage y stop para que lo hagas tú en Padre (con una wallet aparte y poco saldo).
// Se desbloquea solo cuando la simulación ha demostrado algo: suficientes operaciones y resultado positivo tras comisiones.
export const COPILOT_UNLOCK = { trades: 20, netSol: 0 };
export const COPILOT_DEFAULTS = { on: false, maxSol: 0.1, maxPerDay: 5, ttlMin: 3 };

export function cleanCopilot(c = {}) {
  const n = (v, d, a, b) => { const x = Number(v); return Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : d; };
  return {
    on: c.on === true,
    maxSol: n(c.maxSol, COPILOT_DEFAULTS.maxSol, 0.01, 5),
    maxPerDay: Math.round(n(c.maxPerDay, COPILOT_DEFAULTS.maxPerDay, 1, 30)),
    ttlMin: Math.round(n(c.ttlMin, COPILOT_DEFAULTS.ttlMin, 1, 15)),
  };
}

// Todas las operaciones simuladas cerradas (sesión actual y anteriores guardadas).
export function copilotGate(store) {
  const s = store?.session;
  // El entrenamiento no cuenta: compra a propósito cosas peores para aprender.
  const past = (store?.past || []).filter((p) => !p.training);
  let trades = past.reduce((a, p) => a + (p.trades || 0), 0);
  let net = past.reduce((a, p) => a + ((p.balance ?? p.budgetSol) - p.budgetSol), 0);
  if (s && !s.config?.training) {
    trades += s.closed.length;
    net += s.closed.reduce((a, c) => a + c.pnlSol, 0);
  }
  const ok = trades >= COPILOT_UNLOCK.trades && net > COPILOT_UNLOCK.netSol;
  return { ok, trades, net, need: Math.max(0, COPILOT_UNLOCK.trades - trades) };
}

// Señales enviadas hoy (para el límite diario).
export function signalsToday(signals, now = Date.now()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  return (signals || []).filter((x) => x.kind === 'buy' && x.at >= d.getTime()).length;
}
