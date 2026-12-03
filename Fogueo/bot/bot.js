// Blankfire — ventana del bot de práctica. Todo se pinta desde el estado que guarda el service worker.
import { tr, setLang, getLang, locale } from '../lib/i18n.js';
import { pagesNav } from '../lib/pages-nav.js';
import { fmtSol, fmtPct, fmtCompact, fmtDuration, fmtPrice, roundTripPct, DEFAULT_SETTINGS } from '../lib/core.js';
import { startTour, tourSeen, tourOpen } from './tour.js';
import { BOT_KEY, BOT_DEFAULTS, STOP_MIN, STOP_MAX, EXIT_TEXT, copilotGate, cleanCopilot, COPILOT_UNLOCK, PACES, costSettings, paceTimes, learnFromTrades, perfStats, brainScorecard, PERF_RELIABLE, learnModel, LEARN_MIN, shadowStats } from '../lib/bot.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message })));

let store = null, filter = 'all', open = new Set(), busy = false, userSettings = DEFAULT_SETTINGS;
const detailsOpen = new Set();   // desplegables abiertos: se respetan al repintar (el bot repinta cada pocos segundos)
let money = null, bt = null, btBusy = false, keys = null, smoke = null;
let real = null, realBackup = null, realBusy = false;
const DESKTOP = !!globalThis.blankfireDesktop;   // dentro de la app de escritorio (sin Opera)
const closesWhen = () => tr(DESKTOP ? 'al salir de la app' : 'al cerrar Opera');

const AGENTS = {
  smarts: { name: 'Dinero inteligente', what: 'Lee quién compra, cuánto y con qué prisa' },
  trends: { name: 'Tendencias', what: 'Momento del precio, temas de moda y promoción' },
  debate: { name: 'Debate', what: 'Un toro y un oso discuten; el oso puede vetar' },
  router: { name: 'Ruta y slippage', what: 'Tamaño, impacto en el precio y margen de la orden' },
  safety: { name: 'Seguridad', what: 'Informe de RugCheck: autoridades, holders, liquidez bloqueada, historial del creador' },
  ind: { name: 'Indicadores', what: 'Velas de 1 min: distancia a su media, RSI, picos de volumen y vuelta a la media' },
  struct: { name: 'Estructura', what: 'Volumen real o inflado, presión compradora en 5 min, 1 h y 6 h, fase y edad' },
  scout: { name: 'Buscador', what: 'De dónde salió la moneda (actividad real o anuncio) y en qué puesto quedó tras los filtros' },
  bias: { name: 'Sesgo del mercado', what: 'El ánimo del día: SOL, cuántas monedas suben y cómo le va al bot. Sube o baja el tamaño y el listón' },
  size: { name: 'Tamaño', what: 'Cuánto comprar: saldo, convicción, urgencia, ánimo del mercado y liquidez' },
  guard: { name: 'Guardián', what: 'Con una moneda abierta vigila su liquidez: si cae un 40 % desde que entró (la están vaciando), vende sin esperar al stop' },
  shadow: { name: 'Sombra', what: 'Sigue sin dinero las monedas que descarta, con las mismas salidas, para saber si acertó y aprender también de ellas' },
};
const AGENT_ORDER = ['scout', 'safety', 'struct', 'smarts', 'trends', 'ind', 'bias', 'debate', 'size', 'router', 'guard', 'shadow'];
const COUNCIL = ['scout', 'safety', 'struct', 'smarts', 'trends', 'ind', 'bias', 'size'];   // cerebros separados (el debate y la orden los juntan)

// Números marcados por lib/bot.js («%+:12.5», «%:3», «$:15000») → texto en el idioma actual.
function fmtVar(v) {
  if (typeof v !== 'string') return esc(v);
  const m = /^(%\+|%|\$|S|N):(-?[\d.]+)$/.exec(v);
  if (!m) return esc(tr(v));
  const n = Number(m[2]);
  if (m[1] === 'N') return esc(nota(n));   // nota de −1 a +1, con la coma o el punto de tu idioma
  if (m[1] === '$') return esc(fmtCompact(n, '$'));
  if (m[1] === 'S') return esc(fmtSol(n));
  return esc(fmtPct(n, Math.abs(n) < 10 && n % 1 ? 1 : 0, { sign: m[1] === '%+' }));
}
const nota = (x) => (Number.isFinite(x) ? x.toFixed(2).replace('.', getLang() === 'en' ? '.' : ',') : '—');
function say(n) {
  if (!n) return '';
  const vars = n.v ? Object.fromEntries(Object.entries(n.v).map(([k, v]) => [k, fmtVar(v)])) : null;
  return vars ? tr(n.t, vars) : esc(tr(n.t));
}
const time = (ts) => new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const day = (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const tone = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : 'flat');

function scoreBar(s, label) {
  if (s == null) return `<span class="sbar na" aria-label="${esc(tr('sin opinión'))}"><i></i></span>`;
  const w = Math.min(50, Math.abs(s) * 50);
  return `<span class="sbar" role="img" aria-label="${esc(label || tr('nota {s}', { s: nota(s) }))}"><i class="${s >= 0 ? 'pos' : 'neg'}" style="${s >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></i></span>`;
}

// ---------- Cabecera y números de la sesión ----------
const STATUS = {
  running: ['En marcha', 'run'], paused: ['En pausa', 'pause'], stopped: ['Terminada', 'idle'], halted: ['Parada por pérdida', 'halt'],
};
function header(s) {
  const [label, cls] = s ? STATUS[s.status] || STATUS.stopped : ['Sin sesión', 'idle'];
  const live = s && ['running', 'paused'].includes(s.status);
  const ctl = !live
    ? ''
    : `${s.status === 'running' ? `<button class="btn" data-act="pause">${tr('Pausar')}</button>` : `<button class="btn" data-act="resume">${tr('Reanudar')}</button>`}
       <button class="btn danger" data-act="stop">${tr('Terminar y cerrar todo')}</button>`;
  return `<header class="bar">
    <div class="id">
      <svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M57 5C61 25 79 38 79 62A29 29 0 0 1 21 62C21 47 28 38 36 31C37 39 41 43 45 45C43 31 49 17 57 5ZM50 48.5A13.5 13.5 0 0 1 50 75.5A13.5 13.5 0 0 1 50 48.5Z"/></svg>
      <div class="id-t">
        <div class="id-r"><h1>${tr('Bot de práctica')}</h1><span class="status st-${cls}"><i></i>${tr(label)}</span>${s && live ? (s.config.training ? `<span class="chip train">${tr('Entrenando')}</span>` : `<span class="chip">${tr(PACE_TXT[s.config.pace]?.[0] || 'Equilibrado')}</span>`) : ''}</div>
        <p class="paper">${tr('SOL de práctica con saldo propio: no toca tu cuenta de Blankfire ni ninguna wallet.')}</p>
      </div>
    </div>
    <div class="ctl" data-tour="controls">
      ${pagesNav('bot')}<button class="tourbtn" data-act="tour" aria-label="${esc(tr('Recorrido guiado'))}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.8 7.2 11 11 7.2 12.8 9 9Z" fill="currentColor"/></svg><span>${tr('Recorrido')}</span></button><button class="lang" data-act="lang" aria-label="${getLang() === 'en' ? 'Cambiar a español' : 'Switch to English'}">${getLang() === 'en' ? 'ES' : 'EN'}</button>
      ${ctl}
    </div>
  </header>`;
}

// ---------- Ahora mismo: qué hace el bot y cuándo vuelve a mirar ----------
function nowStrip(s) {
  const c = s.config, t = paceTimes(c, DESKTOP), n = Object.keys(s.positions).length;
  const watch = fmtDuration(t.watchMin * 60e3);
  const openTxt = (n) => n === 1 ? tr('su posición abierta') : tr('sus {n} abiertas', { n });
  if (s.status === 'paused') return `<div data-tour="now" class="now paused" role="status"><span class="pulse"></span><p><b>${tr('En pausa.')}</b> ${n ? tr('Vigila {o} cada {w}; no compra nada nuevo.', { o: openTxt(n), w: watch }) : tr('No compra nada nuevo hasta que pulses «Reanudar».')}</p></div>`;
  if (s.status !== 'running') return '';
  const full = n >= c.maxOpen, broke = s.balance < 0.01;
  const elapsed = Math.max(0, Date.now() - (s.lastScanAt || s.startedAt)), left = Math.max(0, t.scanMs - elapsed);
  let msg;
  if (s.lastGuard) msg = `<b>${tr('Descansando:')}</b> ${say(s.lastGuard)}.`;
  else if (full) msg = `<b>${tr('Todas las plazas ocupadas.')}</b> ${tr('Vigila {o} cada {w} y vuelve a buscar cuando cierre alguna.', { o: openTxt(n), w: watch })}`;
  else if (broke) msg = `<b>${tr('Sin saldo libre.')}</b> ${tr('Espera a vender para volver a comprar.')}`;
  else msg = `<b>${left < 1500 ? tr('Buscando monedas ahora…') : tr('Próxima búsqueda en {t}', { t: fmtDuration(left) })}</b> ${n ? tr('· vigila {o} cada {w}', { o: openTxt(n), w: watch }) : tr('· busca cada {t} entre las más activas de Solana', { t: fmtDuration(t.scanMs) })}`;
  const bar = !full && !broke && !s.lastGuard ? `<span class="now-bar" aria-hidden="true"><i style="animation-duration:${t.scanMs}ms;animation-delay:-${Math.min(elapsed, t.scanMs)}ms"></i></span>` : '';
  return `<div data-tour="now" class="now${s.lastGuard ? ' rest' : ''}" role="status"><span class="pulse"></span><p>${msg}</p>${bar}</div>`;
}

// ---------- Entrenamiento: cuánto lleva y cuánto ha aprendido ----------
function trainStrip(s) {
  if (!s.config.training) return '';
  const mins = Math.max(1, ((s.endedAt || Date.now()) - s.startedAt) / 60e3);
  const n = s.closed.length, perH = (n / mins) * 60;
  const all = [...(store.pastClosed || []), ...s.closed, ...(s.shadowClosed || [])];
  const M = learnModel(all);
  const goal = PERF_RELIABLE, done = Math.min(1, M.n / goal);
  return `<div class="trainbox" data-tour="trainbox">
    <div class="tb-ring" style="--p:${Math.round(M.trust * 100)}" title="${esc(tr('Se fía un {p} % de lo aprendido', { p: Math.round(M.trust * 100) }))}"><b class="num">${Math.round(M.trust * 100)}<small>%</small></b></div>
    <div class="tb-t">
      <p><b>${tr('Entrenando')}</b> · ${tr('{n} operaciones en {t}', { n, t: fmtDuration(mins * 60e3) })}${n ? ` · <span class="num">${tr('{r} por hora', { r: perH.toFixed(perH < 10 ? 1 : 0).replace('.', getLang() === 'en' ? '.' : ',') })}</span>` : ''}</p>
      <span class="tb-bar"><i style="width:${(done * 100).toFixed(1)}%"></i></span>
      <small>${M.n < M.min ? tr('{n} de {m} operaciones para empezar a corregirse', { n: M.n, m: M.min }) : tr('Aprende de {n} operaciones y se fía un {p} % · objetivo: {g}', { n: M.n, p: Math.round(M.trust * 100), g: goal })}</small>
    </div>
  </div>`;
}

// ---------- Gráfico del valor de la sesión, con las compras y ventas marcadas ----------
function valueChart(s, eqNow) {
  const c = s.config, now = s.endedAt || Date.now();
  const pts = [...(s.eq || [[s.startedAt, c.budgetSol]])];
  if (!s.endedAt) pts.push([now, eqNow]);
  const t0 = s.startedAt, t1 = Math.max(now, t0 + 90e3);
  const vals = pts.map((p) => p[1]).concat(c.budgetSol);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.18, c.budgetSol * 0.01);
  lo -= pad; hi += pad;
  const X = (t) => ((t - t0) / (t1 - t0)) * 100, Y = (v) => (1 - (v - lo) / (hi - lo)) * 100;
  const valAt = (t) => { let v = pts[0][1]; for (const p of pts) { if (p[0] > t) break; v = p[1]; } return v; };
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(2)} ${Y(p[1]).toFixed(2)}`).join(' ');
  const area = `${line} L${X(pts.at(-1)[0]).toFixed(2)} 100 L${X(pts[0][0]).toFixed(2)} 100 Z`;
  const up = eqNow >= c.budgetSol, few = pts.length < 3;
  const buys = s.log.filter((l) => l.kind === 'buy').map((l) => `<i class="mk buy" style="left:${X(l.at)}%;top:${Y(valAt(l.at))}%" title="${esc(tr('Compra {s} · {v} SOL', { s: l.symbol, v: fmtSol(l.sol) }))}"></i>`);
  const sells = s.closed.map((x) => `<i class="mk sell ${x.pnlSol >= 0 ? 'up' : 'down'}" style="left:${X(x.closedAt)}%;top:${Y(valAt(x.closedAt))}%" title="${esc(tr('Vende {s} · {p}', { s: x.symbol, p: `${fmtSol(x.pnlSol, { sign: true })} SOL (${fmtPct(x.pnlPct, 1, { sign: true })})` }))}"></i>`);
  return `<figure data-tour="chart" class="vchart ${up ? 'up' : 'down'}" aria-label="${esc(tr('Valor de la sesión desde el inicio: {v} SOL', { v: fmtSol(eqNow) }))}">
    <div class="vc-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line class="base" x1="0" x2="100" y1="${Y(c.budgetSol).toFixed(2)}" y2="${Y(c.budgetSol).toFixed(2)}"/>
        ${few ? '' : `<path class="area" d="${area}"/>`}<path class="line" d="${line}"/>
      </svg>
      <span class="vc-base" style="top:${Y(c.budgetSol)}%">${tr('inicio {v}', { v: fmtSol(c.budgetSol) })}</span>
      ${buys.slice(-60).join('')}${sells.slice(-60).join('')}
      ${few ? `<span class="vc-empty">${tr('El gráfico se dibuja según pasa el tiempo y opera.')}</span>` : ''}
    </div>
    <figcaption class="vc-x num"><span>${time(t0)}</span><span class="vc-key"><i class="mk buy"></i>${tr('compra')}<i class="mk sell up"></i>${tr('venta con ganancia')}<i class="mk sell down"></i>${tr('con pérdida')}</span><span>${s.endedAt ? time(now) : tr('ahora')}</span></figcaption>
  </figure>`;
}

function ledger(s) {
  const c = s.config;
  const eq = s.balance + Object.values(s.positions).reduce((a, p) => a + (p.valueSol ?? p.costSol), 0);
  const res = eq - c.budgetSol, resPct = (eq / c.budgetSol - 1) * 100;
  const wins = s.closed.filter((x) => x.pnlSol > 0).length;
  const lossUsed = Math.max(0, Math.min(1, -resPct / c.maxLossPct));
    const nOpen = Object.keys(s.positions).length;
  // Lo que se han llevado las comisiones (cerradas + lo que costaría salir de las abiertas).
  const fees = s.closed.reduce((a, x) => a + (x.feesSol || 0), 0) + Object.values(s.positions).reduce((a, p) => a + (p.rtCostSol || 0), 0);
  return `<section class="ledger" aria-label="${esc(tr('Números de la sesión'))}">
    ${nowStrip(s)}
    ${trainStrip(s)}
    <dl data-tour="numbers">
      <div><dt>${tr('Valor de la sesión')}</dt><dd class="num big">${fmtSol(eq)} <small>/ ${fmtSol(c.budgetSol)} SOL</small></dd></div>
      <div><dt>${tr('Resultado')}</dt><dd class="num ${tone(res)}">${fmtSol(res, { sign: true })} SOL <small>${fmtPct(resPct, 1, { sign: true })}</small></dd></div>
      <div><dt>${tr('Cerradas')}</dt><dd class="num">${s.closed.length} <small>${s.closed.length ? tr('{w} ganadas', { w: wins }) : ''}</small></dd></div>
      <div><dt>${tr('En comisiones')}</dt><dd class="num">${fmtSol(fees)} <small>SOL</small></dd></div>
      <div><dt>${tr('Abiertas')}</dt><dd class="num">${nOpen} <small>/ ${c.maxOpen}</small></dd></div>
    </dl>
    ${valueChart(s, eq)}
    <div class="lossmeter" data-tour="brake" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(lossUsed * 100)}" aria-label="${esc(tr('Pérdida máxima de la sesión'))}">
      <span class="lm-track"><i style="width:${(lossUsed * 100).toFixed(1)}%" class="${lossUsed > 0.66 ? 'hot' : ''}"></i></span>
      <span class="lm-txt">${tr('Freno de pérdida: se para solo al {p}', { p: fmtPct(-c.maxLossPct, 0) })}</span>
    </div>
    ${s.status === 'halted' && s.haltReason ? `<p class="halted">${say(s.haltReason)}</p>` : ''}
  </section>`;
}

// ---------- Registro de decisiones ----------
const KIND = {
  buy: ['Compra', 'k-buy'], sell: ['Venta', 'k-sell'], skip: ['Descarta', 'k-skip'], recap: ['Resumen', 'k-recap'],
  info: ['Aviso', 'k-sys'], start: ['Inicio', 'k-sys'], stop: ['Fin', 'k-sys'], halt: ['Freno', 'k-halt'],
};
// Una decisión, de un vistazo: quién opina qué (una fila por agente), la discusión a favor y en contra,
// la orden y, plegado, el repaso completo de sí / no. Sin tarjetas repetidas.
function decisionPanel(l) {
  const ag = l.agents || {};
  const facts = (a) => (a?.notes || []).filter((n) => !a.veto || n.t !== a.veto.t).slice(0, 3).map((n) => say(n)).join('<span class="sep" aria-hidden="true"> · </span>');
  const rows = COUNCIL.filter((k) => ag[k]).map((k) => {
    const a = ag[k];
    return `<li class="cr ${a.veto ? 'veto' : ''}"><span class="cr-n">${tr(AGENTS[k].name)}</span>${scoreBar(a.score)}<span class="cr-f">${a.veto ? `<b>${tr('Veto')}:</b> ${say(a.veto)}` : facts(a) || `<span class="muted">${tr('sin datos')}</span>`}</span></li>`;
  }).join('');
  const d = ag.debate;
  const li = (list, n = 6) => (list?.length ? list.slice(0, n).map((x) => `<li>${say(x)}</li>`).join('') + (list.length > n ? `<li class="muted">${tr('y {n} más', { n: list.length - n })}</li>` : '') : `<li class="muted">${tr('nada')}</li>`);
  const r = ag.router;
  const addr = esc(l.addr || '');
  return `<div class="dp">
    <ul class="council">${rows}</ul>
    ${ag.learn && (ag.learn.adj || ag.learn.notes?.length) ? `<p class="learned"><b>${tr('Lo aprendido')}</b><span class="num ${tone(ag.learn.adj)}">${ag.learn.adj > 0 ? '+' : ''}${nota(ag.learn.adj)}</span><span>${(ag.learn.notes || []).slice(0, 3).map((n) => say(n)).join(' · ') || tr('nada destacable')}</span></p>` : ''}
    ${d ? `<div class="debate2">${d.veto ? `<p class="veto">${tr('Veto')}: ${say(d.veto)}</p>` : ''}
      <div class="pros"><h5>${tr('A favor')}</h5><ul>${li(d.bull)}</ul></div>
      <div class="cons"><h5>${tr('En contra')}</h5><ul>${li(d.bear)}</ul></div></div>` : ''}
    ${r ? `<p class="route ${r.ok ? 'ok' : 'no'}"><b>${tr(r.ok ? 'Orden' : 'Sin orden')}:</b> ${(r.notes || []).map((n) => say(n)).join(' · ')}</p>` : ''}
    ${(ag.checks || []).length ? `<details class="ck-more"><summary>${tr('Repaso completo ({n} comprobaciones)', { n: ag.checks.length })}</summary>${checksBlock(l)}</details>` : ''}
    ${addr ? `<p class="verify">${tr('Compruébalo tú')}: <a href="https://rugcheck.xyz/tokens/${addr}" target="_blank" rel="noopener">RugCheck</a> · <a href="https://solscan.io/token/${addr}" target="_blank" rel="noopener">Solscan</a> · <a href="https://dexscreener.com/solana/${addr}" target="_blank" rel="noopener">DexScreener</a> · <a href="https://trade.padre.gg/trade/solana/${addr}" target="_blank" rel="noopener">Padre</a></p>` : ''}
  </div>`;
}
// Repaso de sí / no de la decisión y enlaces para comprobarlo tú.
function checksBlock(l) {
  const list = l.agents?.checks || [];
  const mark = (ok) => (ok === true ? ['ok', '✓', 'sí'] : ok === false ? ['no', '✕', 'no'] : ['na', '–', 'sin datos']);
  const items = list.map((c) => { const [cls, ic, sr] = mark(c.ok); return `<li class="ck ${cls}"><i aria-hidden="true">${ic}</i><span class="sr">${tr(sr)}: </span>${say(c.n)}</li>`; }).join('');
  return items ? `<ul class="cklist">${items}</ul>` : '';
}
function logRow(l, i) {
  const [label, cls] = KIND[l.kind] || KIND.info;
  const id = `${l.at}-${i}`;
  let main = '';
  if (l.kind === 'sell') main = `${tr(EXIT_TEXT[l.exit] || EXIT_TEXT.manual, { v: l.ch != null ? tr('precio {p}', { p: fmtPct(l.ch, 1, { sign: true }) }) : '—', m: l.mins })} · <b class="${tone(l.pnlSol)} num">${fmtSol(l.pnlSol, { sign: true })} SOL (${fmtPct(l.pnlPct, 1, { sign: true })})</b> <span class="more">${tr('con comisiones')}</span>`;
  else if (l.kind === 'buy') main = `${tr('{s} SOL a {p}', { s: fmtSol(l.sol), p: fmtPrice(l.price) })} · ${say(l.reason)}`;
  else if (l.kind === 'recap') main = tr(l.recap.trades === 1 ? '1 operación · {pnl} SOL' : '{n} operaciones · {pnl} SOL', { n: l.recap.trades, pnl: fmtSol(l.recap.pnlSol, { sign: true }) });
  else main = say(l.reason) + (l.more?.length ? ` <span class="more">${tr('y {n} más', { n: l.more.length })}</span>` : '') + (l.times > 1 ? ` <span class="more">${tr('×{n} seguidas', { n: l.times })}</span>` : '');
  const hasAgents = !!l.agents;
  const sym = l.symbol && l.agents ? `<span class="sym">${esc(l.symbol)}</span>` : l.symbol ? `<a class="sym" href="https://trade.padre.gg/trade/solana/${esc(l.addr)}" target="_blank" rel="noopener">${esc(l.symbol)}</a>` : '<span class="sym none">·</span>';
  const head = `<span class="t num">${time(l.at)}</span>${sym}<span class="kind ${cls}">${tr(label)}</span><span class="why">${main}</span>${l.score != null ? scoreBar(l.score) : '<span></span>'}`;
  if (!hasAgents) return `<li class="ev ${cls}"><div class="ev-row">${head}</div></li>`;
  const isOpen = open.has(id);
  return `<li class="ev ${cls}">
    <button class="ev-row" data-act="toggle" data-id="${id}" aria-expanded="${isOpen}">${head}</button>
    <div class="agents" ${isOpen ? '' : 'hidden'}>${decisionPanel(l)}</div>
  </li>`;
}
// Antes de arrancar: el mismo mapa, pero explicado (qué mira cada cerebro y cuándo compra).
const BRIEF = {
  scout: 'hasta 90 monedas: las que más se mueven',
  safety: 'RugCheck, historial del creador y reparto de holders',
  struct: '¿volumen real o inflado? ¿la compra se mantiene?',
  smarts: 'quién compra, cuánto y las wallets que sigues',
  trends: 'temas de moda y actividad real, no anuncios',
  ind: 'velas de 1 min: RSI, medias y picos',
  bias: 'el ánimo del día: si va mal, entra con menos',
  size: 'cuánto de tu entrada máxima mete',
};
function brainPreview() {
  const ROW = 34, H = COUNCIL.length * ROW;
  const rows = COUNCIL.map((k) => `<li class="br pv"><span class="br-n">${tr(AGENTS[k].name)}</span><span class="br-f">${tr(BRIEF[k])}</span></li>`).join('');
  const lines = COUNCIL.map((k, i) => { const y = i * ROW + ROW / 2; return `<path class="ln pv" d="M0 ${y} C 40 ${y}, 40 ${H / 2}, 80 ${H / 2}" style="--i:${i}" pathLength="1"/>`; }).join('');
  return `<section class="brains preview" data-tour="council" aria-labelledby="pv-h">
    <header class="sec-h"><h2 id="pv-h">${tr('Así piensa: doce cerebros, una decisión')}</h2></header>
    <p class="hint">${tr('Cada cerebro mira una cosa distinta y da su nota. Luego se juntan: solo compra si la nota final pasa el mínimo y ninguno veta.')}</p>
    <div class="bmap" style="--row:${ROW}px">
      <ul class="blist">${rows}</ul>
      <svg class="bwire" viewBox="0 0 80 ${H}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      <div class="vd wait"><b>${tr('Decisión')}</b><span class="vd-r">${tr('Compra, o descarta y te dice por qué. Cada decisión queda en el registro para que la revises.')}</span></div>
    </div>
  </section>`;
}

// ---------- Mapa de cerebros: cómo está pensando, de un vistazo ----------
// Embudo de la última búsqueda (vistas → pasan tus reglas → a debate → compradas) y la última decisión:
// cada cerebro con su nota, unidos por líneas a una sola decisión. Se lee sin abrir nada.
let lastBrainAt = 0;
function brainMap(s) {
  const f = s.lastScan;
  const last = [...s.log].reverse().find((l) => l.agents && (l.kind === 'buy' || (l.kind === 'skip' && l.stage === 'council')));
  const fresh = last && last.at !== lastBrainAt;
  if (last) lastBrainAt = last.at;
  const steps = [
    [f?.seen, 'monedas vistas'], [f?.pass, 'pasan tus reglas'], [f?.debated, 'van a debate'], [f?.bought, f?.bought === 1 ? 'comprada' : 'compradas'],
  ];
  const funnel = `<ol class="funnel" aria-label="${esc(tr('Última búsqueda'))}">${steps.map(([n, t], i) => `<li class="${i === 3 && n ? 'hit' : ''}"><b class="num">${n ?? '—'}</b><span>${tr(t)}</span></li>`).join('')}</ol>`;
  const ag = last?.agents || {};
  const keys = COUNCIL;
  const ROW = 34, H = keys.length * ROW;
  const tone2 = (a) => (!a || a.score == null ? 'na' : a.veto ? 'veto' : a.score > 0.12 ? 'pos' : a.score < -0.12 ? 'neg' : 'mid');
  const fact = (a) => (a?.veto ? say(a.veto) : (a?.notes || [])[0] ? say(a.notes[0]) : tr(last ? 'sin datos' : 'esperando'));
  const rows = keys.map((k) => {
    const a = ag[k];
    const plain = String(fact(a)).replace(/<[^>]+>/g, '');
    return `<li class="br ${tone2(a)}"><span class="br-n">${tr(AGENTS[k].name)}</span>${scoreBar(a?.score ?? null)}<span class="br-f" title="${esc(plain)}">${fact(a)}</span></li>`;
  }).join('');
  // Líneas que convergen en la decisión: grosor según la fuerza de la opinión, color según el sentido.
  const lines = keys.map((k, i) => {
    const a = ag[k], y = i * ROW + ROW / 2, w = a?.score == null ? 1 : 1 + Math.min(1, Math.abs(a.score)) * 2.5;
    return `<path class="ln ${tone2(a)}" d="M0 ${y} C 40 ${y}, 40 ${H / 2}, 80 ${H / 2}" stroke-width="${w.toFixed(1)}" style="--i:${i}" pathLength="1"/>`;
  }).join('');
  const buy = last?.kind === 'buy';
  const verdict = last
    ? `<div class="vd ${buy ? 'buy' : 'skip'}"><span class="vd-sym">${esc(last.symbol || '')}</span><b>${tr(buy ? 'Compra' : 'Descarta')}</b>${last.score != null && last.score > -1 ? `<span class="num vd-s">${tr('nota {s}', { s: nota(last.score) })}</span>` : ''}<span class="vd-r">${buy ? tr('{s} SOL', { s: fmtSol(last.sol) }) : say(last.reason)}</span><span class="vd-t num">${time(last.at)}</span></div>`
    : `<div class="vd wait"><b>${tr(s.status === 'running' ? 'Buscando…' : 'En pausa')}</b><span class="vd-r">${tr('La primera decisión sale en la primera búsqueda.')}</span></div>`;
  return `<section data-tour="brains" class="brains${fresh ? ' fresh' : ''}" aria-labelledby="brains-h">
    <header class="sec-h"><h2 id="brains-h">${tr('Cómo está pensando')}</h2>${f ? `<span class="muted sm">${tr('última búsqueda hace {t}', { t: fmtDuration(Math.max(0, Date.now() - f.at)) })}</span>` : ''}</header>
    ${s.lastGuard && s.status === 'running' ? `<p class="resting" role="status"><b>${tr('Descansando')}:</b> ${say(s.lastGuard)}. ${tr('Sigue vigilando las abiertas; vuelve a buscar solo.')}</p>` : ''}
    ${s.status === 'paused' ? `<p class="resting" role="status"><b>${tr('En pausa')}:</b> ${tr('no compra nada nuevo, pero sigue vigilando las abiertas.')}</p>` : ''}
    ${funnel}
    <div class="bmap" style="--row:${ROW}px">
      <ul class="blist" aria-label="${esc(tr('Qué opinó cada cerebro'))}">${rows}</ul>
      <svg class="bwire" viewBox="0 0 80 ${H}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${verdict}
    </div>
  </section>`;
}
function stream(s) {
  const want = (l) => filter === 'all' || (filter === 'trades' ? ['buy', 'sell', 'recap', 'halt'].includes(l.kind) : l.kind === 'skip');
  const rows = s.log.map((l, i) => [l, i]).filter(([l]) => want(l)).reverse().slice(0, 150);
  const seg = (k, t) => `<button role="tab" aria-selected="${filter === k}" data-act="filter" data-f="${k}">${tr(t)}</button>`;
  return `<section class="stream" data-tour="log">
    <header class="sec-h">
      <h2>${tr('Registro de decisiones')}</h2>
      <div class="seg" role="tablist">${seg('all', 'Todo')}${seg('trades', 'Operaciones')}${seg('skip', 'Descartes')}</div>
      ${s.status === 'running' ? `<button class="btn small" data-act="scan" ${busy ? 'disabled' : ''}>${tr(busy ? 'Buscando…' : 'Buscar ahora')}</button>` : ''}
    </header>
    <p class="hint">${tr('Cada fila es una decisión. Pulsa las que tienen nota para ver qué dijo cada cerebro.')}</p>
    ${rows.length ? `<ol class="log">${rows.map(([l, i]) => logRow(l, i)).join('')}</ol>` : `<p class="empty">${tr(s.status === 'running' ? 'Mirando el mercado… la primera búsqueda tarda unos segundos.' : 'Nada que enseñar con este filtro.')}</p>`}
  </section>`;
}

// ---------- Columna lateral ----------
function positions(s) {
  const list = Object.values(s.positions);
  const c = s.config;
  const rows = list.map((p) => {
    const ch = p.lastPrice ? (p.lastPrice / p.entryPrice - 1) * 100 : 0;
    const pnl = (p.valueSol ?? p.costSol) - p.costSol;
    // Barra: de −stop a +objetivo, con la entrada marcada.
    const lo = -c.stopPct, hi = c.tpPct, at = (x) => ((Math.max(lo, Math.min(hi, x)) - lo) / (hi - lo)) * 100;
    return `<li class="pos">
      <div class="pos-h"><a class="sym" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.symbol)}</a><span class="num ${tone(ch)}">${fmtPct(ch, 1, { sign: true })}</span></div>
      <div class="range" role="img" aria-label="${esc(tr('Precio {p}: stop en {s}, objetivo en {t}', { p: fmtPct(ch, 1, { sign: true }), s: fmtPct(-c.stopPct, 1), t: fmtPct(c.tpPct, 0, { sign: true }) }))}">
        <span class="zone loss" style="width:${at(0)}%"></span><span class="zone gain" style="left:${at(0)}%;width:${100 - at(0)}%"></span>
        <b style="left:${at(0)}%"></b><i class="dot ${tone(ch)}" style="left:${at(ch)}%"></i>
      </div>
      <div class="range-l num" aria-hidden="true"><span>${tr('stop {s}', { s: fmtPct(-c.stopPct, 1) })}</span><span>${tr('objetivo {t}', { t: fmtPct(c.tpPct, 0, { sign: true }) })}</span></div>
      <div class="pos-f"><span>${tr('si vendes ahora')}</span><span class="num ${tone(pnl)}">${fmtSol(pnl, { sign: true })} SOL</span></div>
      <div class="pos-f"><span>${tr('hace {t} · {r}', { t: fmtDuration(Date.now() - p.openedAt), r: esc(tr(p.route || '')) })}</span><button class="link" data-act="sell" data-key="${esc(p.key)}">${tr('Vender ya')}</button></div>
    </li>`;
  }).join('');
  return `<section class="side-s" data-tour="positions"><h3>${tr('Posiciones abiertas')}</h3>${list.length ? `<ul class="plist">${rows}</ul>` : `<p class="empty sm">${tr('Ninguna. Solo entra cuando el consejo pasa de {m}.', { m: nota(c.minScore) })}</p>`}</section>`;
}
function recapCard(r) {
  const exits = Object.entries(r.exits || {}).map(([k, n]) => `${n} ${tr({ stop: 'por stop', tp: 'en objetivo', trail: 'por giro', time: 'por tiempo', halt: 'por freno', manual: 'a mano' }[k] || k)}`).join(' · ');
  return `<li class="recap">
    <div class="rc-h"><span>${day(r.from)} ${time(r.from)}–${time(r.to)}${r.final ? ` · ${tr('final')}` : ''}</span><b class="num ${tone(r.pnlSol)}">${fmtSol(r.pnlSol, { sign: true })} SOL</b></div>
    <p>${r.trades ? tr(r.trades === 1 ? '1 operación, {w} ganada ({p})' : '{n} operaciones, {w} ganadas ({p})', { n: r.trades, w: r.wins, p: fmtPct((r.winRate || 0) * 100, 0) }) : tr('Sin operaciones cerradas.')}${exits ? ` ${exits}.` : ''}</p>
    ${r.best && r.trades > 1 ? `<p>${tr('Mejor {a} ({x}) · peor {b} ({y})', { a: esc(r.best.symbol), x: fmtPct(r.best.pnlPct, 1, { sign: true }), b: esc(r.worst.symbol), y: fmtPct(r.worst.pnlPct, 1, { sign: true }) })}</p>` : ''}
    ${r.topSkips?.length ? `<p class="muted">${tr('Más descartadas por: {l}', { l: r.topSkips.map((x) => `${say(x)} (${x.n})`).join(', ') })}</p>` : ''}
  </li>`;
}
function recaps(s) {
  const list = s.recaps.slice().reverse();
  if (!list.length) return '';   // hasta el primer resumen no ocupa sitio
  return `<section class="side-s"><h3>${tr('Resúmenes cada 12 h')}</h3>${list.length ? `<ul class="rlist">${list.slice(0, 6).map(recapCard).join('')}</ul>` : `<p class="empty sm">${tr('El primero llega a las 12 h de arrancar (o al terminar la sesión).')}</p>`}</section>`;
}

// Lo que se lleva cada operación solo por entrar y salir, con los costes con los que simula el bot.
function costBox(cfg) {
  const size = (cfg.budgetSol * cfg.sizePct) / 100;
  const cs = costSettings(userSettings, cfg);
  const rt = roundTripPct(size, cs);
  if (rt == null) return '';
  const bad = rt > cfg.maxCostPct;
  const how = cfg.costModel === 'padre'
    ? tr('Padre {f} + {t} SOL por orden', { f: fmtPct(cs.feePct ?? 1, 1), t: fmtSol((Number(cs.tipSol) || 0) + (Number(cs.priorityFee) || 0)) })
    : tr('wallet del bot: comisión del pool + ~{t} SOL de red por orden', { t: fmtSol(cs.priorityFee) });
  return `<div data-tour="cost" class="cost ${bad ? 'bad' : rt > cfg.stopPct / 2 ? 'warn' : 'ok'}" data-ref="cost">
    <p><b class="num">${fmtPct(rt, 1)}</b> ${tr('se va en comisiones en cada entrada de {s} SOL, solo por entrar y salir ({h}).', { s: fmtSol(size), h: how })}</p>
    <p class="muted">${tr('Para no perder, cada operación tiene que ganar de media más que eso. Un stop del {st} te cuesta en total un {tot}.', { st: fmtPct(-cfg.stopPct, 1), tot: fmtPct(-(cfg.stopPct + rt), 1) })}</p>
    ${bad ? `<p><b>${tr('Con este tamaño no comprará (máximo {m}): sube el saldo o el % por entrada.', { m: fmtPct(cfg.maxCostPct, 0) })}</b></p>` : ''}
  </div>`;
}

// Camino al dinero real: tres pasos, siempre a la vista, para que se entienda qué falta.
function moneyPath() {
  const g = copilotGate(store);
  const pct = Math.min(100, (g.trades / COPILOT_UNLOCK.trades) * 100);
  const step = !g.ok ? 1 : real?.config?.mode === 'auto' ? 3 : 2;
  const li = (n, t, d) => `<li class="${step > n ? 'done' : step === n ? 'now' : ''}"><b>${n}</b><div><strong>${tr(t)}</strong><span>${d}</span></div></li>`;
  return `<section class="side-s copilot ${g.ok ? '' : 'locked'}" data-tour="money">
    <h3>${tr('Camino al dinero real')}</h3>
    <ol class="path">
      ${li(1, 'Practicar', !g.ok ? `${tr('{t} de {n} operaciones cerradas, y en positivo tras comisiones', { t: g.trades, n: COPILOT_UNLOCK.trades })} · <span class="num ${tone(g.net)}">${fmtSol(g.net, { sign: true })} SOL</span>` : tr('Hecho: la práctica va en positivo.'))}
      ${li(2, 'Copiloto', tr('Te avisa de cada compra y venta para que la hagas tú.'))}
      ${li(3, 'Automático', tr('Opera solo con una wallet propia y tus límites.'))}
    </ol>
    ${!g.ok ? `<div class="gbar" role="meter" aria-valuemin="0" aria-valuemax="${COPILOT_UNLOCK.trades}" aria-valuenow="${g.trades}" aria-label="${esc(tr('Operaciones simuladas'))}"><i style="width:${pct}%"></i></div>` : ''}
  </section>`;
}

// ---------- Copiloto con dinero real (fase 5) ----------
function copilotBlock() {
  const g = copilotGate(store), c = cleanCopilot(store.copilot || {});
  const pct = Math.min(100, (g.trades / COPILOT_UNLOCK.trades) * 100);
  const sigs = (store.signals || []).slice(-6).reverse();
  const lock = !g.ok;
  return `<section class="side-s copilot ${lock ? 'locked' : c.on ? 'on' : ''}">
    <header class="sec-h"><h3>${tr('Copiloto con dinero real')}</h3><span class="status st-${c.on && !lock ? 'run' : 'idle'}"><i></i>${tr(lock ? 'Bloqueado' : c.on ? 'Activo' : 'Apagado')}</span></header>
    <p class="hint">${tr('Cuando el bot compra o vende en la simulación, te avisa con tamaño, slippage y stop para que lo hagas tú en Padre con tu wallet aparte. Blankfire nunca firma ni toca tu wallet.')}</p>
    ${lock ? `<div class="gate">
        <p>${tr('Se desbloquea cuando la simulación demuestre algo: {n} operaciones cerradas y resultado positivo tras comisiones.', { n: COPILOT_UNLOCK.trades })}</p>
        <div class="gbar" role="meter" aria-valuemin="0" aria-valuemax="${COPILOT_UNLOCK.trades}" aria-valuenow="${g.trades}" aria-label="${esc(tr('Operaciones simuladas'))}"><i style="width:${pct}%"></i></div>
        <p class="num"><span>${tr('{t} de {n} operaciones', { t: g.trades, n: COPILOT_UNLOCK.trades })}</span> · <span class="${tone(g.net)}">${fmtSol(g.net, { sign: true })} SOL</span></p>
      </div>` : `<form class="cop" data-form="copilot">
        <label class="chk"><input type="checkbox" name="on" ${c.on ? 'checked' : ''}> ${tr('Avisarme de cada compra y venta del bot')}</label>
        <div class="row2">
          ${field('maxSol', 'Máximo por compra', c.maxSol, { min: 0.01, max: 5, step: 0.01, unit: 'SOL' })}
          ${field('maxPerDay', 'Avisos de compra al día', c.maxPerDay, { min: 1, max: 100, unit: '' })}
        </div>
        ${field('ttlMin', 'El aviso caduca a los', c.ttlMin, { min: 1, max: 15, unit: 'min' })}
        <p class="muted sm2">${tr('Empieza con poco: lo que la simulación aguanta no siempre lo aguanta tu cabeza con dinero real.')}</p>
        <button class="btn small" type="submit">${tr('Guardar')}</button>
      </form>`}
    ${sigs.length ? `<ul class="sigs">${sigs.map((x) => `<li><span class="kind ${x.kind === 'buy' ? 'k-buy' : 'k-sell'}">${tr(x.kind === 'buy' ? 'Compra' : 'Venta')}</span><a class="sym" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.symbol)}</a><span class="num muted">${x.kind === 'buy' ? `${fmtSol(x.sizeSol)} SOL` : x.ch != null ? fmtPct(x.ch, 1, { sign: true }) : ''}</span><span class="muted">${time(x.at)}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}

// ---------- Modo automático con dinero real ----------
const shortA = (a) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '');
function realBlock() {
  if (!real) return '';
  const g = real.gate;
  const head = `<header class="sec-h"><h3>${tr('Dinero real automático')}</h3><span class="status st-${real.config.mode === 'auto' && real.unlocked ? 'run' : real.has && !real.unlocked ? 'pause' : 'idle'}"><i></i>${tr(!g.ok ? 'Bloqueado' : !real.has ? 'Sin wallet' : !real.unlocked ? 'Cerrada' : real.config.mode === 'auto' ? 'Operando' : 'Apagado')}</span></header>`;
  const intro = `<p class="hint">${tr('El bot copia sus decisiones con SOL de verdad desde una wallet propia que crea Blankfire. Tu Phantom no se toca: le mandas tú poca SOL y puedes retirarla cuando quieras, solo a tu Phantom.')}</p>`;
  if (!g.ok) return `<section class="side-s realb">${head}${intro}<p class="muted sm2">${tr('Se desbloquea igual que el copiloto: {n} operaciones simuladas y resultado positivo ({t} de {n}).', { n: COPILOT_UNLOCK.trades, t: g.trades })}</p></section>`;
  if (realBackup) {
    return `<section class="side-s realb">${head}
      <div class="backup" role="alert">
        <p><b>${tr('Guarda esta clave privada ahora. Solo la verás esta vez.')}</b></p>
        <p class="muted sm2">${tr('Con ella puedes recuperar la wallet del bot en Phantom si borras la extensión. Quien la tenga, tiene el dinero: no la mandes a nadie, no le hagas captura y no la pegues en ninguna web.')}</p>
        <code class="secret" data-ref="secret">${esc(realBackup.backup)}</code>
        <button class="btn small" data-act="copySecret">${tr('Copiar')}</button>
        <p class="sm2">${tr('Dirección de la wallet del bot (aquí le mandas SOL desde Phantom):')}</p>
        <code class="addr">${esc(realBackup.address)}</code>
        <label class="chk"><input type="checkbox" data-ref="savedOk"> ${tr('La he guardado en un sitio seguro')}</label>
        <button class="btn small primary" data-act="backupDone">${tr('Hecho')}</button>
      </div></section>`;
  }
  if (!real.has) {
    return `<section class="side-s realb">${head}${intro}
      <form class="cop" data-form="realCreate" autocomplete="off">
        <label class="fld"><span class="fl">${tr('Contraseña de la wallet del bot')}</span><span class="fi"><input type="password" name="pw" autocomplete="new-password"></span><small>${tr('Mínimo 10 caracteres, con letras y números o símbolos. Si la olvidas, solo podrás recuperar el dinero con la copia de seguridad.')}</small></label>
        <label class="fld"><span class="fl">${tr('Repítela')}</span><span class="fi"><input type="password" name="pw2" autocomplete="new-password"></span></label>
        <label class="fld"><span class="fl">${tr('Tu dirección de Phantom (para retirar)')}</span><span class="fi"><input name="to" spellcheck="false" autocomplete="off"></span><small>${tr('Solo se podrá retirar a esta dirección. No se puede cambiar después.')}</small></label>
        <label class="chk"><input type="checkbox" name="risk"> ${tr('Entiendo que el bot puede perder lo que le meta')}</label>
        <button class="btn small primary" type="submit" ${realBusy ? 'disabled' : ''}>${tr(realBusy ? 'Creando…' : 'Crear wallet del bot')}</button>
      </form>
      ${moveInForm()}</section>`;
  }
  if (real.movedAt) {
    return `<section class="side-s realb">${head}
      <p class="sm2">${tr('Wallet del bot')}: <code class="addr">${esc(shortA(real.address))}</code></p>
      <p class="hint">${tr(DESKTOP ? 'Esta wallet opera ahora desde la extensión de Opera. Aquí queda apagada para que nunca operen las dos a la vez.' : 'Esta wallet opera ahora desde la app de escritorio. Aquí queda apagada para que nunca operen las dos a la vez.')}</p>
      <button class="btn small" data-act="realReclaim">${tr('Usarla aquí otra vez')}</button>
      <p class="muted sm2">${tr('Antes, apaga el modo real en el otro sitio.')}</p>
    </section>`;
  }
  if (!real.unlocked) {
    return `<section class="side-s realb">${head}
      <p class="sm2">${tr('Wallet del bot')}: <code class="addr">${esc(shortA(real.address))}</code></p>
      <p class="hint">${tr('Está cerrada (se cierra sola {w}). Mientras esté cerrada, el bot no compra ni vende con dinero real.', { w: closesWhen() })}</p>
      <form class="cop" data-form="realUnlock"><label class="fld"><span class="fl">${tr('Contraseña')}</span><span class="fi"><input type="password" name="pw" autocomplete="current-password"></span></label>
      <button class="btn small primary" type="submit" ${realBusy ? 'disabled' : ''}>${tr(realBusy ? 'Abriendo…' : 'Abrir')}</button></form>
      ${Object.keys(real.positions).length ? `<p class="warnp">${tr('Tiene {n} posiciones abiertas con dinero real sin vigilar. Ábrela para que el bot pueda venderlas.', { n: Object.keys(real.positions).length })}</p>` : ''}
    </section>`;
  }
  const c = real.config, pos = Object.values(real.positions);
  const kindTxt = { buy: 'Compra', sell: 'Venta', skip: 'Salta', error: 'Error', halt: 'Freno', info: 'Aviso', withdraw: 'Retirada' };
  const sayL = (l) => (l.t ? (l.v ? tr(l.t, Object.fromEntries(Object.entries(l.v).map(([k, v]) => [k, esc(tr(String(v)))]))) : esc(tr(l.t))) : '');
  return `<section class="side-s realb on">${head}
    <div class="rbal"><div><span>${tr('Saldo')}</span><b class="num">${real.balance == null ? '—' : `${fmtSol(real.balance)} SOL`}</b></div>
      <div><span>${tr('Wallet del bot')}</span><button class="link mono" data-act="copyAddr">${esc(shortA(real.address))}</button></div></div>
    ${real.balErr ? `<p class="warnp">${esc(real.balErr)}</p>` : real.balance === 0 ? `<p class="hint">${tr('Mándale SOL desde Phantom a la dirección de la wallet del bot (pulsa para copiarla). Empieza con poco.')}</p>` : ''}
    <div class="smoke">
      <p class="sm2"><b>${tr('Prueba completa con 0,01 SOL')}</b> · ${tr('compra USDC y lo vende al momento para comprobar que todo funciona con dinero de verdad. Cuesta céntimos.')}</p>
      <button class="btn small" data-act="realSmoke" ${realBusy || smoke === 'busy' ? 'disabled' : ''}>${tr(smoke === 'busy' ? 'Probando… (hasta 1 min)' : 'Hacer la prueba')}</button>
      ${smoke && smoke !== 'busy' ? `<ul class="cklist one">${smoke.steps.map((x) => `<li class="ck ${x.ok ? 'ok' : 'no'}"><i aria-hidden="true">${x.ok ? '✓' : '✕'}</i>${tr(x.t, x.v ? Object.fromEntries(Object.entries(x.v).filter(([k]) => k !== 'sig').map(([k, v]) => [k, esc(String(v))])) : undefined)}${x.v?.sig ? ` · <a class="link" href="https://solscan.io/tx/${esc(x.v.sig)}" target="_blank" rel="noopener">Solscan</a>` : ''}</li>`).join('')}</ul>
        <p class="sm2 ${smoke.ok ? 'up' : 'down'}">${smoke.ok ? tr('Todo correcto. Costó {v} SOL.', { v: smoke.costSol.toFixed(5) }) : tr('Algo falló: no enciendas el modo automático hasta que la prueba salga bien.')}</p>` : ''}
    </div>
    <label class="chk big"><input type="checkbox" data-act="realMode" ${c.mode === 'auto' ? 'checked' : ''}> ${tr('Que el bot opere él solo con dinero real')}</label>
    <form class="cop" data-form="realCfg">
      <div class="row2">
        ${field('maxSol', 'Máximo por compra', c.maxSol, { min: 0.01, max: 2, step: 0.01, unit: 'SOL' })}
        ${field('maxPerDay', 'Compras al día', c.maxPerDay, { min: 1, max: 30, unit: '' })}
      </div>
      <div class="row2">
        ${field('maxDailyLossSol', 'Pérdida máxima al día', c.maxDailyLossSol, { min: 0.01, max: 10, step: 0.01, unit: 'SOL' })}
        ${field('maxOpen', 'Abiertas a la vez', c.maxOpen, { min: 1, max: 5, unit: '' })}
      </div>
      <p class="muted sm2">${tr('Si en un día pierde la cantidad máxima, el modo real se apaga solo. El stop de cada operación es el del bot (−6 % a −8 %), pero con dinero real se suma la comisión y el slippage.')}</p>
      <button class="btn small" type="submit">${tr('Guardar límites')}</button>
    </form>
    <button class="btn danger" data-act="realPanic">${tr('Pánico: apagar y vender todo')}</button>
    ${pos.length ? `<p class="sub-h">${tr('Abiertas con dinero real')}</p><ul class="rpos">${pos.map((p) => {
      const st = p.sellPending ? ['warn', tr('venta pendiente')] : p.pending ? ['info', tr('sin confirmar')] : p.orphan ? ['warn', tr('sin apuntar')] : null;
      return `<li><a class="sym" href="https://trade.padre.gg/trade/solana/${esc(p.addr)}" target="_blank" rel="noopener">${esc(p.symbol)}</a>
        <span class="num">${p.lamportsIn ? `${fmtSol(p.lamportsIn / 1e9)} SOL` : '—'}</span>
        ${st ? `<span class="tag ${st[0]}">${st[1]}</span>` : `<span class="muted">${time(p.at)}</span>`}
        <button class="link" data-act="realSellOne" data-addr="${esc(p.addr)}">${tr('Vender ya')}</button></li>`;
    }).join('')}</ul>` : ''}
    ${real.log.length ? `<p class="sub-h">${tr('Registro con dinero real')}</p><ul class="rlog">${real.log.slice().reverse().slice(0, 12).map((l) => `<li class="rl-${l.kind}"><span class="t num">${time(l.at)}</span><span class="kind">${tr(kindTxt[l.kind] || 'Aviso')}</span><span>${l.symbol ? `<b>${esc(l.symbol)}</b> ` : ''}${l.kind === 'sell' ? `<b class="num ${tone(l.pnl)}">${fmtSol(l.pnl, { sign: true })} SOL</b>` : l.kind === 'buy' || l.kind === 'withdraw' ? `${fmtSol(l.sol)} SOL` : ''} ${sayL(l)}${l.sig ? ` <a class="link" href="https://solscan.io/tx/${esc(l.sig)}" target="_blank" rel="noopener">${tr('ver')}</a>` : ''}</span></li>`).join('')}</ul>` : ''}
    <details class="rmore" data-key="rmore"><summary>${tr('Retirar, cerrar y copia de seguridad')}</summary>
      <form class="cop" data-form="realWithdraw">
        <p class="sm2">${tr('Se retira siempre a tu Phantom')}: <code class="addr">${esc(shortA(real.withdrawTo))}</code></p>
        <div class="row2">${field('sol', 'Cantidad', '', { min: 0.001, max: 1000, step: 0.001, unit: 'SOL' })}
        <label class="chk"><input type="checkbox" name="all"> ${tr('Todo')}</label></div>
        <label class="fld"><span class="fl">${tr('Contraseña')}</span><span class="fi"><input type="password" name="pw" autocomplete="current-password"></span></label>
        <button class="btn small" type="submit" ${realBusy ? 'disabled' : ''}>${tr('Retirar a mi Phantom')}</button>
      </form>
      <div class="rbtns"><button class="btn small" data-act="realLock">${tr('Cerrar la wallet ahora')}</button></div>
      <form class="cop" data-form="realKey">
        <label class="fld"><span class="fl">${tr('Contraseña (para ver la copia o borrar)')}</span><span class="fi"><input type="password" name="pw" autocomplete="current-password"></span></label>
        <div class="rbtns"><button class="btn small ghost" type="submit" value="export">${tr('Ver copia de seguridad')}</button><button class="btn small ghost danger" type="submit" value="delete">${tr('Borrar wallet vacía')}</button></div>
      </form>
      <form class="cop" data-form="realMove">
        <p class="sm2"><b>${tr(DESKTOP ? 'Llevarla a la extensión de Opera' : 'Llevarla a la app de escritorio')}</b></p>
        <p class="muted sm2">${tr('Se guarda un archivo con la clave cifrada con tu contraseña. Aquí se apaga para que nunca operen las dos a la vez. Necesita no tener posiciones abiertas.')}</p>
        <label class="fld"><span class="fl">${tr('Contraseña')}</span><span class="fi"><input type="password" name="pw" autocomplete="current-password"></span></label>
        <button class="btn small" type="submit" ${realBusy ? 'disabled' : ''}>${tr('Guardar archivo y apagar aquí')}</button>
      </form>
    </details>
    <p class="muted sm2">${tr('Con Opera cerrado no vigila nada. Si dejas posiciones abiertas y cierras, al volver tendrás que abrir la wallet para que el bot pueda venderlas.')}</p>
  </section>`;
}

function moveInForm() {
  return `<details class="rmore" data-key="movein"><summary>${tr(DESKTOP ? '¿Ya la tenías en la extensión? Tráela' : '¿La tenías en la app de escritorio? Tráela')}</summary>
    <form class="cop" data-form="realMoveIn">
      <label class="fld"><span class="fl">${tr('Archivo de la wallet del bot')}</span><span class="fi"><input type="file" name="file" accept=".json,application/json"></span></label>
      <label class="fld"><span class="fl">${tr('Contraseña de esa wallet')}</span><span class="fi"><input type="password" name="pw" autocomplete="current-password"></span></label>
      <button class="btn small" type="submit" ${realBusy ? 'disabled' : ''}>${tr('Traer wallet')}</button>
    </form></details>`;
}

// Lo que separa tus ganadoras de tus perdedoras, sacado de tus propias operaciones (práctica incluida).
const fmtFeat = (k, v) => {
  if (!Number.isFinite(v)) return '—';
  if (['r5', 'r1', 'liqMc'].includes(k)) return fmtPct(v * 100, 0);
  if (['h1', 'm5'].includes(k)) return fmtPct(v, 0, { sign: true });
  if (['turn', 'accel'].includes(k)) return `×${v.toFixed(1)}`;
  if (k === 'avg' || k === 'mc') return fmtCompact(v, '$');
  if (k === 'ageH') return v < 2 ? `${Math.round(v * 60)} min` : `${Math.round(v)} h`;
  return nota(v);
};
// ---------- Cómo le va de verdad (todas tus sesiones) ----------
const EXIT_SHORT = { guard: 'Guardián', tp: 'Objetivo', trail: 'Sigue al precio', stop: 'Stop', time: 'Sin movimiento', halt: 'Freno', manual: 'A mano', other: 'Otras' };
function perfBlock() {
  const every = [...(store.pastClosed || []), ...(store.session?.closed || [])].filter((c) => !c.shadow);
  const all = every.filter((c) => !c.train), nTrain = every.length - all.length;   // el entrenamiento compra peor a propósito: aquí no cuenta
  const P = perfStats(all);
  if (!P.n) return `<section class="side-s perf" data-tour="perf"><h3>${tr('Cómo le va de verdad')}</h3><p class="empty sm">${tr(nTrain ? 'Aquí solo cuentan las sesiones normales: el entrenamiento compra peor a propósito para aprender.' : 'Cuando cierre su primera operación verás aquí si gana de verdad, ya con comisiones.')}</p></section>`;
  const rel = Math.min(1, P.n / P.reliable);
  const exits = Object.entries(P.byExit).sort((a, b) => b[1].n - a[1].n);
  const maxN = Math.max(...exits.map(([, v]) => v.n));
  return `<section class="side-s perf" data-tour="perf">
    <h3>${tr('Cómo le va de verdad')}</h3>
    <p class="pf-head"><b class="num ${tone(P.expPct)}">${fmtPct(P.expPct, 1, { sign: true })}</b><span>${tr('de media por operación, ya con comisiones')}</span></p>
    <div class="pf-wl" role="img" aria-label="${esc(tr('{w} de aciertos', { w: fmtPct(P.winRate * 100, 0) }))}">
      <span class="w" style="flex:${P.winRate}"></span><span class="l" style="flex:${1 - P.winRate}"></span>
    </div>
    <dl class="pf-nums">
      <div><dt>${tr('Aciertos')}</dt><dd class="num">${fmtPct(P.winRate * 100, 0)}</dd></div>
      <div><dt>${tr('Si gana')}</dt><dd class="num up">${P.avgWinPct == null ? '—' : fmtPct(P.avgWinPct, 1, { sign: true })}</dd></div>
      <div><dt>${tr('Si pierde')}</dt><dd class="num down">${P.avgLossPct == null ? '—' : fmtPct(P.avgLossPct, 1, { sign: true })}</dd></div>
      <div><dt>${tr('Neto')}</dt><dd class="num ${tone(P.netSol)}">${fmtSol(P.netSol, { sign: true })} <small>SOL</small></dd></div>
    </dl>
    <ul class="pf-exits" aria-label="${esc(tr('Por qué vendió'))}">${exits.map(([k, v]) => `<li><span>${tr(EXIT_SHORT[k] || EXIT_SHORT.other)}</span><span class="pf-bar"><i style="width:${(v.n / maxN) * 100}%"></i></span><span class="num">${v.n}</span><span class="num ${tone(v.avg)}">${fmtPct(v.avg, 1, { sign: true })}</span></li>`).join('')}</ul>
    <div class="pf-rel">
      <span class="pf-rel-t"><i style="width:${(rel * 100).toFixed(1)}%" class="${rel >= 1 ? 'ok' : ''}"></i></span>
      <small>${rel >= 1 ? tr('{n} operaciones: ya es una muestra para fiarse', { n: P.n }) : tr('{n} de {m} operaciones: hasta ahí puede ser suerte', { n: P.n, m: P.reliable })}</small>
    </div>
    ${nTrain ? `<p class="muted sm2">${tr('Sin contar {n} operaciones de entrenamiento (sirven para aprender, no para medir).', { n: nTrain })}</p>` : ''}
  </section>`;
}

// ---------- Sombra: ¿acertó al descartar? ----------
function shadowBlock() {
  const s = store.session;
  const all = [...(store.pastClosed || []), ...(s?.shadowClosed || [])];
  const S = shadowStats(all);
  const open = Object.keys(s?.shadow || {}).length;
  if (!S.all.n && !open) return '';
  const row = (label, g, good) => g.n ? `<li><span>${tr(label)}</span><span class="sh-bar"><i class="w" style="flex:${g.win}"></i><i class="l" style="flex:${1 - g.win}"></i></span><b class="num ${tone(g.avg)}">${fmtPct(g.avg, 1, { sign: true })}</b><small>${good}</small></li>` : '';
  let verdict = '';
  if (S.vetoed.n >= 5 && S.vetoed.avg < 0) verdict = tr('Los vetos aciertan: lo que vetó habría perdido de media {p}.', { p: fmtPct(S.vetoed.avg, 1, { sign: true }) });
  if (S.scored.n >= 10 && S.scored.avg > 2) verdict += ' ' + tr('Ojo: lo que descartó por nota habría ganado {p} de media; puede que sea demasiado exigente (lo aprendido ya lo está corrigiendo).', { p: fmtPct(S.scored.avg, 1, { sign: true }) });
  else if (S.scored.n >= 10 && S.scored.avg <= 0) verdict += ' ' + tr('Y lo que descartó por nota habría perdido: el listón está bien puesto.');
  if (S.full.n >= 8 && S.full.avg > 2) verdict += ' ' + tr('Las buenas que no cupieron habrían ganado {p}: con más plazas abiertas ganaría más.', { p: fmtPct(S.full.avg, 1, { sign: true }) });
  if (S.late.n >= 5) verdict += ' ' + (S.late.avg < 0 ? tr('No entrar tarde le ahorró {p} por operación.', { p: fmtPct(-S.late.avg, 1) }) : tr('Las que dejó por llegar tarde habrían ganado {p}: quizá el límite del 6 % es estricto.', { p: fmtPct(S.late.avg, 1, { sign: true }) }));
  return `<section class="side-s shadowb" data-tour="shadow">
    <h3>${tr('Lo que descartó')}</h3>
    <p class="muted sm2">${tr('El cerebro Sombra sigue sin dinero las monedas que no compra, con las mismas salidas, y aprende también de ellas.')}${open ? ' ' + tr('Ahora sigue {n}.', { n: open }) : ''}</p>
    ${S.all.n ? `<ul class="sh">${row('Habría comprado', S.would, tr('{n} mientras no operabas', { n: S.would.n }))}${row('Vetadas', S.vetoed, tr('{n} vetadas', { n: S.vetoed.n }))}${row('Por nota baja', S.scored, tr('{n} descartadas', { n: S.scored.n }))}${row('Sin hueco', S.full, tr('{n} buenas que no cupieron', { n: S.full.n }))}${row('Llegaba tarde', S.late, tr('{n} con el precio ya movido', { n: S.late.n }))}</ul>` : ''}
    ${verdict ? `<p class="lr-min">${verdict.trim()}</p>` : ''}
  </section>`;
}

// ---------- Qué cerebros aciertan ----------
function brainScoreBlock() {
  const all = [...(store.pastClosed || []), ...(store.session?.closed || []), ...(store.session?.shadowClosed || [])];
  const B = brainScorecard(all);
  if (!B.n) return '';
  const head = `<h3>${tr('Qué cerebros aciertan')}</h3>`;
  if (!B.list.length) return `<section class="side-s bscore" data-tour="bscore">${head}<p class="muted sm2">${tr('Llevas {n} de {m} operaciones con notas guardadas. A partir de ahí verás qué cerebros ven venir las ganadoras.', { n: B.n, m: B.min })}</p></section>`;
  const cap = Math.max(4, ...B.list.map((b) => Math.abs(b.gap)));
  return `<section class="side-s bscore" data-tour="bscore">${head}
    <ul class="bs">${B.list.map((b) => { const w = (Math.min(Math.abs(b.gap), cap) / cap) * 50; return `<li>
      <span>${tr(AGENTS[b.key]?.name || b.key)}</span>
      <span class="bs-bar"><i class="${b.gap >= 0 ? 'up' : 'down'}" style="${b.gap >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%"></i></span>
      <b class="num ${tone(b.gap)}">${fmtPct(b.gap, 1, { sign: true })}</b></li>`; }).join('')}</ul>
    <p class="muted sm2">${tr('Lo que ganaron sus notas altas menos lo que ganaron sus notas bajas, en {n} operaciones. En verde, ese cerebro ve venir las ganadoras; en rojo, despista.', { n: B.n })}</p>
  </section>`;
}

// Aprender en segundo plano (solo en la app de escritorio): sin sesión, sigue monedas sin dinero para llegar entrenado.
function bgLearn() {
  if (!DESKTOP) return '';
  const on = store.config?.autoLearn !== false;
  const live = store.session && ['running', 'paused'].includes(store.session.status);
  const following = Object.keys(store.observer?.shadow || {}).length, learned = store.observedN || 0;
  const txt = !on ? tr('Apagado: solo aprende mientras opera.')
    : live ? tr('Se pausa mientras operas; vuelve al terminar la sesión.')
    : following ? tr('Ahora sigue {n} monedas sin dinero, sin comprar nada.', { n: following }) : tr('Buscando monedas que seguir sin dinero…');
  return `<div class="lr-bg${on && !live ? ' on' : ''}">
    <div class="lr-h"><b>${tr('Aprender en segundo plano')}</b><button class="switch" role="switch" aria-checked="${on}" data-act="autoLearnToggle" aria-label="${esc(tr('Aprender en segundo plano'))}"><i></i></button></div>
    <p>${txt}${learned ? ' ' + tr('Ya ha aprendido de {n} sin que operes.', { n: learned }) : ''}</p>
  </div>`;
}
const pts = (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2).replace('.', getLang() === 'en' ? '.' : ',')}`;
function learnBlock() {
  const all = [...(store.pastClosed || []), ...(store.session?.closed || []), ...(store.session?.shadowClosed || [])];
  const on = (store.session && ['running', 'paused'].includes(store.session.status) ? store.session.config : store.config)?.learn !== false;
  const M = learnModel(all);
  const nBad = Object.keys(M.badCreators).length;
  const banned = Object.values(store.session?.seen || {}).filter((t) => t > Date.now()).length;
  const sw = `<button class="switch" role="switch" aria-checked="${on}" data-act="learnToggle"><i></i><span>${tr(on ? 'Aprende solo' : 'Aprendizaje apagado')}</span></button>`;
  const head = `<header class="lr-h"><h3>${tr('Lo que ha aprendido')}</h3>${sw}</header>`;
  if (!all.length) return `<section class="side-s learn" data-tour="learn">${head}<p class="muted sm2">${tr('Cada operación que cierre le enseña algo. Con {m} empieza a corregirse solo: sube o baja la nota de las monedas parecidas a sus ganadoras o perdedoras.', { m: LEARN_MIN })}</p>${bgLearn()}</section>`;
  const trust = Math.round(M.trust * 100);
  const lines = [];
  for (const g of M.signals) lines.push(`<li><span class="lr-k">${esc(tr(g.label))}</span><span class="lr-v">${tr(g.gap > 0 ? 'más alto, sube la nota' : 'más alto, baja la nota')}</span><b class="num ${tone(g.w)}">±${pts(Math.abs(g.w)).slice(1)}</b></li>`);
  for (const v of Object.values(M.src)) lines.push(`<li><span class="lr-k">${esc(tr(v.label))}</span><span class="lr-v">${fmtPct(v.avg, 1, { sign: true })}</span><b class="num ${tone(v.w)}">${pts(v.w)}</b></li>`);
  return `<section class="side-s learn${on ? '' : ' off'}" data-tour="learn">${head}
    ${M.n < M.min
      ? `<div class="lr-prog"><span class="pf-rel-t"><i style="width:${(M.n / M.min) * 100}%"></i></span><small>${tr('{n} de {m} operaciones para empezar a corregirse', { n: M.n, m: M.min })}</small></div>`
      : `<div class="lr-trust"><span class="lr-ring" style="--p:${trust}" aria-hidden="true"></span><p><b>${tr('Se fía un {p} % de lo aprendido', { p: trust })}</b><span>${tr('con {n} operaciones; con más, se fía más', { n: M.n })}</span></p></div>
        ${lines.length ? `<p class="lr-sub">${tr('Así cambia la nota de una moneda nueva (hasta ±0,04 cada señal):')}</p><ul class="lr">${lines.join('')}</ul>` : `<p class="muted sm2">${tr('Todavía no ve diferencias claras entre sus ganadoras y sus perdedoras: no toca nada.')}</p>`}
        ${M.exit.armPct || M.exit.holdMul ? `<p class="lr-min">${[M.exit.armPct ? tr('Protege antes: {p} de sus perdedoras llegaron a ir ganando un 5 %, así que sigue al precio desde +{a} %.', { p: fmtPct(M.exit.armWhy * 100, 0), a: M.exit.armPct }) : '', M.exit.holdMul ? tr('Sale antes de las que no se mueven: las que vendía por tiempo perdían de media {p}.', { p: fmtPct(M.exit.holdWhy, 1, { sign: true }) }) : ''].filter(Boolean).join(' ')}</p>` : ''}
        ${M.minWhy ? `<p class="lr-min">${M.minWhy.kind === 'up' ? tr('Sube el listón {d}: sus compras con la nota más justa pierden de media {p}.', { d: pts(M.minAdj), p: fmtPct(M.minWhy.avg, 1, { sign: true }) }) : tr('Baja el listón {d}: hasta sus compras con la nota más justa ganan {p}.', { d: pts(M.minAdj), p: fmtPct(M.minWhy.avg, 1, { sign: true }) })}</p>` : ''}`}
    ${nBad || banned ? `<ul class="lr-mem">${banned ? `<li>${tr(banned === 1 ? '1 moneda castigada 6 h tras perder con un stop' : '{n} monedas castigadas 6 h tras perder con un stop', { n: banned })}</li>` : ''}${nBad ? `<li>${tr(nBad === 1 ? '1 creador que ya le hizo perder: resta a sus monedas' : '{n} creadores que ya le hicieron perder: resta a sus monedas', { n: nBad })}</li>` : ''}</ul>` : ''}
    ${on ? '' : `<p class="muted sm2">${tr('Apagado: decide solo con las reglas fijas. Lo aprendido se guarda igualmente.')}</p>`}
    ${bgLearn()}
  </section>`;
}

// Avisos al móvil por Telegram: tu propio bot (gratis), solo para recibir los avisos de Blankfire.
function phoneBlock() {
  const on = !!keys?.telegram;
  return `<details class="side-s adv tg" data-key="phone"><summary>${tr('Avisos al móvil')}<span class="muted">${tr(on ? 'Conectado' : 'Telegram, gratis')}</span></summary>
    ${on ? `<p class="hint">${tr('Te llegan a Telegram los mismos avisos que en el PC: stops, ventas pendientes, frenos y compras reales.')}</p>
      <div class="rbtns"><button class="btn small" data-act="tgTest">${tr('Mandar un aviso de prueba')}</button><button class="btn small ghost" data-act="tgOff">${tr('Desconectar')}</button></div>`
    : `<ol class="steps">
        <li>${tr('En Telegram, abre @BotFather, escribe /newbot y ponle un nombre (lo creas tú).')}</li>
        <li>${tr('Copia el token que te da (números, dos puntos y letras).')}</li>
        <li>${tr('Abre tu bot nuevo y escríbele «hola».')}</li>
        <li>${tr('Pega aquí el token y pulsa Conectar.')}</li>
      </ol>
      <form class="cop" data-form="tg"><label class="fld"><span class="fl">${tr('Token de tu bot')}</span><span class="fi"><input name="token" type="password" autocomplete="off" spellcheck="false" placeholder="123456789:AA…"></span><small>${tr('Se guarda aparte de tus datos y solo se usa para mandarte avisos a ti.')}</small></label>
        <button class="btn small primary" type="submit">${tr('Conectar')}</button></form>`}
  </details>`;
}

// ---------- Límites y filtros ----------
function field(name, label, value, { min, max, step = 1, unit = '', disabled = false, note = '' } = {}) {
  return `<label class="fld"><span class="fl">${tr(label)}</span>
    <span class="fi"><input type="number" name="${name}" value="${value}" min="${min}" max="${max}" step="${step}" inputmode="decimal" ${disabled ? 'disabled' : ''}><em>${tr(unit)}</em></span>
    ${note ? `<small>${tr(note)}</small>` : ''}</label>`;
}
function limits(cfg, live) {
  const f = cfg.filters;
  return `<details class="side-s adv" data-key="adv"><summary>${tr('Ajustes avanzados')}<span class="muted">${tr(PACE_TXT[cfg.pace]?.[0] || 'Equilibrado')}</span></summary><form class="limits" data-form="cfg" novalidate>
    <p class="hint">${tr('Elegir un ritmo ya los ajusta todos. Toca esto solo si sabes lo que cambias.')}</p>
    <label class="chk"><input type="checkbox" name="padreCosts" ${cfg.costModel === 'padre' ? 'checked' : ''}> ${tr('Simular con las comisiones de mi Padre (en vez de las de la wallet del bot)')}</label>
    ${live ? field('budgetSol', 'Saldo de la sesión', cfg.budgetSol, { min: 0.1, max: 1000, step: 0.1, unit: 'SOL', disabled: true, note: 'Fijo hasta que termine la sesión.' }) : ''}
    <label class="fld"><span class="fl">${tr('Stop duro')}</span>
      <span class="fr"><span class="ends" aria-hidden="true">−6</span><input type="range" name="stopPct" min="${STOP_MIN}" max="${STOP_MAX}" step="0.5" value="${cfg.stopPct}" style="--p:${((cfg.stopPct - STOP_MIN) / (STOP_MAX - STOP_MIN)) * 100}%" aria-valuetext="${fmtPct(-cfg.stopPct, 1)}"><span class="ends" aria-hidden="true">−8</span><output class="num">${fmtPct(-cfg.stopPct, 1)}</output></span>
      <small>${tr('Siempre entre −6 % y −8 %. Se revisa cada 30 s: en una caída brusca puede salir algo peor.')}</small></label>
    ${live ? costBox(cfg) : ''}
    <div class="row2">
      ${field('sizePct', 'Cada entrada', cfg.sizePct, { min: 2, max: 40, unit: '% del saldo' })}
      ${field('maxOpen', 'A la vez', cfg.maxOpen, { min: 1, max: 6, unit: 'posiciones' })}
    </div>
    <div class="row2">
      ${field('tpPct', 'Objetivo', cfg.tpPct, { min: 10, max: 300, unit: '%' })}
      ${field('maxLossPct', 'Freno de la sesión', cfg.maxLossPct, { min: 5, max: 60, unit: '% de pérdida' })}
    </div>
    <div class="row2">
      ${field('trailPct', 'Giro desde el máximo', cfg.trailPct, { min: 4, max: 30, unit: '%' })}
      ${field('maxHoldMin', 'Tiempo máximo', cfg.maxHoldMin, { min: 5, max: 480, unit: 'min' })}
    </div>
    <div class="row2">
      ${field('maxCostPct', 'Coste máximo ida y vuelta', cfg.maxCostPct, { min: 2, max: 15, step: 0.5, unit: '%' })}
      ${field('maxImpactPct', 'Impacto máximo', cfg.maxImpactPct, { min: 0.5, max: 10, step: 0.5, unit: '%' })}
    </div>
    <details class="filters" data-key="restr">
      <summary>${tr('Restricciones: cuándo no compra')}</summary>
      <div class="row2">
        ${field('maxLossStreak', 'Pérdidas seguidas', cfg.maxLossStreak, { min: 0, max: 10, unit: 'y descansa', note: '0 = nunca descansa' })}
        ${field('streakPauseMin', 'Descanso', cfg.streakPauseMin, { min: 0, max: 240, unit: 'min' })}
      </div>
      ${field('solDropPct', 'No comprar si SOL cae en 1 h más de', cfg.solDropPct, { min: 0, max: 20, step: 0.5, unit: '%', note: '0 = no mirar el mercado' })}
      <label class="chk"><input type="checkbox" name="avoidBadHours" ${cfg.avoidBadHours ? 'checked' : ''}> ${tr('No comprar en las horas en que el bot pierde de forma clara')}</label>
      <p class="muted">${tr('Una hora cuenta como mala con al menos 4 operaciones, saldo negativo y menos de un 35 % de aciertos (sumando sesiones anteriores).')}</p>
    </details>
    <details class="filters" data-key="filters">
      <summary>${tr('Filtros para saltarse monedas')}</summary>
      <div class="row2">
        ${field('f.minLiqUsd', 'Liquidez mínima', f.minLiqUsd, { min: 0, max: 1e8, step: 1000, unit: 'USD' })}
        ${field('f.minVolH1Usd', 'Volumen 1 h mínimo', f.minVolH1Usd, { min: 0, max: 1e9, step: 1000, unit: 'USD' })}
      </div>
      <div class="row2">
        ${field('f.minMcUsd', 'Market cap mínimo', f.minMcUsd, { min: 0, max: 1e10, step: 1000, unit: 'USD' })}
        ${field('f.maxMcUsd', 'Market cap máximo', f.maxMcUsd, { min: 1e4, max: 1e11, step: 10000, unit: 'USD' })}
      </div>
      <div class="row2">
        ${field('f.minAgeMin', 'Edad mínima', f.minAgeMin, { min: 0, max: 1440, unit: 'min' })}
        ${field('f.maxAgeH', 'Edad máxima', f.maxAgeH, { min: 1, max: 8760, unit: 'h' })}
      </div>
      <div class="row2">
        ${field('f.maxH1Pct', 'Saltar si ya subió en 1 h más de', f.maxH1Pct, { min: 20, max: 10000, step: 10, unit: '%' })}
        ${field('f.minTxnsH1', 'Operaciones 1 h mínimas', f.minTxnsH1, { min: 0, max: 100000, step: 10, unit: 'órdenes' })}
      </div>
      <label class="chk"><input type="checkbox" name="f.needSocials" ${f.needSocials ? 'checked' : ''}> ${tr('Saltar monedas sin web ni redes')}</label>
      <label class="chk"><input type="checkbox" name="f.needSafety" ${f.needSafety ? 'checked' : ''}> ${tr('Saltar monedas sin informe de seguridad (RugCheck)')}</label>
      <p class="muted">${tr('Siempre veta: autoridad de emisión o de congelar activa, impuestos ocultos, creador con rugs, una wallet con más del 25 %, liquidez ridícula, copias de monedas famosas y gráficos con dibujo de rug.')}</p>
    </details>
    <button class="btn small" type="submit">${tr(live ? 'Aplicar a esta sesión' : 'Guardar')}</button>
  </form></details>`;
}

// ---------- Sin sesión: empezar en tres decisiones ----------
const PACE_TXT = {
  calm: ['Prudente', 'Pocas operaciones, muy elegidas. Aguanta hasta 45 min.'],
  balanced: ['Equilibrado', 'Lo recomendado para empezar. Sale antes y mira cada minuto.'],
  fast: ['Rápido', 'Muchas operaciones cortas. Cada una paga comisiones: solo compensa si acierta más.'],
};
function paceRow(k, cfg) {
  const p = PACES[k], on = cfg.pace === k, t = paceTimes({ pace: k }, DESKTOP);
  return `<label class="pace ${on ? 'on' : ''}">
    <input type="radio" name="pace" value="${k}" ${on ? 'checked' : ''}>
    <span class="pace-t"><b>${tr(PACE_TXT[k][0])}</b><span>${tr(PACE_TXT[k][1])}</span></span>
    <span class="pace-n num"><span>${tr('mira cada {s}', { s: fmtDuration(t.scanMs) })}</span><span>${fmtPct(p.tpPct, 0, { sign: true })} / ${fmtPct(-p.stopPct, 0)}</span></span>
  </label>`;
}
// ¿Qué ritmo habría ganado hace un rato? (velas de 1 min de las monedas que se mueven ahora)
function btBlock() {
  if (!bt) return `<div class="bt"><button type="button" class="btn small line" data-act="backtest" ${btBusy ? 'disabled aria-busy="true"' : ''}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 13h12M4 10l3-3 2 2 4-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${tr(btBusy ? 'Mirando las últimas 6 h… (tarda ~20 s)' : '¿Qué ritmo habría ganado en las últimas 6 h?')}</button></div>`;
  if (bt.error) return `<div class="bt"><p class="warnp">${esc(bt.error)}</p></div>`;
  const row = (k) => { const r = bt.paces[k]; return `<tr class="${bt.best === k ? 'win' : ''}"><th>${tr(PACE_TXT[k][0])}</th><td class="num">${r.trades}</td><td class="num">${r.winRate == null ? '—' : fmtPct(r.winRate, 0)}</td><td class="num ${tone(r.totalPct)}">${r.trades ? fmtPct(r.totalPct, 1, { sign: true }) : '—'}</td></tr>`; };
  return `<div class="bt">
    <table class="bt-t"><thead><tr><th></th><th>${tr('Operaciones')}</th><th>${tr('Aciertos')}</th><th>${tr('Resultado')}</th></tr></thead><tbody>${['calm', 'balanced', 'fast'].map(row).join('')}</tbody></table>
    <p class="muted sm2">${bt.best ? tr('En las últimas {h} h, con {n} monedas, habría ganado más «{p}».', { h: bt.hours, n: bt.coins, p: tr(PACE_TXT[bt.best][0]) }) : tr('En las últimas {h} h ningún ritmo habría ganado tras comisiones. Es una señal para esperar.', { h: bt.hours })} ${tr('Aproximado: imita la entrada con el gráfico (sin flujo de órdenes ni wallets); las salidas y las comisiones sí son las del bot.')}</p>
  </div>`;
}
function intro(cfg, past) {
  const steps = [
    ['Restricciones', 'No mira nada tras una racha de pérdidas, con SOL cayendo o en tus horas malas.'],
    ['Filtros', 'Descarta lo que no cumple tus mínimos: liquidez, market cap, edad, volumen, operaciones, redes.'],
    ...AGENT_ORDER.map((k) => [AGENTS[k].name, AGENTS[k].what]),
    ['Ejecutor', 'Junta las notas (35 % dinero, 25 % tendencias, 40 % debate, que ya incluye seguridad e indicadores) y solo compra si pasa el mínimo, nadie veta y hay ruta.'],
  ];
  const care = [
    'Ningún filtro ve el futuro: un rug puede llegar después de comprar. El stop es lo único que te protege.',
    'En caídas bruscas el stop sale peor de lo marcado: el precio llega con segundos de retraso.',
    'Más operaciones no es más ganancia: cada una paga comisiones. Los bots de los vídeos enseñan las rachas buenas, no la cuenta del mes.',
    'RugCheck puede equivocarse o no responder. Sin su informe, el bot no compra (puedes cambiarlo en Ajustes avanzados).',
    'Una racha buena en práctica no garantiza nada con dinero real: empieza con muy poco y súbelo despacio.',
    DESKTOP ? 'Con el PC apagado o la app cerrada (Salir en la bandeja) no vigila nada. Antes de apagar, pulsa «Terminar y cerrar todo» o vende tú.' : 'Con Opera cerrado no vigila nada. Antes de apagar el PC, pulsa «Terminar y cerrar todo» o vende tú. La app de escritorio lo vigila sin Opera.',
  ];
  return `<section class="intro">
    <h2>${tr('Pon a prueba el bot')}</h2>
    <p class="lede">${tr('No tienes que pasarle monedas: al activarlo busca él solo entre las más activas de Solana, las filtra, las debate y decide. Practica con SOL de mentira y las mismas comisiones que pagaría de verdad; cuando vaya en positivo, se desbloquea el dinero real.')}</p>
    <form id="startForm" data-form="start" class="start">
      <div class="q" data-tour="budget">
        <label class="ql" for="budgetSol">${tr('¿Con cuánto practicas?')}</label>
        <p class="qh" id="budgetHint">${money?.solEur ? tr('Pon lo mismo que piensas meter de verdad. Hoy 1 SOL son {e}: 20 € son {s} SOL.', { e: `${money.solEur.toFixed(0)} €`, s: fmtSol(20 / money.solEur) }) : tr('Pon lo mismo que piensas meter de verdad.')}</p>
        <div class="budget-r">
          <span class="fi big"><input id="budgetSol" type="text" name="budgetSol" form="startForm" value="${esc(budgetDraft ?? String(cfg.budgetSol).replace('.', getLang() === 'en' ? '.' : ','))}" inputmode="decimal" autocomplete="off" spellcheck="false" aria-describedby="budgetHint"><em>SOL</em></span>
          ${money?.solEur ? `<button type="button" class="btn small ghost" data-act="eur20">${tr('Usar 20 €')}</button>` : ''}
          ${money?.solEur ? `<span class="muted sm">≈ <span class="num" data-ref="eur">${((parseSol(budgetDraft) ?? cfg.budgetSol) * money.solEur).toFixed(0)} €</span></span>` : ''}
        </div>
      </div>
      <fieldset class="q">
        <legend class="ql">${tr('¿A qué ritmo?')}</legend>
        ${!DESKTOP ? `<p class="qh">${tr('En Opera mira como mucho cada 30 s. En la app de escritorio, «Rápido» va de verdad rápido.')}</p>` : ''}
        <div class="paces" data-tour="paces">${['calm', 'balanced', 'fast'].map((k) => paceRow(k, cfg)).join('')}</div>
        ${btBlock()}
      </fieldset>
      ${costBox(cfg)}
      <div class="starts">
        <button class="btn primary big" data-tour="start" type="submit" name="mode" value="run">${tr('Arrancar práctica')}</button>
        <div class="train-cta" data-tour="train">
          <button class="btn big train" type="submit" name="mode" value="train"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 14.5 7.5 9l3 3L17 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M12.5 5H17v4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>${tr('Entrenar')}</button>
          <p>${tr('Opera mucho y rápido para aprender antes: entradas pequeñas, hasta {n} a la vez, salidas cortas. No cuenta para el dinero real y nunca se copia.', { n: 5 })}</p>
        </div>
      </div>
    </form>
    ${brainPreview()}
    <h3>${tr('Ten cuidado con')}</h3>
    <ul class="care" data-tour="care">${care.map((c) => `<li>${tr(c)}</li>`).join('')}</ul>
    <details class="how" data-key="how"><summary>${tr('Cómo decide, paso a paso')}</summary>
      <ol class="flow">${steps.map(([n, w]) => `<li><b>${tr(n)}</b><span>${tr(w)}</span></li>`).join('')}</ol>
    </details>
    ${past?.length ? `<h3>${tr('Sesiones anteriores')}</h3><ul class="past">${past.slice(0, 6).map((p) => `<li><span>${day(p.startedAt)}</span><span class="num">${fmtSol(p.budgetSol)} → ${fmtSol(p.balance)} SOL</span><span class="num ${tone(p.balance - p.budgetSol)}">${fmtPct((p.balance / p.budgetSol - 1) * 100, 1, { sign: true })}</span><span>${tr(p.trades === 1 ? '1 operación' : '{n} operaciones', { n: p.trades })}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}

// Saldo escrito a mano: admite coma o punto («0,25» y «0.25») y no se pierde al repintar.
let budgetDraft = null;
function parseSol(v) {
  if (v == null) return null;
  const t = String(v).trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const budgetIn = () => parseSol($('input[name="budgetSol"][form="startForm"]')?.value);

// ---------- Recorrido guiado ----------
function tourCtx() {
  const s = store?.session, live = !!s && ['running', 'paused'].includes(s.status);
  const cfg = { ...BOT_DEFAULTS, ...((live ? s.config : store?.config) || {}) };
  return {
    live, paceName: PACE_TXT[cfg.pace]?.[0] || 'Equilibrado', scanSec: paceTimes(cfg, DESKTOP).scanMs / 1e3,
    stopPct: cfg.stopPct, maxLossPct: cfg.maxLossPct, unlock: COPILOT_UNLOCK.trades,
    councilNames: COUNCIL.map((k) => AGENTS[k].name),
    paceList: [['Prudente', 'calm', 'calm'], ['Equilibrado', 'balanced', 'bal'], ['Rápido', 'fast', 'fast']].map(([n, k, c]) => [n, paceTimes({ pace: k }, DESKTOP).scanMs / 1e3, c]),
  };
}
const tourMode = () => (store?.session && ['running', 'paused'].includes(store.session.status) ? 'live' : 'intro');
function openTour() { startTour(tourMode(), tourCtx()); }
// La primera vez en cada pantalla (antes de arrancar y con el bot en marcha) se abre solo.
function maybeTour() {
  if (navigator.webdriver || tourOpen() || tourSeen(tourMode())) return;
  setTimeout(() => { if (!tourOpen() && !document.hidden) openTour(); }, 700);
}

// ---------- Pintar ----------
function render() {
  if (!store) return;
  const s = store.session, live = s && ['running', 'paused'].includes(s.status);
  // Configuración completa aunque lo guardado esté a medias (versiones viejas o datos tocados a mano).
  const raw = (live ? s.config : store.config) || {};
  const cfg = { ...BOT_DEFAULTS, ...raw, filters: { ...BOT_DEFAULTS.filters, ...(raw.filters || {}) } };
  // No repintar mientras escribes en un formulario (se perdería lo escrito).
  const ae = document.activeElement;
  if (ae && $('#app').contains(ae) && ae.form && ['cfg', 'start', 'copilot', 'realCreate', 'realUnlock', 'realCfg', 'realWithdraw', 'realKey', 'realMove', 'realMoveIn', 'tg'].includes(ae.form.dataset.form) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !['radio', 'checkbox', 'submit', 'button', 'file'].includes(ae.type)) return;   // no pisar lo que escribe
  $('#app').innerHTML = `${header(s)}
    ${s ? ledger(s) : ''}
    <main class="grid">
      <div class="main-col">${s ? brainMap(s) + stream(s) : intro(cfg, store.past)}${s && !live ? intro(cfg, store.past) : ''}</div>
      <aside class="side">${s ? positions(s) : ''}${perfBlock()}${moneyPath()}${copilotGate(store).ok ? copilotBlock() + realBlock() : ''}${s ? recaps(s) : ''}${brainScoreBlock()}${learnBlock()}${shadowBlock()}${phoneBlock()}${limits(cfg, live)}</aside>
    </main>`;
  for (const d of document.querySelectorAll('#app details[data-key]')) d.open = detailsOpen.has(d.dataset.key);
  document.title = `Blankfire · ${tr('Bot de práctica')}`;
}

function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 3200);
}

function readCfg(form) {
  const out = { filters: {} };
  for (const el of form.querySelectorAll('input[name]')) {
    if (el.disabled) continue;
    if (el.type !== 'checkbox' && (el.value.trim() === '' || !Number.isFinite(Number(el.value)))) continue;   // vacío: se queda como estaba
    if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; continue; }
    const v = el.type === 'checkbox' ? el.checked : Number(el.value);
    if (el.name === 'padreCosts') { out.costModel = v ? 'padre' : 'wallet'; continue; }
    if (el.name.startsWith('f.')) out.filters[el.name.slice(2)] = v; else out[el.name] = v;
  }
  return out;
}

async function act(type, extra = {}) {
  const r = await send({ type, ...extra });
  if (!r.ok) { toast(r.error || tr('Algo falló.'), true); return null; }
  store = r.data; render();
  return r.data;
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'toggle') { const id = b.dataset.id; open.has(id) ? open.delete(id) : open.add(id); render(); return; }
  if (a === 'filter') { filter = b.dataset.f; render(); return; }
  if (a === 'tour') { openTour(); return; }
  if (a === 'autoLearnToggle') {
    const cur = store.config?.autoLearn !== false;
    await act('botConfig', { config: { autoLearn: !cur } });
    toast(tr(cur ? 'Ya no aprende en segundo plano' : 'Aprenderá en segundo plano mientras la app esté abierta'));
    return;
  }
  if (a === 'learnToggle') {
    const live = store.session && ['running', 'paused'].includes(store.session.status);
    const cur = (live ? store.session.config : store.config)?.learn !== false;
    await act('botConfig', { config: { learn: !cur } });
    toast(tr(cur ? 'Aprendizaje apagado: decide solo con las reglas fijas' : 'Aprendizaje encendido'));
    return;
  }
  if (a === 'lang') {
    const next = getLang() === 'en' ? 'es' : 'en';
    setLang(next); document.documentElement.lang = next;
    await send({ type: 'saveSettings', settings: { lang: next } });
    render(); return;
  }
  if (a === 'pause') return act('botPause');
  if (a === 'resume') return act('botResume');
  if (a === 'stop') {
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = tr('¿Seguro? Pulsa otra vez'); setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = tr('Terminar y cerrar todo'); } }, 4000); return; }
    await act('botStop'); toast(tr('Sesión terminada. Tienes el resumen a la derecha.')); return;
  }
  if (a === 'sell') { b.disabled = true; await act('botSell', { key: b.dataset.key }); return; }
  if (a === 'copyAddr') { try { await navigator.clipboard.writeText(real.address); toast(tr('Dirección copiada.')); } catch { toast(real.address); } return; }
  if (a === 'copySecret') { try { await navigator.clipboard.writeText(realBackup.backup); toast(tr('Copiada. Pégala en un sitio seguro y borra el portapapeles.')); } catch { /* selección manual */ } return; }
  if (a === 'backupDone') { if (!$('[data-ref="savedOk"]')?.checked) { toast(tr('Marca que la has guardado.'), true); return; } realBackup = null; await loadReal(); return; }
  if (a === 'realMode') { const r = await realAct('realConfig', { config: { mode: b.checked ? 'auto' : 'off' } }); if (!r) b.checked = !b.checked; return; }
  if (a === 'realPanic') {
    if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = tr('¿Seguro? Pulsa otra vez'); setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; b.textContent = tr('Pánico: apagar y vender todo'); } }, 4000); return; }
    realBusy = true; render(); await realAct('realPanic'); realBusy = false; toast(tr('Modo real apagado. Vendiendo lo abierto.')); return;
  }
  if (a === 'realLock') { await realAct('realLock'); return; }
  if (a === 'realReclaim') { await realAct('realReclaim'); return; }
  if (a === 'eur20' && money?.solEur) { const i = $('input[name="budgetSol"][form="startForm"]'); if (i) { i.value = (Math.round((20 / money.solEur) * 100) / 100).toFixed(2).replace('.', getLang() === 'en' ? '.' : ','); i.dispatchEvent(new Event('input', { bubbles: true })); } return; }
  if (a === 'backtest') { btBusy = true; render(); const r = await send({ type: 'botBacktest' }); btBusy = false; bt = r.ok ? r.data : { error: r.error }; render(); return; }
  if (a === 'realSmoke') { smoke = 'busy'; render(); const r = await send({ type: 'realSmoke' }); smoke = r.ok ? r.data : { ok: false, steps: [{ t: 'falló: {e}', ok: false, v: { e: r.error } }], costSol: 0 }; await loadReal(); return; }
  if (a === 'tgTest') { const r = await send({ type: 'botTgTest' }); toast(r.ok ? tr('Enviado: mira Telegram.') : r.error, !r.ok); return; }
  if (a === 'tgOff') { const r = await send({ type: 'botTgOff' }); if (r.ok) { keys = { ...keys, telegram: false }; render(); } return; }
  if (a === 'realSellOne') { b.disabled = true; b.textContent = tr('Vendiendo…'); await realAct('realSellOne', { addr: b.dataset.addr }); return; }

  if (a === 'scan') { busy = true; render(); await act('botScanNow'); busy = false; render(); }
});

// Campos numéricos: vacío o inválido = se queda como estaba (nunca se guarda un cero sin querer).
const numIn = (el) => (el && el.value.trim() !== '' && Number.isFinite(Number(el.value)) ? Number(el.value) : undefined);
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'cfg') { const r = await act('botConfig', { config: readCfg(e.target) }); if (r) toast(tr('Guardado.')); }
  if (f === 'realCreate') {
    const t = e.target;
    if (t.pw.value !== t.pw2.value) { toast(tr('Las contraseñas no coinciden.'), true); return; }
    if (!t.risk.checked) { toast(tr('Marca que entiendes el riesgo.'), true); return; }
    const btn = t.querySelector('button[type="submit"]'), label = btn.textContent;
    btn.disabled = true; btn.textContent = tr('Creando…');
    const r = await send({ type: 'realCreate', password: t.pw.value, withdrawTo: t.to.value });
    btn.disabled = false; btn.textContent = label;
    if (!r.ok) { toast(r.error, true); return; }
    realBackup = r.data; document.activeElement?.blur(); await loadReal(); return;
  }
  if (f === 'realKey') {
    const pw = e.target.pw.value, what = e.submitter?.value;
    if (!pw) { toast(tr('Escribe la contraseña.'), true); return; }
    if (what === 'export') { const r = await send({ type: 'realExport', password: pw }); if (r.ok) { realBackup = { backup: r.data.backup, address: real.address }; e.target.reset(); render(); } else toast(r.error, true); }
    else { const r = await realAct('realDelete', { password: pw }); if (r) toast(tr('Wallet del bot borrada.')); }
    return;
  }
  if (f === 'tg') {
    const token = e.target.token.value.trim();
    if (!token) { toast(tr('Pega el token de tu bot.'), true); return; }
    // En Opera el permiso para hablar con Telegram se pide aquí, con tu clic.
    const granted = await chrome.permissions.request({ origins: ['https://api.telegram.org/*'] }).catch(() => false);
    if (!granted) { toast(tr('Sin el permiso para Telegram no puedo mandarte avisos.'), true); return; }
    const r = await send({ type: 'saveKeys', tgToken: token });
    if (!r.ok) { toast(r.error, true); return; }
    keys = { ...keys, telegram: r.data.telegram }; e.target.reset(); document.activeElement?.blur?.();
    toast(tr('Conectado: te he mandado un mensaje a Telegram.')); render(); return;
  }
  if (f === 'realMove') {
    const t = e.target, pw = t.pw.value;
    if (!pw) { toast(tr('Escribe la contraseña.'), true); return; }
    const r = await send({ type: 'realMoveOut', password: pw });
    if (!r.ok) { toast(r.error, true); return; }
    const blob = new Blob([JSON.stringify(r.data.bundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `blankfire-wallet-bot-${r.data.bundle.address.slice(0, 6)}.json`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    t.reset(); toast(tr('Archivo guardado. Ábrelo en el otro sitio con «Traer wallet».')); await loadReal(); return;
  }
  if (f === 'realMoveIn') {
    const t = e.target, file = t.file.files?.[0];
    if (!file) { toast(tr('Elige el archivo de la wallet del bot.'), true); return; }
    if (file.size > 20000) { toast(tr('Ese archivo no es una wallet del bot de Blankfire.'), true); return; }
    const text = await file.text();
    const r = await realAct('realMoveIn', { bundle: text, password: t.pw.value });
    if (r) toast(tr('Wallet traída y abierta. El modo real sigue apagado hasta que lo enciendas.'));
    return;
  }
  if (f === 'realUnlock') { const btn = e.target.querySelector('button'); btn.disabled = true; const r = await realAct('realUnlock', { password: e.target.pw.value }); btn.disabled = false; if (r) toast(tr(DESKTOP ? 'Wallet abierta hasta que salgas de la app.' : 'Wallet abierta hasta que cierres Opera.')); return; }
  if (f === 'realCfg') { const t = e.target; const r = await realAct('realConfig', { config: defined({ maxSol: numIn(t.maxSol), maxPerDay: numIn(t.maxPerDay), maxDailyLossSol: numIn(t.maxDailyLossSol), maxOpen: numIn(t.maxOpen) }) }); if (r) toast(tr('Guardado.')); return; }
  if (f === 'realWithdraw') { const t = e.target, btn = t.querySelector('button[type="submit"]'); btn.disabled = true; const r = await realAct('realWithdraw', { sol: Number(t.sol.value), all: t.all.checked, password: t.pw.value }); btn.disabled = false; if (r) toast(tr('Retirado a tu Phantom.')); return; }
  if (f === 'copilot') { const t = e.target; const r = await act('botCopilot', { copilot: defined({ on: t.on.checked, maxSol: numIn(t.maxSol), maxPerDay: numIn(t.maxPerDay), ttlMin: numIn(t.ttlMin) }) }); if (r) toast(tr('Guardado.')); }
  if (f === 'start') {
    const budget = budgetIn();
    // Un saldo vacío o mal escrito no arranca con el mínimo a escondidas.
    if (!(budget >= 0.05 && budget <= 1000)) { toast(tr('Escribe un saldo entre 0,05 y 1000 SOL (por ejemplo 0,25).'), true); $('#budgetSol')?.focus(); return; }
    budgetDraft = null;
    const form = $('form[data-form="cfg"]');
    document.activeElement?.blur?.();
    await act('botStart', { config: { ...(form ? readCfg(form) : {}), budgetSol: budget }, train: e.submitter?.value === 'train' });
  }
});
document.addEventListener('input', (e) => {
  if (e.target.name === 'stopPct') {
    const v = Number(e.target.value), o = e.target.parentElement.querySelector('output');
    if (o) o.textContent = fmtPct(-v, 1);
    e.target.style.setProperty('--p', `${((v - STOP_MIN) / (STOP_MAX - STOP_MIN)) * 100}%`);
    e.target.setAttribute('aria-valuetext', fmtPct(-v, 1));
  }
  if (e.target.name === 'budgetSol') {
    budgetDraft = e.target.value;
    const v = parseSol(e.target.value), bad = e.target.value.trim() !== '' && !(v >= 0.05 && v <= 1000);
    e.target.setAttribute('aria-invalid', bad ? 'true' : 'false');
    if (money?.solEur) { const o = $('[data-ref="eur"]'); if (o) o.textContent = `${((v || 0) * money.solEur).toFixed(0)} €`; }
  }
  if (['budgetSol', 'sizePct', 'stopPct', 'maxCostPct'].includes(e.target.name)) {
    const form = $('form[data-form="cfg"]'), box = $('[data-ref="cost"]');
    if (!form || !box) return;
    const live = store.session && ['running', 'paused'].includes(store.session.status);
    const base = (live ? store.session.config : store.config) || BOT_DEFAULTS;
    const intro = $('input[name="budgetSol"][form="startForm"]');
    const next = { ...base, ...readCfg(form), filters: base.filters };
    if (!live && intro) next.budgetSol = parseSol(intro.value) || base.budgetSol;
    box.outerHTML = costBox(next);
  }
});
// El saldo se guarda al salir del campo: así sigue ahí al volver a abrir la ventana.
document.addEventListener('change', async (e) => {
  if (e.target.name !== 'budgetSol' || e.target.form?.dataset.form !== 'start') return;
  const v = parseSol(e.target.value);
  if (v >= 0.05 && v <= 1000 && v !== store?.config?.budgetSol) { await act('botConfig', { config: { budgetSol: v } }); budgetDraft = null; render(); }
});
// Elegir ritmo: se guarda al momento y ajusta todos los valores (se ven en Ajustes avanzados).
document.addEventListener('change', async (e) => {
  if (e.target.name !== 'pace' || e.target.type !== 'radio') return;
  const budget = budgetIn();
  await act('botConfig', { config: { pace: e.target.value, usePace: true, ...(budget >= 0.05 && budget <= 1000 ? { budgetSol: budget } : {}) } });
});
// Se apunta al hacer clic (al momento): el evento «toggle» llega después y, si la ventana se repinta
// justo entre medias (pasa a menudo con el bot en marcha), se perdía y el desplegable se cerraba solo.
document.addEventListener('click', (e) => { const sm = e.target.closest?.('details[data-key] > summary'); if (!sm) return; const d = sm.parentElement; d.open ? detailsOpen.delete(d.dataset.key) : detailsOpen.add(d.dataset.key); }, true);
document.addEventListener('focusout', () => setTimeout(() => { if (!$('#app').contains(document.activeElement) || !document.activeElement?.form) render(); }, 0));

async function realAct(type, extra = {}) {
  const r = await send({ type, ...extra });
  if (!r.ok) { toast(r.error, true); return null; }
  real = r.data; document.activeElement?.blur?.(); render();
  return r.data;
}
async function loadReal() { const r = await send({ type: 'realState' }); if (r.ok) real = r.data; render(); }
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.blankfireReal) { clearTimeout(loadReal.t); loadReal.t = setTimeout(loadReal, 300); } });
setInterval(() => { if (!document.hidden) loadReal(); }, 60e3);

// El service worker guarda; aquí solo se escucha (con un respiro para no repintar 10 veces por segundo).
let pending = null;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch[BOT_KEY]) return;
  store = ch[BOT_KEY].newValue || store;
  clearTimeout(pending); pending = setTimeout(() => { render(); maybeTour(); }, 120);
});
setInterval(render, 30e3);   // relojes («hace 3 min», «próximo resumen en…»)

(async () => {
  const st = await send({ type: 'state' });
  setLang(st.data?.settings?.lang); document.documentElement.lang = getLang();
  if (st.data?.settings) userSettings = { ...DEFAULT_SETTINGS, ...st.data.settings };
  const r = await send({ type: 'botState' });
  store = r.ok ? r.data : { config: BOT_DEFAULTS, session: null, past: [] };
  render();
  maybeTour();
  loadReal();
  send({ type: 'botMoney' }).then((m) => { if (m.ok) { money = m.data; render(); } });
  send({ type: 'keysStatus' }).then((k) => { if (k.ok) { keys = k.data; render(); } });
})();
