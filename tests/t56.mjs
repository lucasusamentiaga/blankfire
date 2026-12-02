// Rendimiento y «qué cerebros aciertan»: las cuentas que enseña la columna lateral del bot.
import { perfStats, brainScorecard, PERF_RELIABLE } from '../Fogueo/lib/bot.js';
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
console.log(fails ? `${fails} fallos` : 'TODO OK'); process.exit(fails ? 1 : 0);
