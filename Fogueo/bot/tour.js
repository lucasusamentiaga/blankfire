// Blankfire — recorrido guiado por la ventana del bot.
// Vive fuera de #app (que se repinta cada pocos segundos): busca su objetivo por selector en cada paso
// y se recoloca cuando la página se repinta, se desplaza o cambia de tamaño.
import { tr } from '../lib/i18n.js';

const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEEN = 'bf.tour.v1.';
export const tourSeen = (mode) => { try { return localStorage.getItem(SEEN + mode) === '1'; } catch { return true; } };
const markSeen = (mode) => { try { localStorage.setItem(SEEN + mode, '1'); } catch { /* sin almacenamiento: no pasa nada */ } };

// ---------- Dibujos de cada paso (pequeños, con los colores de la app) ----------
const I = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  merge: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="5" r="2.2" fill="currentColor"/><circle cx="5" cy="12" r="2.2" fill="currentColor"/><circle cx="5" cy="19" r="2.2" fill="currentColor"/><path d="M7 5c6 0 6 7 12 7M7 19c6 0 6-7 12-7M7 12h12" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="19.5" cy="12" r="2.6" fill="currentColor"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',
};
const pipeline = (a, b, c) => `<div class="tv-pipe">
  <div class="tv-node"><span>${I.search}</span><b>${a[0]}</b><small>${a[1]}</small></div><i class="tv-link"></i>
  <div class="tv-node hot"><span>${I.merge}</span><b>${b[0]}</b><small>${b[1]}</small></div><i class="tv-link"></i>
  <div class="tv-node"><span>${I.eye}</span><b>${c[0]}</b><small>${c[1]}</small></div>
</div>`;
const fill = (label) => `<div class="tv-now"><span class="tv-pulse"></span><span class="tv-now-t">${label}</span><span class="tv-now-bar"><i></i></span></div>`;
const numbers = () => `<div class="tv-nums"><div><small>${tr('Empiezas con')}</small><b class="num">10,00</b></div><span class="tv-arrow">→</span><div><small>${tr('Ahora vale')}</small><b class="num">10,42</b></div><span class="tv-pill up num">+4,2 %</span></div>`;
const spark = () => `<div class="tv-spark"><svg viewBox="0 0 200 64" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="200" y1="40" y2="40" class="b"/>
    <path class="a" d="M0 40 L30 42 L55 34 L80 37 L105 24 L130 28 L160 14 L200 18 L200 64 L0 64Z"/>
    <path class="l" d="M0 40 L30 42 L55 34 L80 37 L105 24 L130 28 L160 14 L200 18"/>
  </svg><i class="mk buy" style="left:27.5%;top:53%"></i><i class="mk sell up" style="left:65%;top:43.75%"></i><i class="mk buy" style="left:80%;top:21.9%"></i>
  <span class="tv-key"><i class="mk buy"></i>${tr('compra')}<i class="mk sell up"></i>${tr('venta con ganancia')}<i class="mk sell down"></i>${tr('con pérdida')}</span></div>`;
const meter = (p) => `<div class="tv-meter"><span class="tv-meter-t"><i></i><em style="left:100%"></em></span><small>${tr('pierde un {p} % → vende todo y se para', { p })}</small></div>`;
const funnel = () => `<div class="tv-funnel">${[[40, 'monedas vistas'], [9, 'pasan tus reglas'], [4, 'van a debate'], [1, 'comprada']].map(([n, t], i) => `<div style="--w:${[100, 64, 40, 22][i]}%" class="${i === 3 ? 'hit' : ''}"><b class="num">${n}</b><span>${tr(t)}</span></div>`).join('')}</div>`;
const rows = () => `<ul class="tv-rows">
  <li><span class="tv-tag buy">${tr('Compra')}</span><span>FROG · ${tr('8 cerebros a favor, nadie veta')}</span></li>
  <li><span class="tv-tag skip">${tr('Descarta')}</span><span>RUGME · ${tr('Seguridad veta: el creador ya hundió otras')}</span></li>
  <li><span class="tv-tag sell">${tr('Venta')}</span><span>FROG · ${tr('objetivo alcanzado')} <b class="up num">+24 %</b></span></li>
</ul>`;
const range = () => `<div class="tv-range"><span class="z red"></span><span class="z green"></span><i class="entry"></i><i class="dot"></i><small class="l">${tr('stop')} −7 %</small><small class="r">${tr('objetivo')} +25 %</small></div>`;
const controls = () => `<div class="tv-ctl"><span class="tv-btn">${tr('Pausar')}</span><span class="tv-txt">${tr('deja de comprar, sigue vigilando')}</span><span class="tv-btn danger">${tr('Terminar y cerrar todo')}</span><span class="tv-txt">${tr('vende todo y cierra la sesión')}</span></div>`;
const path = (n) => `<ol class="tv-path"><li class="now"><b>1</b>${tr('Practica: {n} operaciones', { n })}</li><li><b>2</b>${tr('Copiloto: te avisa')}</li><li><b>3</b>${tr('Dinero real, si tú quieres')}</li></ol>`;
const council = (names) => `<div class="tv-council"><svg viewBox="0 0 220 120" aria-hidden="true">${names.map((_, i) => { const y = 8 + i * (104 / Math.max(1, names.length - 1)); return `<path d="M64 ${y.toFixed(1)} C120 ${y.toFixed(1)}, 120 60, 178 60"/>`; }).join('')}<circle cx="190" cy="60" r="12"/></svg>
  <ul>${names.map((n, i) => `<li style="top:${(8 + i * (104 / Math.max(1, names.length - 1))) / 1.2}%">${esc(tr(n))}</li>`).join('')}</ul><b class="tv-verdict">${tr('una decisión')}</b></div>`;
const paces = (list) => `<div class="tv-paces">${list.map(([n, sec, cls]) => `<div class="${cls}"><b>${tr(n)}</b><span class="tv-tick" style="--d:${Math.max(0.6, sec / 30)}s"><i></i></span><small class="num">${tr('cada {t}', { t: sec >= 60 ? `${sec / 60} min` : `${sec} s` })}</small></div>`).join('')}</div>`;
const fees = () => `<div class="tv-fees"><span class="tv-fees-bar"><i class="fee" style="width:6%"></i><i class="gain" style="width:24%"></i></span><small>${tr('cada operación tiene que ganar más que la parte amarilla solo para quedar igual')}</small></div>`;

// ---------- Pasos ----------
// sel: dónde apuntar (si no existe, el paso se salta; sin sel, la tarjeta va centrada).
export function tourSteps(ctx) {
  const { live, paceName, scanSec, stopPct, maxLossPct, unlock, councilNames, paceList } = ctx;
  if (!live) return [
    { title: tr('Así funciona el bot de práctica'), body: tr('Le das un saldo de mentira, eliges un ritmo y él solo busca monedas, decide, compra y vende. Te enseño cada parte en un minuto.'),
      vis: pipeline([tr('Busca'), tr('las más activas')], [tr('Decide'), tr('varios cerebros')], [tr('Vigila'), tr('stop y objetivo')]) },
    { sel: '[data-tour="budget"]', title: tr('¿Con cuánto practicas?'), body: tr('Pon lo mismo que meterías de verdad: así las comisiones pesan igual que en real. Es SOL de práctica, no sale de ninguna wallet.') },
    { sel: '[data-tour="paces"]', title: tr('Elige un ritmo'), body: tr('Marca cada cuánto busca, cuánto aguanta y a qué ganancia vende. Para empezar, «Equilibrado».'), vis: paces(paceList) },
    { sel: '[data-tour="cost"]', title: tr('Lo que se llevan las comisiones'), body: tr('Cada entrada y salida paga comisiones. Este cuadro te dice cuánto tiene que ganar cada operación solo para no perder.'), vis: fees() },
    { sel: '[data-tour="council"]', title: tr('Los cerebros que deciden'), body: tr('Cada uno mira una cosa: seguridad, dinero que entra, tendencias, indicadores, el ánimo del mercado… Luego votan juntos. Si uno ve peligro, veta la compra.'), vis: council(councilNames) },
    { sel: '[data-tour="train"]', title: tr('O ponlo a entrenar'), body: tr('«Entrenar» opera mucho y rápido: entradas pequeñas, varias a la vez, salidas cortas y un listón bajo para probar también monedas normales. Así aprende en horas lo que en modo normal tardaría días. No cuenta para el dinero real y nunca se copia.'),
      vis: `<div class="tv-train"><div><b>${tr('Normal')}</b><small>${tr('busca cada 1 min · 2 a la vez · hasta 20 min')}</small></div><span class="tv-arrow">→</span><div><b>${tr('Entrenar')}</b><small>${tr('busca cada 12 s · 5 a la vez · hasta 6 min')}</small></div></div>` },
    { sel: '[data-tour="care"]', title: tr('Lo que ningún bot evita'), body: tr('Léelo una vez: un rug puede llegar después de comprar y el stop puede salir peor en caídas bruscas.') },
    { sel: '[data-tour="start"]', title: tr('Y a arrancar'), body: tr('Al pulsar aquí empieza a buscar solo. Puedes pausarlo o terminar cuando quieras.') },
    { title: tr('Listo'), body: tr('Vuelve a ver este recorrido cuando quieras con el botón «Recorrido» de arriba.'), last: true },
  ];
  return [
    { title: tr('Así funciona tu bot'), body: tr('Busca monedas él solo, las debate entre varios cerebros, compra las mejores y las vigila hasta vender. Te enseño cada parte de la pantalla.'),
      vis: pipeline([tr('Busca'), tr('cada {t}', { t: scanSec >= 60 ? `${scanSec / 60} min` : `${scanSec} s` })], [tr('Decide'), tr('varios cerebros')], [tr('Vigila'), tr('stop y objetivo')]) },
    { sel: '[data-tour="trainbox"]', title: tr('Está entrenando'), body: tr('El anillo es cuánto se fía de lo aprendido; la barra, cuánto le falta para las 100 operaciones. Sus resultados no cuentan en «Cómo le va de verdad»: compra peor a propósito para aprender.') },
    { sel: '[data-tour="now"]', title: tr('Qué hace ahora mismo'), body: tr('Esta frase te dice qué está haciendo. La barra se llena hasta la próxima búsqueda; en «{p}» busca cada {t}.', { p: tr(paceName), t: scanSec >= 60 ? `${scanSec / 60} min` : `${scanSec} s` }), vis: fill(tr('Próxima búsqueda en {t}', { t: '24 s' })) },
    { sel: '[data-tour="numbers"]', title: tr('Tus números'), body: tr('«Valor de la sesión» es lo que tendrías si vendieras todo ahora, con las comisiones ya descontadas. «Resultado» es lo que ganas o pierdes.'), vis: numbers() },
    { sel: '[data-tour="chart"]', title: tr('El gráfico de la sesión'), body: tr('Verde si vas ganando, rojo si vas perdiendo. La raya discontinua es con lo que empezaste. Pasa el ratón por un punto para ver qué compró o vendió.'), vis: spark() },
    { sel: '[data-tour="brake"]', title: tr('El freno de pérdida'), body: tr('Si la sesión cae un {p} %, el bot vende todo y se para solo. Así una mala racha no se come todo el saldo.', { p: maxLossPct }), vis: meter(maxLossPct) },
    { sel: '[data-tour="brains"]', title: tr('Cómo está pensando'), body: tr('Cada búsqueda mira muchas monedas, las pasa por tus reglas y solo las mejores llegan al debate. Debajo ves qué opinó cada cerebro de la última.'), vis: funnel() },
    { sel: '[data-tour="log"]', title: tr('Registro de decisiones'), body: tr('Cada fila es una decisión con su motivo: qué compró, qué vendió y qué descartó. Pulsa una fila para ver el detalle.'), vis: rows() },
    { sel: '[data-tour="positions"]', title: tr('Posiciones abiertas'), body: tr('Zona roja hasta el stop (−{s} %), verde hasta el objetivo. La raya es donde entró y el punto, el precio ahora.', { s: stopPct }), vis: range() },
    { sel: '[data-tour="perf"]', title: tr('Cómo le va de verdad'), body: tr('La cifra grande es lo que gana o pierde de media cada operación, ya con comisiones. Si es negativa, el bot no te está ganando dinero aunque acierte a veces. Hasta {m} operaciones puede ser suerte.', { m: 100 }),
      vis: `<div class="tv-perf"><b class="num up">+1,8 %</b><span class="pf-wl"><span class="w" style="flex:.46"></span><span class="l" style="flex:.54"></span></span><small>${tr('46 % aciertos · si gana +14 % · si pierde −8 %')}</small></div>` },
    { sel: '[data-tour="learn"]', title: tr('Aprende de sus errores'), body: tr('Cada operación cerrada le enseña algo: compara sus ganadoras con sus perdedoras y ajusta la nota de las monedas parecidas, el listón para comprar y una memoria de monedas y creadores que ya le hicieron perder. Empieza fiándose poco y se fía más con cada operación.'),
      vis: `<div class="tv-learn"><span class="lr-ring" style="--p:38"></span><ul><li><span>${tr('nota de Seguridad')}</span><b class="up num">±0,03</b></li><li><span>${tr('las que pagan promoción')}</span><b class="down num">−0,04</b></li><li><span>${tr('este creador ya le hizo perder')}</span><b class="down num">−0,12</b></li></ul></div>` },
    { sel: '[data-tour="shadow"]', title: tr('Aprende también de lo que descarta'), body: tr('El cerebro Sombra sigue sin dinero las monedas que no compra. Si las que vetó se hunden, los vetos aciertan; si las que descartó por nota suben, era demasiado exigente. Así aprende el doble sin arriesgar nada.') },
    { sel: '[data-tour="controls"]', title: tr('Tú mandas'), body: tr('Puedes pausarlo o terminar en cualquier momento. «Buscar ahora», en el registro, fuerza una búsqueda sin esperar.'), vis: controls() },
    { sel: '[data-tour="money"]', title: tr('Camino al dinero real'), body: tr('Tras {n} operaciones de práctica y en positivo se desbloquea el copiloto. Nada usa dinero real sin que tú lo actives.', { n: unlock }), vis: path(unlock) },
    { title: tr('Listo'), body: tr('Vuelve a ver este recorrido cuando quieras con el botón «Recorrido» de arriba.'), last: true },
  ];
}

// ---------- Motor ----------
let T = null;
export function tourOpen() { return !!T; }
export function startTour(mode, ctx) {
  if (T) endTour();
  const steps = tourSteps(ctx).filter((st) => !st.sel || document.querySelector(st.sel));   // solo lo que hay en pantalla
  const root = document.createElement('div');
  root.className = 'tour' + (RM() ? ' rm' : '');
  root.innerHTML = `<div class="tour-block"></div><div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-h" aria-describedby="tour-b" tabindex="-1"></div>`;
  document.body.append(root);
  T = { mode, steps, i: 0, root, back: document.activeElement, raf: 0 };
  T.onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); endTour(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key === 'Tab') {   // el foco no se escapa de la tarjeta
      const f = [...root.querySelectorAll('.tour-card button')];
      if (!f.length) return;
      const k = f.indexOf(document.activeElement);
      if (e.shiftKey && k <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && k === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };
  T.onMove = () => { cancelAnimationFrame(T.raf); T.raf = requestAnimationFrame(place); };
  T.mo = new MutationObserver(T.onMove);
  T.mo.observe(document.getElementById('app'), { childList: true, subtree: true });
  addEventListener('keydown', T.onKey, true);
  addEventListener('resize', T.onMove);
  addEventListener('scroll', T.onMove, { passive: true });
  root.addEventListener('click', (e) => {
    const a = e.target.closest('[data-tour-act]')?.dataset.tourAct;
    if (a === 'next') go(1); else if (a === 'prev') go(-1); else if (a === 'skip' || a === 'done') endTour();
    else if (a === 'dot') show(Number(e.target.closest('[data-i]').dataset.i));
  });
  show(0);
  requestAnimationFrame(() => root.classList.add('on'));
}
export function endTour() {
  if (!T) return;
  const t = T; T = null;
  markSeen(t.mode);
  t.mo.disconnect();
  removeEventListener('keydown', t.onKey, true); removeEventListener('resize', t.onMove); removeEventListener('scroll', t.onMove);
  cancelAnimationFrame(t.raf);
  t.root.classList.remove('on');
  setTimeout(() => t.root.remove(), RM() ? 0 : 220);
  if (t.back?.isConnected) t.back.focus?.(); else document.querySelector('[data-act="tour"]')?.focus();
}
const target = (st) => (st.sel ? document.querySelector(st.sel) : null);
function go(d) {
  let i = T.i + d;
  while (i > 0 && i < T.steps.length - 1 && T.steps[i].sel && !target(T.steps[i])) i += d;   // salta lo que no está en pantalla
  if (i >= T.steps.length) return endTour();
  show(Math.max(0, i));
}
function show(i) {
  T.i = i;
  const st = T.steps[i], n = T.steps.length;
  const card = T.root.querySelector('.tour-card');
  card.innerHTML = `
    <div class="tour-top"><span class="num">${i + 1} / ${n}</span><div class="tour-dots">${T.steps.map((_, k) => `<button type="button" data-tour-act="dot" data-i="${k}" class="${k === i ? 'on' : k < i ? 'done' : ''}" aria-label="${esc(tr('Paso {n}', { n: k + 1 }))}"${k === i ? ' aria-current="step"' : ''}></button>`).join('')}</div>
      ${st.last ? '' : `<button type="button" class="tour-skip" data-tour-act="skip">${tr('Saltar')}</button>`}</div>
    ${st.vis ? `<div class="tour-vis">${st.vis}</div>` : ''}
    <h2 id="tour-h">${st.title}</h2>
    <p id="tour-b">${st.body}</p>
    <div class="tour-foot">
      ${i ? `<button type="button" class="btn small ghost" data-tour-act="prev">${tr('Atrás')}</button>` : '<span></span>'}
      <button type="button" class="btn primary small" data-tour-act="${st.last ? 'done' : 'next'}">${st.last ? tr('Entendido') : i ? tr('Siguiente') : tr('Empezar')}</button>
    </div>
    <p class="tour-keys">${tr('Flechas ← → para moverte · Esc para salir')}</p>`;
  card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
  const el = target(st);
  if (el) {
    const r = el.getBoundingClientRect();
    const bar = document.querySelector('.bar')?.getBoundingClientRect().height || 0;
    if (r.top < bar + 12 || r.bottom > innerHeight - 12) el.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center', behavior: RM() ? 'auto' : 'smooth' });
  } else scrollTo({ top: st.last || !i ? scrollY : 0 });
  place();
  card.querySelector('[data-tour-act="next"],[data-tour-act="done"]')?.focus({ preventScroll: true });
}
function place() {
  if (!T) return;
  const st = T.steps[T.i], el = target(st);
  const spot = T.root.querySelector('.tour-spot'), card = T.root.querySelector('.tour-card');
  const vw = document.documentElement.clientWidth, vh = innerHeight, m = 16;
  const cw = Math.min(380, vw - m * 2), ch = card.offsetHeight;
  card.style.width = cw + 'px';
  if (!el) {
    T.root.classList.add('center');
    spot.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0`;
    card.style.left = (vw - cw) / 2 + 'px'; card.style.top = Math.max(m, (vh - ch) / 2) + 'px';
    return;
  }
  T.root.classList.remove('center');
  const r = el.getBoundingClientRect(), p = 8;
  const bar = el.closest('.bar') ? 0 : document.querySelector('.bar')?.getBoundingClientRect().bottom || 0;
  const top = Math.max(r.top - p, bar + 4), bot = Math.min(r.bottom + p, vh - 4);
  spot.style.cssText = `left:${r.left - p}px;top:${top}px;width:${r.width + p * 2}px;height:${Math.max(0, bot - top)}px`;
  let x, y;
  if (vh - bot >= ch + m) { y = bot + 12; x = r.left; }   // debajo
  else if (top >= ch + m) { y = top - ch - 12; x = r.left; }   // encima
  else if (vw - (r.right + p) >= cw + m * 2) { x = r.right + p + 14; y = top; }   // a la derecha
  else if (r.left - p >= cw + m * 2) { x = r.left - p - 14 - cw; y = top; }   // a la izquierda
  else { x = vw - cw - m; y = vh - ch - m; }   // no cabe: abajo, encima del objetivo
  card.style.left = Math.min(Math.max(m, x), vw - cw - m) + 'px';
  card.style.top = Math.min(Math.max(m, y), vh - ch - m) + 'px';
}
