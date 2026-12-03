// Rendimiento y «qué cerebros aciertan»: las cuentas que enseña la columna lateral del bot.
import { perfStats, brainScorecard, PERF_RELIABLE, learnModel, learnAdjust, decide, LEARN_MIN, cleanConfig, filterPair, BOT_DEFAULTS, learnedExitCfg, trainConfig, paceTimes } from '../Fogueo/lib/bot.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

ok(perfStats([]).n === 0 && perfStats(null).n === 0, 'sin operaciones: n = 0 y no revienta');
const rows = [
  { pnlPct: 20, pnlSol: 0.02, exit: 'tp', feesSol: 0.001 }, { pnlPct: -8, pnlSol: -0.008, exit: 'stop', feesSol: 0.001 },
  { pnlPct: -8, pnlSol: -0.008, exit: 'stop', feesSol: 0.001 }, { pnlPct: 6, pnlSol: 0.006, exit: 'trail', feesSol: 0.001 },
  { pnlPct: NaN, pnlSol: 1 }, { pnlPct: -1, pnlSol: -0.001, exit: 'time' },
];
const P = perfStats(rows);
ok(P.n === 5, 'ignora filas sin números');
ok(near(P.winRate, 0.4), 'aciertos 40 %');
ok(near(P.expPct, (20 - 8 - 8 + 6 - 1) / 5), 'esperanza = media de % por operación');
ok(near(P.avgWinPct, 13) && near(P.avgLossPct, -17 / 3), 'medias si gana / si pierde');
ok(near(P.netSol, 0.009) && near(P.feesSol, 0.004), 'neto y comisiones');
ok(near(P.pf, 0.026 / 0.017), 'factor de beneficio');
ok(P.byExit.stop.n === 2 && near(P.byExit.stop.avg, -8) && P.byExit.tp.n === 1 && P.byExit.time.n === 1, 'desglose por salida');
ok(perfStats([{ pnlPct: 5, pnlSol: 0.01 }]).pf === Infinity && perfStats([{ pnlPct: 5, pnlSol: 0.01 }]).byExit.other.n === 1, 'solo ganadoras: factor infinito, salida desconocida = «other»');
ok(PERF_RELIABLE === 100, 'muestra fiable a partir de 100');

// Cerebros: «safety» predice (nota alta → gana), «trends» al revés, «ind» siempre igual (no se compara).
const mk = (i) => ({ pnlPct: i % 2 ? 10 : -5, brains: { safety: i % 2 ? 0.8 : -0.2, trends: i % 2 ? -0.3 : 0.6, ind: 0.1 } });
const few = brainScorecard(Array.from({ length: 5 }, (_, i) => mk(i)));
ok(few.n === 5 && few.list.length === 0, 'con pocas operaciones no saca conclusiones');
const B = brainScorecard(Array.from({ length: 20 }, (_, i) => mk(i)).concat([{ pnlPct: 1 }]));
ok(B.n === 20, 'solo cuenta las que tienen notas');
ok(B.list[0].key === 'safety' && B.list[0].gap > 0, 'el que acierta sale primero y en positivo');
ok(B.list.at(-1).key === 'trends' && B.list.at(-1).gap < 0, 'el que despista sale último y en negativo');
ok(!B.list.some((b) => b.key === 'ind'), 'un cerebro que siempre da la misma nota no se compara');

// --- Aprendizaje ---
const few2 = learnModel(Array.from({ length: 5 }, (_, i) => mk(i)));
ok(few2.n === 5 && few2.signals.length === 0 && few2.minAdj === 0, 'aprendizaje: con menos de 12 no cambia nada');
const hist = Array.from({ length: 40 }, (_, i) => ({ ...mk(i), feat: { liqMc: i % 2 ? 0.3 : 0.05, score: i % 2 ? 0.6 : 0.32 }, src: i % 4 === 0 ? 'boost' : 'hot5', exit: i % 2 ? 'tp' : 'stop' }));
hist.push({ pnlPct: -7, pnlSol: -0.007, exit: 'stop', creator: 'BADDEV' });
const M = learnModel(hist);
ok(M.n === 40 && near(M.trust, 40 / 100), 'confianza = n / (n + 60)');
const sig = (k) => M.signals.find((x) => x.key === k);
ok(sig('safety')?.w > 0 && sig('trends')?.w < 0 && sig('liqMc')?.w > 0, 'aprende: Seguridad alta y liquidez alta ganan; Tendencias alta pierde');
ok(M.signals.every((x) => Math.abs(x.w) <= 0.04), 'ninguna señal pasa de ±0,04');
ok(M.minAdj > 0 && M.minAdj <= 0.08 && M.minWhy.kind === 'up', 'sube el listón: sus compras con nota justa pierden');
ok(M.src.boost?.w < 0, 'las promocionadas pesan menos (pierden)');
ok(M.badCreators.BADDEV === 1, 'memoria: recuerda al creador que le hizo perder con un stop');
const good = learnAdjust(M, { brains: { safety: 0.9, trends: -0.4 }, feat: { liqMc: 0.4 }, src: 'hot5' });
const bad = learnAdjust(M, { brains: { safety: -0.5, trends: 0.7 }, feat: { liqMc: 0.01 }, src: 'boost', creator: 'BADDEV' });
ok(good.adj > 0 && bad.adj < 0 && good.notes.length >= 3, 'parecida a sus ganadoras sube, parecida a sus perdedoras baja ' + good.adj + ' / ' + bad.adj);
ok(bad.adj >= -0.2 && good.adj <= 0.15 && bad.notes.some((n) => /creador/.test(n.t)), 'topes −0,2 / +0,15 y avisa del creador');
const cfg = cleanConfig({});
ok(cfg.learn === true && cleanConfig({ learn: false }).learn === false, 'aprender viene encendido y se puede apagar');
const base = { smarts: { score: 0.4 }, trends: { score: 0.4 }, debate: { score: 0.4 }, router: { ok: true } };
ok(decide(base, cfg).action === 'buy' && decide({ ...base, learn: { adj: -0.2, minAdj: 0 } }, cfg).action === 'skip', 'decide: lo aprendido puede tumbar una compra justa');
ok(decide({ ...base, learn: { adj: 0, minAdj: 0.15 } }, cfg).action === 'skip', 'decide: el listón aprendido se suma al mínimo');
const pair = { chainId: 'solana', baseToken: { address: 'X' }, liquidity: { usd: 1e5 }, marketCap: 1e6, pairCreatedAt: Date.now() - 3600e3, volume: { h1: 1e5 }, txns: { h1: { buys: 100, sells: 50 } }, priceChange: { h1: 10 }, info: { socials: [{}] } };
const why = filterPair(pair, cfg, { now: Date.now(), held: {}, recent: { X: Date.now() + 3 * 3600e3 } });
ok(/stop/.test(why[0]?.t || ''), 'moneda castigada tras un stop: el filtro explica por qué no la toca');

// --- Aprendizaje más fino: lo reciente manda y el ruido no se aprende ---
const NOW = Date.UTC(2026, 11, 3);
const oldR = Array.from({ length: 40 }, (_, i) => ({ pnlPct: i % 2 ? -8 : 8, closedAt: NOW - 20 * 86400e3, feat: { liqMc: i % 2 ? 0.3 : 0.05 } }));   // hace 20 días: liquidez alta perdía
const newR = Array.from({ length: 40 }, (_, i) => ({ pnlPct: i % 2 ? 8 : -8, closedAt: NOW - 3600e3, feat: { liqMc: i % 2 ? 0.3 : 0.05 } }));          // hoy: liquidez alta gana
const R = learnModel([...oldR, ...newR], { now: NOW });
ok(R.signals.find((x) => x.key === 'liqMc')?.w > 0, 'lo reciente manda sobre lo de hace semanas');
ok(R.eff < 80 && R.eff > 40, `lo antiguo cuenta menos en la confianza (peso efectivo ${R.eff.toFixed(1)} de 80)`);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = Array.from({ length: 60 }, () => ({ pnlPct: (rnd() - 0.5) * 30, feat: { liqMc: rnd(), h1: rnd() * 100, ageH: rnd() * 48 } }));
ok(learnModel(noise).signals.length === 0, 'con resultados al azar no aprende ninguna señal');
const pump = Array.from({ length: 30 }, (_, i) => ({ pnlPct: i === 29 ? 5000 : -3, feat: { liqMc: i === 29 ? 0.9 : rnd() * 0.5 } }));
ok(!learnModel(pump).signals.some((x) => x.key === 'liqMc' && x.w > 0.02), 'un solo pump enorme no basta para aprender una regla');

// --- Salidas aprendidas ---
const ex = learnModel(Array.from({ length: 20 }, (_, i) => ({ pnlPct: i % 2 ? 8 : -6, feat: { liqMc: i }, peakPct: i % 2 ? 9 : 6, exit: i % 4 === 0 ? 'time' : i % 2 ? 'tp' : 'stop' })).concat(Array.from({ length: 6 }, () => ({ pnlPct: -2, feat: { liqMc: 1 }, exit: 'time' }))));
ok(ex.exit.armPct === 5 && ex.exit.holdMul === 0.75, 'aprende a proteger antes y a salir antes de las que no se mueven');
const c0 = cleanConfig({});
const c1 = learnedExitCfg(c0, ex.exit);
ok(c1.trailArmPct === 5 && c1.maxHoldMin === 15 && c1.stopPct === c0.stopPct, 'las salidas aprendidas solo se vuelven más prudentes');
ok(learnedExitCfg({ ...c0, learn: false }, ex.exit).trailArmPct === c0.trailArmPct, 'con aprender apagado no toca las salidas');
ok(learnedExitCfg({ ...c0, trailArmPct: 4 }, ex.exit).trailArmPct === 4, 'nunca afloja una salida que ya era más prudente');
// --- Entrenar ---
const tc = trainConfig(c0);
ok(tc.training && tc.maxOpen === 5 && paceTimes(tc, true).scanMs === 12000 && paceTimes(tc, false).scanMs === 30000, 'entrenar: 5 a la vez, cada 12 s en escritorio y 30 s en Opera');
ok(cleanConfig({ training: 'yes' }).training === false, 'el modo entrenamiento solo se activa a propósito');
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
