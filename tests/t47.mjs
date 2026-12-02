// Seguridad (RugCheck), indicadores, restricciones y repaso del bot: lógica pura.
import { structureAgent, learnFromTrades, featuresOf, exitReason, applyPace, safetyAgent, indicators, indicatorAgent, rsi, ema, guardrails, badHours, checklist, filterPair, cleanConfig, debateAgent, decide, freshSession, BOT_DEFAULTS } from '../Fogueo/lib/bot.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); };
const R = (name, level = 'warn', value = '') => ({ name, level, value });

// --- Seguridad
let s = safetyAgent(null, { need: true });
ok(s.veto && s.score === -1, 'sin informe y exigiéndolo: veta');
s = safetyAgent(null, { need: false });
ok(!s.veto && s.score === null, 'sin informe y sin exigirlo: no opina');
s = safetyAgent({ risks: [], score_normalised: 1, lpLockedPct: 100 });
ok(!s.veto && s.score > 0 && s.checks.filter((c) => c.ok).length >= 3, 'limpia: a favor, con autoridades y liquidez en verde');
for (const [n, lvl] of [['Mint Authority still enabled', 'danger'], ['Freeze Authority still enabled', 'danger'], ['Creator history of rugged tokens', 'danger'], ['Low Liquidity', 'danger'], ['Token-2022 transfer fee enabled', 'warn'], ['Permanent Delegate', 'danger']]) {
  ok(!!safetyAgent({ risks: [R(n, lvl)], score_normalised: 10, lpLockedPct: 100 }).veto, `veta: ${n}`);
}
ok(!!safetyAgent({ risks: [R('Single holder ownership', 'danger', '50.92%')], score_normalised: 43 }).veto, 'una wallet con el 51 %: veta');
s = safetyAgent({ risks: [R('Single holder ownership', 'warn', '20.23%')], score_normalised: 29, lpLockedPct: 99.9 });
ok(!s.veto && s.bearW.length >= 1, 'una wallet con el 20 %: en contra, sin veto');
ok(!!safetyAgent({ risks: [], score_normalised: 80, lpLockedPct: 100 }).veto, 'riesgo 80/100: veta');
s = safetyAgent({ risks: [R('Mutable metadata')], score_normalised: 7, lpLockedPct: 22 });
ok(!s.veto && s.bearW.some(([, n]) => /bloqueada/.test(n.t)), 'liquidez poco bloqueada: en contra');
s = safetyAgent({ risks: [R('Algo nuevo raro', 'danger')], score_normalised: 10 });
ok(!s.veto && s.bearW[0][0] === 0.3, 'riesgo desconocido «danger»: pesa en contra sin vetar');
ok(safetyAgent({ risks: [R('Mint Authority still enabled', 'danger'), R('Mint Authority still enabled', 'danger')] }).checks.filter((c) => !c.ok).length === 1, 'riesgos repetidos no se cuentan dos veces');

// --- Historial del creador (rug de manual) y reparto de holders
const { creatorHistory, creatorLevel } = await import('../Fogueo/lib/creator.js');
const NOWC = Date.UTC(2026, 10, 26, 12);
const mk2 = (mc, hoursAgo, i) => ({ mint: 'M' + i, marketCap: mc, createdAt: new Date(NOWC - hoursAgo * 3600e3).toISOString() });
const serial = creatorHistory({ creator: 'C1', creatorTokens: [mk2(3000, 30, 1), mk2(2500, 50, 2), mk2(4000, 70, 3), mk2(1800, 90, 4), mk2(6000, 120, 5), mk2(2e6, 200, 6), mk2(5000, 2, 7)] }, 'THIS', NOWC);
ok(serial.total === 7 && serial.dead === 5 && serial.alive === 1 && serial.young === 1 && creatorLevel(serial) === 'bad', 'cuenta bien: 5 muertas, 1 viva, 1 recién sacada (esa no cuenta como muerta)');
ok(creatorHistory({ creatorTokens: [mk2(3000, 30, 'THIS')] }, 'MTHIS', NOWC).total === 0, 'la propia moneda no cuenta en su historial');
ok(creatorLevel(creatorHistory({ creatorTokens: [mk2(3000, 30, 1), mk2(3000, 40, 2)] }, 'X', NOWC)) === 'warn', 'dos muertas: cuidado');
ok(creatorLevel(creatorHistory({ creatorTokens: [] }, 'X', NOWC)) === 'ok' && creatorHistory(null, 'X') === null, 'sin historial: bien; sin informe: sin dato');
const sSerial = safetyAgent({ risks: [], score_normalised: 5, lpLockedPct: 100, creatorHist: serial });
ok(!!sSerial.veto && /rug de manual/.test(sSerial.veto.t), 'el bot veta a un creador que ya dejó morir 5 monedas');
const sTop = safetyAgent({ risks: [], score_normalised: 5, lpLockedPct: 100, top10Pct: 85 });
ok(!!sTop.veto, 'las 10 mayores con el 85 %: veta');
const sIns = safetyAgent({ risks: [], score_normalised: 5, lpLockedPct: 100, insiders: 20, holders: 40 });
ok(!sIns.veto && sIns.bearW.length >= 2, 'muchos insiders y pocos holders: en contra, sin vetar');
const { screenToken } = await import('../Fogueo/lib/screen.js');
const sc = screenToken({ top10: 20, creator: serial });
ok(sc.checks.some((c) => c.id === 'devDead' && c.level === 'bad') && sc.verdict === 'avoid', 'el panel de Padre marca «Monedas muertas del dev» y dice Evitar');

// --- Cerebros nuevos: buscador, sesgo y tamaño
const { scoutAgent, biasAgent, sizerAgent } = await import('../Fogueo/lib/bot.js');
ok(scoutAgent({ src: 'hot5', rank: 1, of: 10, seen: 80 }).score > scoutAgent({ src: 'boost', rank: 1, of: 10, seen: 80 }).score, 'buscador: actividad real puntúa más que un anuncio pagado');
ok(scoutAgent({ rank: 1, of: 10 }).score > scoutAgent({ rank: 4, of: 10 }).score, 'buscador: la primera de la lista puntúa más que la cuarta');
const mkH = (h1) => ({ priceChange: { h1 } });
const cold = biasAgent({ solH1: -2, pairs: Array.from({ length: 10 }, (_, i) => mkH(i < 2 ? 5 : -5)), closed: [{ pnlSol: -1 }, { pnlSol: -1 }, { pnlSol: -1 }] });
const warm = biasAgent({ solH1: 2, pairs: Array.from({ length: 10 }, (_, i) => mkH(i < 8 ? 5 : -5)), closed: [] });
ok(cold.mult < 1 && cold.minAdj > 0 && warm.mult >= 1 && warm.minAdj <= 0, `sesgo: mercado frío reduce tamaño (${cold.mult}) y sube el listón (+${cold.minAdj}); caliente no recorta (${warm.mult})`);
const sesZ = { config: { budgetSol: 1, sizePct: 20, minScore: 0.3 }, balance: 1 };
const big = sizerAgent({ session: sesZ, score: 0.9, pair: { priceChange: { m5: 5, h1: 10 }, liquidity: { usd: 1e6 } }, bias: warm, solUsd: 140 });
const small = sizerAgent({ session: sesZ, score: 0.31, pair: { priceChange: { m5: 0.1, h1: 1 }, liquidity: { usd: 1e6 } }, bias: cold, solUsd: 140 });
ok(big.sizeSol <= 0.2 + 1e-9 && big.sizeSol > small.sizeSol && small.sizeSol >= 0.01, `tamaño: nunca pasa tu % máximo (${big.sizeSol} ≤ 0.2) y con poca convicción y mercado frío entra con menos (${small.sizeSol})`);

ok(sizerAgent({ session: sesZ, score: 0.9, pair: { liquidity: { usd: 3000 } }, solUsd: 100 }).sizeSol <= 0.3 + 1e-9 && sizerAgent({ session: sesZ, score: 0.9, pair: { liquidity: { usd: 3000 } }, solUsd: 100 }).sizeSol >= 0.01, 'tamaño: con 30 SOL de liquidez no pasa de 0,3 SOL');
ok(sizerAgent({ session: { ...sesZ, balance: 0.05 }, score: 0.9, solUsd: 100 }).sizeSol <= 0.05, 'tamaño: nunca más de lo que queda de saldo');

// --- Indicadores
ok(rsi([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]) === 100, 'RSI de una subida limpia = 100');
ok(rsi([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]) === 50, 'RSI plano = 50');
ok(rsi([1, 2, 3]) === null, 'RSI sin datos suficientes = null');
ok(Math.abs(ema([2, 2, 2, 2], 3) - 2) < 1e-12, 'EMA de constante = constante');
const T0 = 1.7e9;
const mk = (closes, vols) => closes.map((c, i) => [T0 + i * 60, i ? closes[i - 1] : c, Math.max(c, i ? closes[i - 1] : c) * 1.01, Math.min(c, i ? closes[i - 1] : c) * 0.99, c, vols ? vols[i] : 100]);
ok(indicators(mk([1, 2, 3])) === null, 'pocas velas: sin indicadores');
const up = mk(Array.from({ length: 60 }, (_, i) => 1 + i * 0.01 + (i % 2 === 0 ? -0.03 : 0)), Array.from({ length: 60 }, (_, i) => (i >= 55 ? 500 : 100)));
const iu = indicators(up.slice().reverse());   // GeckoTerminal las da de nueva a vieja
ok(iu && iu.ema9 > iu.ema21 && iu.volSpike >= 4.9 && iu.green >= 3, 'subida con pico de volumen: medias y volumen bien leídos (aunque vengan al revés)');
let a = indicatorAgent(iu);
ok(a.score > 0 && a.bullW.some(([, n]) => /volumen/.test(n.t)), 'subida con volumen: a favor');
const dump = mk(Array.from({ length: 60 }, (_, i) => (i < 40 ? 1 + i * 0.05 : 3 - (i - 40) * 0.09)), Array.from({ length: 60 }, (_, i) => (i >= 55 ? 600 : 100)));
a = indicatorAgent(indicators(dump));
ok(a.score < 0 && a.bearW.some(([, n]) => /máximo/.test(n.t)) && a.bearW.some(([, n]) => /rojas/.test(n.t)), 'desplome con volumen rojo: en contra');
ok(indicatorAgent(null).score === null, 'sin velas: no opina');
ok(indicators([[1, 'x', 2, 3, 4, 5], ...mk(Array(30).fill(1))]).n === 30, 'filas rotas se ignoran');

// --- Debate con seguridad e indicadores
const pair = { chainId: 'solana', baseToken: { address: 'A', symbol: 'A' }, priceUsd: '0.001', liquidity: { usd: 80000 }, marketCap: 500000, txns: { h1: { buys: 30, sells: 5 } }, volume: { h1: 50000 }, pairCreatedAt: Date.now() - 3600e3, info: { socials: [{}] } };
const veto = debateAgent(pair, { safety: safetyAgent({ risks: [R('Freeze Authority still enabled', 'danger')] }) });
ok(veto.veto && decide({ smarts: { score: 1 }, trends: { score: 1 }, debate: veto, router: { ok: true } }, cleanConfig()).action === 'skip', 'el veto de seguridad para la compra aunque el resto sea perfecto');

// --- Filtros nuevos
const cfg = cleanConfig();
ok(filterPair(pair, cfg).some((n) => /operaciones/.test(n.t)), 'pocas operaciones en 1 h: se salta');
ok(filterPair({ ...pair, txns: { h1: { buys: 60, sells: 20 } } }, cfg).length === 0, 'con operaciones suficientes pasa');
ok(filterPair({ ...pair, priceUsd: null, txns: { h1: { buys: 60, sells: 20 } } }, cfg).some((n) => /precio/.test(n.t)), 'sin precio: se salta');
ok(cleanConfig({ maxLossStreak: 99, solDropPct: -3, filters: { minTxnsH1: -1 } }).maxLossStreak === 10 && cleanConfig({ solDropPct: -3 }).solDropPct === 0 && cleanConfig({ filters: { minTxnsH1: -1 } }).filters.minTxnsH1 === 0, 'restricciones acotadas');
ok(cleanConfig({}).filters.needSafety === true && cleanConfig({ filters: { needSafety: false } }).filters.needSafety === false, 'exigir seguridad: sí por defecto, se puede quitar');

// --- Restricciones
const now = Date.UTC(2026, 10, 25, 15, 0);
const ses = freshSession({}, now - 5 * 3600e3);
ses.closed = [1, 2, 3].map((i) => ({ pnlSol: -0.1, closedAt: now - (10 - i) * 60e3, openedAt: now - 3600e3 }));
ok(/pérdidas seguidas/.test(guardrails(ses, { now })?.t || ''), '3 pérdidas seguidas: descansa');
ok(guardrails(ses, { now: now + 31 * 60e3 }) === null, 'pasado el descanso, vuelve');
ses.closed.push({ pnlSol: 0.2, closedAt: now - 60e3, openedAt: now - 3600e3 });
ok(guardrails(ses, { now }) === null, 'una ganancia corta la racha');
ok(/SOL cae/.test(guardrails(ses, { now, solH1: -4 })?.t || '') && guardrails(ses, { now, solH1: -2 }) === null, 'SOL −4 % en 1 h: no compra; −2 %: sí');
const h15 = (d) => ({ openedAt: Date.UTC(2026, 10, 20 + d, 15, 10), closedAt: Date.UTC(2026, 10, 20 + d, 15, 30), pnlSol: d === 0 ? 0.05 : -0.1 });
const hist = [0, 1, 2, 3, 4].map(h15);
ok(badHours(hist).join() === '15', 'hora mala detectada (15 h, 1 de 5 ganadas)');
ok(badHours(hist, -60).join() === '16', 'con el huso de Madrid es la hora local (16 h)');
ok(badHours(hist.slice(0, 3)).length === 0, 'con menos de 4 operaciones no se juzga');
const ses2 = freshSession({}, now - 3600e3);
ok(/a esta hora/.test(guardrails(ses2, { now, pastClosed: hist })?.t || ''), 'en la hora mala no compra');
ok(guardrails({ ...ses2, config: { ...ses2.config, avoidBadHours: false } }, { now, pastClosed: hist }) === null, 'se puede desactivar');

// --- Una ganadora no se convierte en perdedora (ritmo Rápido: el stop que sigue al precio quedaría bajo el coste)
const fastCfg = applyPace(cleanConfig({}), 'fast');
const pz = { entryPrice: 1, openedAt: Date.now(), costSol: 0.03, rtCostSol: 0.00075 };   // 2,5 % de ida y vuelta
ok(exitReason({ ...pz, peak: 1.07 }, 1.024, fastCfg)?.id === 'trail', 'subió +7 % y vuelve a +2,4 %: sale antes de perder (comisiones 2,5 %)');
ok(exitReason({ ...pz, peak: 1.07 }, 1.03, fastCfg) === null, 'si sigue por encima del coste, aguanta');
ok(exitReason({ ...pz, peak: 1.03 }, 1.02, fastCfg) === null, 'sin haber cubierto de sobra el coste, no actúa (manda el stop normal)');
ok(exitReason({ entryPrice: 1, openedAt: Date.now(), peak: 1.07 }, 1.024, fastCfg) === null, 'posiciones antiguas sin dato de coste: igual que antes');

// --- Estructura del mercado
const NOWS = Date.now();
const base = { liquidity: { usd: 100000 }, pairCreatedAt: NOWS - 5 * 3600e3, priceChange: { m5: 1, h1: 10, h6: 30, h24: 60 } };
const healthy = structureAgent({ ...base, volume: { h1: 60000, h6: 200000, h24: 500000 }, txns: { m5: { buys: 60, sells: 30 }, h1: { buys: 400, sells: 250 }, h6: { buys: 2000, sells: 1500 } } }, { now: NOWS });
ok(healthy.score > 0 && healthy.bullW.some(([, n]) => /dura/.test(n.t)), 'presión compradora que dura en 5 min, 1 h y 6 h: a favor');
const wash = structureAgent({ ...base, volume: { h1: 900000, h6: 4e6, h24: 9e6 }, txns: { m5: { buys: 60, sells: 50 }, h1: { buys: 400, sells: 390 } } }, { now: NOWS });
ok(wash.bearW.some(([, n]) => /falso/.test(n.t)), 'mueve 90 veces su liquidez en un día: volumen falso');
const dist = structureAgent({ ...base, priceChange: { m5: -3, h1: -12, h6: -20, h24: 800 }, volume: { h1: 50000, h6: 300000, h24: 600000 }, txns: { m5: { buys: 30, sells: 50 }, h1: { buys: 200, sells: 300 } } }, { now: NOWS });
ok(dist.score < 0 && dist.bearW.some(([, n]) => /vendiendo/.test(n.t)), 'subió +800 % en 24 h y ahora cae: están repartiendo');
const baby = structureAgent({ ...base, pairCreatedAt: NOWS - 12 * 60e3, volume: { h24: 100000 } }, { now: NOWS });
ok(baby.bearW.some(([, n]) => /30 min/.test(n.t)), 'menos de 30 min de vida: avisa');
ok(structureAgent({}, { now: NOWS }).score === 0, 'sin datos: no opina');
const dip = structureAgent({ ...base, priceChange: { m5: -3, h1: 6, h6: 40, h24: 70 }, volume: { h24: 300000 } }, { now: NOWS });
ok(dip.bullW.some(([, n]) => /respira/.test(n.t)), 'respiro dentro de una subida: mejor entrada');

// --- Indicadores pensados para memecoins: un RSI alto en subida no es malo; lo malo es entrar muy estirado
const trendUp = indicatorAgent({ n: 60, rsi: 88, ema9: 1.1, ema21: 1.05, last: 1.12, fromHigh: -1, volSpike: 1.2, green: 3 });
ok(!trendUp.bearW.some(([, n]) => /RSI/.test(n.t)), 'RSI 88 con el precio cerca de su media: no penaliza');
const stretched = indicatorAgent({ n: 60, rsi: 95, ema9: 1.3, ema21: 1.0, last: 1.6, fromHigh: -1, volSpike: 1.2, green: 3 });
ok(stretched.score < trendUp.score && stretched.bearW.some(([, n]) => /estirada/.test(n.t)), '60 % por encima de su media: perseguir, en contra');
const pull = indicatorAgent({ n: 60, rsi: 52, ema9: 1.06, ema21: 1.0, last: 1.01, fromHigh: -10, volSpike: 1, green: 2 });
ok(pull.bullW.some(([, n]) => /media dentro de la subida/.test(n.t)), 'vuelve a su media en plena subida: la mejor entrada');

// --- Aprender de tus operaciones
const fake = Array.from({ length: 30 }, (_, i) => ({ pnlPct: i % 2 ? 12 : -8, feat: { r5: i % 2 ? 0.7 : 0.45, ageH: 3 } }));
const L = learnFromTrades(fake);
ok(L.findings[0]?.key === 'r5' && L.findings[0].hi.avg > 0 && L.findings[0].lo.avg < 0, 'descubre qué dato separa ganadoras de perdedoras (aquí: compras en 5 min)');
ok(learnFromTrades(fake.slice(0, 5)).findings.length === 0, 'con pocas operaciones no saca conclusiones');
const ft = featuresOf({ pair: { liquidity: { usd: 1e5 }, marketCap: 1e6, priceChange: { h1: 10 } }, smarts: { score: 0.5, data: { r5: 0.6 } }, score: 0.4 });
ok(ft.liqMc === 0.1 && ft.r5 === 0.6 && ft.score === 0.4 && JSON.stringify(ft).length < 600, 'lo que se guarda de cada entrada es poco y útil');

// --- Repaso
const ck = checklist({ pair, safety: safetyAgent({ risks: [], score_normalised: 1, lpLockedPct: 100 }), ind: indicatorAgent(iu), router: { ok: true, costPct: 6.2 }, smarts: { score: 0.4 }, trends: { score: -0.1 } }, cfg);
ok(ck.length >= 7 && ck.some((c) => c.ok === false) && ck.some((c) => c.ok === true), 'el repaso junta todo en sí / no');
ok(JSON.stringify(ck).length < 4000, 'el repaso ocupa poco en el registro');
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
