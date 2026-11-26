// Blankfire — panel flotante dentro de trade.padre.gg.
import {
  DEFAULT_SETTINGS, REVIEW_TAGS, PRESETS, simulateBuy, simulateSell, positionPnl, realizedSince, startOfDay,
  fmtPrice, fmtCompact, fmtSol, fmtPct, fmtNum, fmtUsd, tone, rangeModel, hueFor, poolFeePct, stopLevelPct,
  txCost,
} from '../lib/core.js';
import { tr, setLang, getLang } from '../lib/i18n.js';
import { Tour } from './tour.js';
import { startScan, setScanOptions, cachedFacts } from './scan.js';
import { PADRE_PLAN, planToggles, applyPadrePlan, restorePadreBackup, getPadreBackup } from './padre-setup.js';
import { readTokenData, readPadrePreset, mergeFacts, screenToken, screenRisks, checkName, checkValue, checkWhy, checkShort, VERDICT } from '../lib/screen.js';
import { scoreBand } from '../lib/shield.js';
import { UPD_KEY, updateView, updateCard, readUpdate, onUpdateAction } from '../lib/update.js';

const ICON = {
  mark: '<svg viewBox="0 0 100 100" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M57 5C61 25 79 38 79 62A29 29 0 0 1 21 62C21 47 28 38 36 31C37 39 41 43 45 45C43 31 49 17 57 5ZM50 48.5A13.5 13.5 0 0 1 50 75.5A13.5 13.5 0 0 1 50 48.5Z"/></svg>',
  chevron: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5L5.5 8l4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5l4.5 4.5L6 12.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pen: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M7.6 2.2l2.2 2.2M2 10l.6-2.6 5.7-5.7 2 2-5.7 5.7L2 10z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  target: '<svg viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="8" stroke="currentColor" stroke-width="1.6"/><path d="M11 1.5v4M11 16.5v4M1.5 11h4M16.5 11h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  alert: '<svg viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M11 3l9 16H2L11 3z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11 9v4.5M11 16.2v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  ok: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5"/><path d="M5.2 8.2l1.9 1.9 3.8-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  err: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.8v3.8M8 11v.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  x: '<svg viewBox="0 0 12 12" fill="none" aria-hidden="true" width="10" height="10"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  help: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.3" stroke="currentColor" stroke-width="1.3"/><path d="M6.3 6.3a1.8 1.8 0 113 1.3c-.6.4-1.3.8-1.3 1.6v.2M8 11.4v.1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  keys: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="1.5" y="4" width="13" height="8.5" rx="1.6" stroke="currentColor" stroke-width="1.3"/><path d="M4 6.6h.1M6.5 6.6h.1M9 6.6h.1M11.6 6.6h.1M5 9.6h6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  stack: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2l6 3-6 3-6-3 6-3z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  clock: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8V8l2.2 1.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
};

const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_RE = /^0x[a-fA-F0-9]{40}$/;
const TICK_MS = 2500;
const BUY_KEYS = ['1', '2', '3', '4'];
const SELL_KEYS = { q: 25, w: 50, e: 75, r: 100 };

// ---------- utilidades ----------

const send = (msg) => new Promise((resolve) => {
  try {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: tr('La extensión se ha actualizado. Recarga la página.') });
      else resolve(res || { ok: false, error: tr('Sin respuesta') });
    });
  } catch (e) {
    resolve({ ok: false, error: tr('La extensión se ha actualizado. Recarga la página.') });
  }
});

function detectAddress(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (SOL_RE.test(parts[i]) || EVM_RE.test(parts[i])) return parts[i];
  }
  for (const v of url.searchParams.values()) {
    if (SOL_RE.test(v) || EVM_RE.test(v)) return v;
  }
  return null;
}

// Los números ruedan hasta su nuevo valor en vez de saltar (sin animación si el sistema pide menos movimiento).
const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
function roll(el, to, render, ms = 520) {
  if (!el) return;
  const from = el.__v;
  el.__v = to;
  cancelAnimationFrame(el.__raf);
  if (from == null || !isFinite(from) || !isFinite(to) || Math.abs(from - to) < 1e-12 || reducedMotion() || document.hidden) { render(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 4);
    render(from + (to - from) * e);
    if (k < 1) el.__raf = requestAnimationFrame(step);
  };
  el.__raf = requestAnimationFrame(step);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const parseNum = (v) => { const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : NaN; };
// "30k", "1,2M", "$45.000" → número
function parseMc(v) {
  const t = String(v || '').trim().toLowerCase().replace(/[$\s]/g, '');
  const m = t.match(/^([\d.,]+)([kmb])?$/);
  if (!m) return NaN;
  let n = m[1];
  if (m[2]) n = n.replace(',', '.');
  else n = n.replace(/\./g, '').replace(',', '.');
  const x = Number(n) * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2]] || 1);
  return isFinite(x) ? x : NaN;
}

async function loadFonts() {
  const faces = [
    ['Fogueo Barlow', 'barlow-latin-400-normal', 400],
    ['Fogueo Barlow', 'barlow-latin-500-normal', 500],
    ['Fogueo Barlow', 'barlow-latin-600-normal', 600],
    ['Fogueo Barlow SC', 'barlow-semi-condensed-latin-500-normal', 500],
    ['Fogueo Barlow SC', 'barlow-semi-condensed-latin-600-normal', 600],
    ['Fogueo Barlow SC', 'barlow-semi-condensed-latin-700-normal', 700],
    ['Fogueo Display', 'outfit-800', 800],
  ];
  // Cargamos los bytes nosotros: así la CSP de Padre no bloquea las fuentes.
  await Promise.all(faces.map(async ([family, file, weight]) => {
    try {
      const buf = await fetch(chrome.runtime.getURL(`fonts/${file}.woff2`)).then((r) => r.arrayBuffer());
      const face = new FontFace(family, buf, { weight: String(weight), style: 'normal' });
      await face.load();
      document.fonts.add(face);
    } catch (e) { /* caemos a system-ui */ }
  }));
}

// ---------- panel ----------

export async function mount() {
  if (document.getElementById('fogueo-root')) return;
  const host = document.createElement('div');
  host.id = 'fogueo-root';
  host.hidden = true;
  const root = host.attachShadow({ mode: 'open' });
  const [tokens, css] = await Promise.all([
    fetch(chrome.runtime.getURL('content/tokens.css')).then((r) => r.text()),
    fetch(chrome.runtime.getURL('content/panel.css')).then((r) => r.text()),
  ]);
  const style = document.createElement('style');
  style.textContent = tokens + '\n' + css;
  root.appendChild(style);
  loadFonts();

  const app = new Panel(root, host);
  document.documentElement.appendChild(host);
  await app.init();
}

class Panel {
  constructor(root, host) {
    this.root = root;
    this.host = host;
    this.st = null;
    this.quote = null;
    this.solUsd = null;
    this.address = undefined; // undefined = aún sin mirar la URL (distinto de null = "no hay token")
    this.key = null;
    this.side = 'buy';
    this.orderType = 'market'; // market | limit
    this.view = 'trade';       // trade | positions | keys
    this.status = 'idle';      // idle | none | loading | ready | missing | offline
    this.busy = false;
    this.lastPrice = null;
    this.toastTimer = null;
    this.sellPct = 100;
    this.editing = null;
    this.hover = false;
    this.review = null;        // ronda recién cerrada pendiente de revisar
    this.reviewDraft = { tags: [], followedPlan: null };
    this.allQuotes = {};
    this.tour = null;
  }

  get settings() { return { ...DEFAULT_SETTINGS, ...(this.st?.settings || {}) }; }
  get position() { return this.key ? this.st?.account.positions[this.key] : null; }
  get orders() { return this.st?.account.orders || []; }

  async init() {
    const res = await send({ type: 'state' });
    if (res.ok) this.st = res.data;
    this.upd = await readUpdate();
    send({ type: 'checkUpdate', force: false });
    setLang(this.settings.lang);
    // Primera vez: fijamos el idioma detectado para que panel, ventana y avisos coincidan.
    if (this.st && !this.st.settings?.lang) {
      this.st.settings = { ...this.st.settings, lang: getLang() };
      send({ type: 'saveSettings', settings: { lang: getLang() } });
    }
    this.build();
    this.applyPanelPrefs();
    startScan({ badges: this.settings.screenBadges !== false, rigor: this.settings.screenRigor || 'normal' });
    this.host.hidden = !!this.st?.ui?.panel?.hidden;

    // Copiloto (fase 5): señales del bot para operar con dinero real en esta moneda.
    chrome.storage.local.get('blankfireBot').then((g) => { this.copSignals = g.blankfireBot?.signals || []; this.renderCopilot(); }).catch(() => {});
    setInterval(() => this.renderCopilot(), 15e3);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.blankfireBot) { this.copSignals = changes.blankfireBot.newValue?.signals || []; this.renderCopilot(); }
      if (area === 'local' && changes[UPD_KEY]) { this.upd = changes[UPD_KEY].newValue || {}; this.renderUpdate(); }
      if (area !== 'local' || !changes.fogueo) return;
      // Datos dañados o a medio reparar: esperamos a que el motor los arregle.
      const nv = changes.fogueo.newValue;
      if (!nv || typeof nv !== 'object' || !nv.account?.positions || !nv.settings) return;
      if (this.tour) { this.tour.realSt = changes.fogueo.newValue; return; }
      const prevHidden = !!this.st?.ui?.panel?.hidden;
      const prevLang = this.settings.lang;
      this.st = changes.fogueo.newValue;
      if (this.settings.lang !== prevLang) { setLang(this.settings.lang); this.rebuild(); return; }
      const hidden = !!this.st?.ui?.panel?.hidden;
      if (hidden !== prevHidden) this.host.hidden = hidden;
      setScanOptions({ badges: this.settings.screenBadges !== false, rigor: this.settings.screenRigor || 'normal' });
      this.renderAll();
    });

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'toggle' && !this.tour) this.toggleHidden();
      if (msg?.type === 'startTour') this.startTour();
      if (msg?.type === 'padreOptimizeOpen') { if (this.host.hidden) this.toggleHidden(); this.openPadreOpt(); }
      if (msg?.type === 'triggered') {
        const r = msg.round;
        const label = tr({ tp: 'Take profit ejecutado', sl: 'Stop loss ejecutado', trail: 'Trailing stop ejecutado' }[msg.reason] || 'Posición cerrada');
        this.toast(r && r.pnlSol >= 0 ? 'ok' : 'info', '', { title: `${label} · $${r?.symbol ?? ''}`, stats: this.resultStats(r) });
        if (r) this.openReview(r);
      }
      if (msg?.type === 'orderFilled') this.toast('ok', '', { title: tr('Orden límite ejecutada'), stats: [{ k: 'Token', v: `$${msg.order?.symbol ?? ''}` }, { k: tr('Compra'), v: `${fmtSol(msg.order?.solIn)} SOL` }] });
      if (msg?.type === 'orderFailed') this.toast('err', msg.error, { title: tr('Orden límite cancelada') });
    });

    // Padre es una SPA: vigilamos la URL.
    let lastHref = '';
    const watchUrl = () => {
      if (location.href !== lastHref) { lastHref = location.href; this.onUrl(location.href); }
    };
    watchUrl();
    setInterval(watchUrl, 500);
    window.addEventListener('popstate', watchUrl);

    setInterval(() => this.tick(), TICK_MS);
    setInterval(() => this.renderFresh(), 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick(true); });
    window.addEventListener('resize', () => this.clampPosition());

    // Atajos de teclado: solo con el ratón encima del panel, para no pisar los de Padre.
    this.host.addEventListener('pointerenter', () => { this.hover = true; this.el.classList.add('kbd'); });
    this.host.addEventListener('pointerleave', () => { this.hover = false; this.el.classList.remove('kbd'); });
    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  // ---------- estructura ----------

  build() {
    const wrap = document.createElement('div');
    wrap.className = 'fx';
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', 'Blankfire, paper trading');
    wrap.innerHTML = `
      <div class="head" data-drag>
        <span class="mark">${ICON.mark}</span>
        <span class="brand">Blankfire</span>
        <span class="live" title="${tr('Estás operando con SOL ficticio')}"><i></i>${tr('práctica')}</span>
        <span class="head-chip num" data-ref="headChip"></span>
        <div class="head-bal">
          <b class="num" data-ref="bal">—</b>
          <small>${tr('SOL ficticio')}</small>
        </div>
        <button class="icon-btn collapse" data-act="collapse" aria-label="${tr('Minimizar panel')}" aria-expanded="true">${ICON.chevron}</button>
      </div>
      <div class="body"><div class="body-inner">
        <div data-ref="updArea"></div>
        <div data-ref="onboard"></div>
        <div data-ref="viewTrade">
          <div data-ref="tokenArea"></div>
          <div data-ref="checkArea"></div>
          <div data-ref="recoArea"></div>
          <div data-ref="posArea"></div>
          <div data-ref="ordersArea"></div>
          <div data-ref="reviewArea"></div>
          <div data-ref="padreArea"></div>
          <div data-ref="tradeArea">
            <div class="seg" role="tablist" data-side="buy">
              <span class="seg-thumb"></span>
              <button role="tab" aria-selected="true" data-act="side" data-side="buy">${tr('Comprar')}<kbd class="hk">B</kbd></button>
              <button role="tab" aria-selected="false" data-act="side" data-side="sell">${tr('Vender')}<kbd class="hk">${tr('V')}</kbd></button>
            </div>
            <div class="form" data-ref="buyForm">
              <div class="otype" role="group" aria-label="${tr('Tipo de orden')}">
                <button data-act="otype" data-o="market" aria-pressed="true">${tr('Ahora')}</button>
                <button data-act="otype" data-o="limit" aria-pressed="false">${ICON.clock}${tr('Si baja a…')}</button>
                <span class="daily" data-ref="daily"></span>
              </div>
              <label class="limit" data-ref="limitRow" hidden>
                <span class="limit-l">${tr('Comprar cuando el MC baje a')}</span>
                <span class="limit-in"><span class="cur">$</span><input data-ref="limitMc" inputmode="decimal" autocomplete="off" placeholder="30K" aria-label="${tr('Market cap objetivo')}"></span>
                <span class="limit-hint" data-ref="limitHint"></span>
              </label>
              <div class="amount">
                <input data-ref="amount" inputmode="decimal" autocomplete="off" placeholder="${fmtNum(0, 1, 1)}" aria-label="${tr('Cantidad a usar')}">
                <span class="amt-meta num" data-ref="amtMeta"></span>
                <i class="amt-bar" data-ref="amtBar" aria-hidden="true"><i></i></i>
                <button class="unit" data-act="unit" data-ref="unit" title="${tr('Cambiar entre SOL y % de tu saldo')}">SOL</button>
              </div>
              <div class="chips" data-ref="quickBuys"></div>
              <div class="opts">
                <div class="opt sl" data-ref="optSl">
                  <label><span class="box">${ICON.check}</span><input type="checkbox" data-ref="useSl" hidden>Stop</label>
                  <span class="sgn">−</span><input data-ref="slPct" inputmode="decimal" aria-label="${tr('Stop loss en porcentaje')}"><span class="pct">%</span>
                </div>
                <div class="opt tp" data-ref="optTp">
                  <label><span class="box">${ICON.check}</span><input type="checkbox" data-ref="useTp" hidden>Take</label>
                  <span class="sgn">+</span><input data-ref="tpPct" inputmode="decimal" aria-label="${tr('Take profit en porcentaje')}"><span class="pct">%</span>
                </div>
              </div>
              <button class="trail" data-act="trail" data-ref="trailBtn" role="switch" aria-checked="false">
                <span class="sw"></span><span>${tr('<b>Stop dinámico</b> · sigue al máximo y protege lo ganado')}</span>
              </button>
              <button class="note-toggle" data-act="note" data-for="buyNote" aria-expanded="false">${ICON.pen}<span>${tr('Apuntar por qué entro')}</span></button>
              <textarea class="note" data-ref="buyNote" hidden placeholder="${tr('Ej.: rompe resistencia en 40K de MC con volumen, dev no ha vendido…')}"></textarea>
              <div class="quote" data-ref="buyQuote" aria-live="polite"></div>
              <div data-ref="padreSync"></div>
              <div data-ref="copilotArea" aria-live="polite"></div>
              <div data-ref="guardArea" aria-live="polite"></div>
              <button class="go buy" data-act="buy"><span class="label" data-ref="buyLabel">${tr('Comprar')}</span><span class="spin"><i></i></span></button>
            </div>
            <div class="form" data-ref="sellForm" hidden>
              <div class="chips" data-ref="sellChips">
                ${Object.entries(SELL_KEYS).map(([k, p]) => `<button class="chip num" data-act="sellpct" data-pct="${p}" data-k="${k.toUpperCase()}" aria-pressed="false">${p}%</button>`).join('')}
              </div>
              <button class="initials" data-act="initials" data-ref="initialsBtn"><span data-ref="initialsLabel">${tr('Recuperar lo invertido')}</span><kbd class="hk">I</kbd></button>
              <button class="note-toggle" data-act="note" data-for="sellNote" aria-expanded="false">${ICON.pen}<span>${tr('Apuntar por qué salgo')}</span></button>
              <textarea class="note" data-ref="sellNote" hidden placeholder="${tr('Ej.: perdió el soporte, recojo beneficios antes del dump…')}"></textarea>
              <div class="quote" data-ref="sellQuote" aria-live="polite"></div>
              <button class="go sell" data-act="sell"><span class="label" data-ref="sellLabel">${tr('Vender')}</span><span class="spin"><i></i></span></button>
            </div>
          </div>
        </div>
        <div data-ref="viewList" hidden></div>
        <div data-ref="viewKeys" hidden></div>
        <div class="toast" data-ref="toast" role="status"></div>
        <div class="foot">
          <span class="fresh" data-ref="fresh" title="${tr('Antigüedad del último precio')}"><i></i><span data-ref="freshText">DexScreener</span></span>
          <span class="foot-actions">
            <button class="foot-btn lang" data-act="lang" aria-label="${getLang() === 'en' ? 'ES' : 'EN'} · ${tr('Cambiar idioma a inglés')}" title="${tr('Cambiar idioma a inglés')}">${getLang() === 'en' ? 'ES' : 'EN'}</button>
            <button class="foot-btn" data-act="tour" aria-label="${tr('Recorrido guiado')}" title="${tr('Recorrido guiado por todas las funciones')}">${ICON.help}</button>
            <button class="foot-btn" data-act="view" data-v="keys" aria-label="${tr('Atajos de teclado')}" title="${tr('Atajos de teclado')}">${ICON.keys}</button>
            <button class="foot-btn wide" data-act="view" data-v="positions" data-ref="posBtn">${ICON.stack}<span data-ref="posBtnLabel">${tr('Posiciones')}</span></button>
          </span>
        </div>
      </div></div>`;
    this.root.appendChild(wrap);
    this.el = wrap;
    this.refs = {};
    wrap.querySelectorAll('[data-ref]').forEach((n) => { this.refs[n.dataset.ref] = n; });
    this.updSig = null;
    this.refs.updArea.addEventListener('click', (e) => {
      const b = e.target.closest('[data-upd]');
      if (!b || this.tour) return;
      const act = b.dataset.upd;
      if (act === 'reload') {
        // Recarga la extensión y luego esta pestaña, para que el panel nuevo entre solo.
        b.disabled = true; b.textContent = tr('Recargando…');
        onUpdateAction('reload', this.upd);   // la extensión se recarga y vuelve a abrir esta pestaña con el panel nuevo
        return;
      }
      const card = this.refs.updArea.firstElementChild;
      if (card && !reducedMotion()) {
        card.classList.add('leaving');
        setTimeout(() => onUpdateAction(act, this.upd), 200);
      } else onUpdateAction(act, this.upd);
    });

    wrap.addEventListener('click', (e) => {
      // Durante el recorrido solo vale lo que pide el paso «Pruébalo» (nunca comprar ni vender de verdad).
      if (this.tour) {
        const b = e.target.closest('[data-act]');
        if (!b || !this.tour.allows(b.dataset.act, b)) { e.preventDefault(); return; }
        if (!this.tour.intercept(b.dataset.act)) this.onClick(e);
        this.tour?.notify(b.dataset.act);
        return;
      }
      this.onClick(e);
    });
    const r = this.refs;
    r.amount.addEventListener('input', () => { this.renderQuotes(); this.syncQuickPressed(); this.renderReco(); });
    r.amount.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.buy(); });
    r.limitMc.addEventListener('input', () => this.renderQuotes());
    r.limitMc.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.buy(); });
    const optSync = () => { this.syncOpts(true); this.renderQuotes(); this.renderReco(); };
    r.useTp.addEventListener('change', optSync);
    r.useSl.addEventListener('change', optSync);
    r.tpPct.addEventListener('input', () => { r.useTp.checked = true; this.syncOpts(); });
    r.slPct.addEventListener('input', () => { r.useSl.checked = true; this.syncOpts(); });
    r.tpPct.addEventListener('change', optSync);
    r.slPct.addEventListener('change', optSync);
    // Las teclas que escribes en el panel no deben llegar a los atajos de Padre.
    ['keydown', 'keyup', 'keypress'].forEach((t) => wrap.addEventListener(t, (e) => {
      if (e.target.matches?.('input, textarea')) e.stopPropagation();
    }));
    this.setupDrag();
    // Si el panel crece (posición abierta, aviso…), que nunca se salga de la pantalla.
    new ResizeObserver(() => this.clampPosition()).observe(wrap);

    const s = this.settings;
    r.useTp.checked = !!s.useTp;
    r.useSl.checked = !!s.useSl;
    r.tpPct.value = fmtNum(s.defaultTpPct, 0);
    r.slPct.value = fmtNum(s.defaultSlPct, 0);
    this.renderAll();
  }

  // Reconstruye el panel (p. ej. al cambiar de idioma) conservando lo que estabas escribiendo.
  rebuild() {
    const r = this.refs;
    const keep = r ? { amount: r.amount.value, limitMc: r.limitMc.value, buyNote: r.buyNote.value, sellNote: r.sellNote.value,
      useTp: r.useTp.checked, useSl: r.useSl.checked, tpPct: r.tpPct.value, slPct: r.slPct.value } : null;
    this.el?.remove();
    this.lastPrice = null;
    this.build();
    if (keep) {
      const n = this.refs;
      n.amount.value = keep.amount; n.limitMc.value = keep.limitMc; n.buyNote.value = keep.buyNote; n.sellNote.value = keep.sellNote;
      n.useTp.checked = keep.useTp; n.useSl.checked = keep.useSl; n.tpPct.value = keep.tpPct; n.slPct.value = keep.slPct;
    }
    this.applyPanelPrefs();
    this.renderAll();
  }

  switchLang() {
    const lang = getLang() === 'en' ? 'es' : 'en';
    setLang(lang);
    this.st.settings = { ...this.st.settings, lang };
    send({ type: 'saveSettings', settings: { lang } });
    this.rebuild();
  }

  applyPanelPrefs() {
    const p = this.st?.ui?.panel || {};
    this.el.classList.toggle('is-collapsed', !!p.collapsed);
    this.el.querySelector('[data-act="collapse"]').setAttribute('aria-expanded', String(!p.collapsed));
    this.moveTo(p.x ?? 20, p.y ?? 72);
  }

  moveTo(x, y) {
    // La altura del cuerpo depende de dónde está el panel: así nunca se sale por abajo.
    this.el.style.setProperty('--fx-y', `${Math.max(8, Math.round(y))}px`);
    const rect = this.el.getBoundingClientRect();
    const w = rect.width || 330;
    const h = rect.height || 60;
    const nx = Math.min(Math.max(8, x), window.innerWidth - w - 8);
    const ny = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - h - 8));
    this.pos = { x: nx, y: ny };
    this.el.style.setProperty('--fx-y', `${Math.round(ny)}px`);
    this.host.style.transform = `translate(${nx}px, ${ny}px)`;
  }

  clampPosition() { if (this.pos) this.moveTo(this.pos.x, this.pos.y); }

  setupDrag() {
    const head = this.el.querySelector('[data-drag]');
    let start = null;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      start = { x: e.clientX, y: e.clientY, ox: this.pos?.x || 0, oy: this.pos?.y || 0, moved: false };
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) < 3) return;
      start.moved = true;
      this.el.classList.add('is-dragging');
      this.moveTo(start.ox + dx, start.oy + dy);
    });
    const end = () => {
      if (!start) return;
      const moved = start.moved;
      start = null;
      this.el.classList.remove('is-dragging');
      if (moved) send({ type: 'savePanel', panel: { x: this.pos.x, y: this.pos.y } });
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    head.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) this.toggleCollapse(); });
  }

  toggleCollapse() {
    const collapsed = !this.el.classList.contains('is-collapsed');
    this.el.classList.toggle('is-collapsed', collapsed);
    const b = this.el.querySelector('[data-act="collapse"]');
    b.setAttribute('aria-expanded', String(!collapsed));
    b.setAttribute('aria-label', collapsed ? tr('Abrir panel') : tr('Minimizar panel'));
    send({ type: 'savePanel', panel: { collapsed } });
    setTimeout(() => this.clampPosition(), 260);
  }

  toggleHidden() {
    const hidden = !this.host.hidden;
    this.host.hidden = hidden;
    send({ type: 'savePanel', panel: { hidden } });
  }

  setView(v) {
    this.view = this.view === v ? 'trade' : v;
    this.renderView();
    if (this.view === 'positions') this.refreshAllQuotes();
  }

  // ---------- teclado ----------

  onKey(e) {
    if (this.tour) {
      if (this.tour.onKey(e)) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (!this.hover || this.host.hidden || this.el.classList.contains('is-collapsed')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.composedPath?.()[0];
    if (t?.matches?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
    // Si estás escribiendo en un campo de Padre (aunque el ratón esté sobre el panel), no tocamos nada.
    const ae = document.activeElement;
    if (ae && ae !== this.host && (ae.matches?.('input, textarea, select') || ae.isContentEditable)) return;
    const k = e.key.toLowerCase();
    let handled = true;
    if (k === 'escape' && this.view !== 'trade') { this.view = 'trade'; this.renderView(); }
    else if (k === '?' || k === 'k') this.setView('keys');
    else if (k === 'p') this.setView('positions');
    else if (this.view !== 'trade' || this.status !== 'ready') handled = false;
    else if (k === 'b') this.switchSide('buy');
    else if (k === 'v' || k === 's') this.switchSide('sell');
    // Teclas que operan: ni la autorrepetición de una tecla mantenida ni dos pulsaciones en menos de 0,7 s disparan otra orden.
    else if ((BUY_KEYS.includes(k) || SELL_KEYS[k] || k === 'i') && (e.repeat || performance.now() - (this.lastKeyTrade || -1e9) < 700)) { /* ignorada */ }
    else if (BUY_KEYS.includes(k) && this.side === 'buy') {
      this.lastKeyTrade = performance.now();
      const chip = this.refs.quickBuys.querySelectorAll('.chip')[Number(k) - 1];
      if (chip) { chip.click(); this.flash(chip); this.buy(); }
    } else if (SELL_KEYS[k] && this.position) {
      this.lastKeyTrade = performance.now();
      this.switchSide('sell');
      this.sellPct = SELL_KEYS[k];
      this.renderTrade(); this.renderQuotes();
      this.flash(this.refs.sellChips.querySelector(`[data-pct="${this.sellPct}"]`));
      this.sell();
    } else if (k === 'i' && this.position) { this.lastKeyTrade = performance.now(); this.switchSide('sell'); this.flash(this.refs.initialsBtn); this.sellInitials(); }
    else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }

  flash(el) {
    if (!el) return;
    el.classList.remove('pressed'); void el.offsetWidth; el.classList.add('pressed');
    setTimeout(() => el.classList.remove('pressed'), 260);
  }

  switchSide(side) {
    if (side === 'sell' && !this.position) return;
    const changed = side !== this.side;
    this.side = side;
    this.renderTrade(); this.renderQuotes();
    // El formulario entra desde el lado de su pestaña: Vender desde la derecha, Comprar desde la izquierda.
    if (changed) this.animIn(this.refs[side === 'buy' ? 'buyForm' : 'sellForm'], side === 'buy' ? 'from-l' : 'from-r', 320);
  }

  // ---------- datos ----------

  async onUrl(href) {
    const addr = detectAddress(href);
    if (addr === this.address && this.status !== 'offline' && this.status !== 'missing') return;
    this.address = addr;
    this.quote = null;
    this.key = null;
    this.lastPrice = null;
    this.orderType = 'market';
    if (this.view === 'positions' && addr) this.view = 'trade';
    if (!addr) { this.status = 'none'; this.renderAll(); this.refreshAllQuotes(); return; }
    this.status = 'loading';
    this.renderAll();
    await this.resolve();
  }

  async resolve() {
    const addr = this.address;
    const res = await send({ type: 'resolve', address: addr });
    if (addr !== this.address) return;
    if (!res.ok) { this.status = 'offline'; this.renderAll(); return; }
    if (!res.data.quote) { this.status = 'missing'; this.renderAll(); return; }
    this.quote = res.data.quote;
    this.solUsd = res.data.solUsd;
    this.key = `${this.quote.chain}:${this.quote.address}`;
    if (this.refs?.guardArea) this.refs.guardArea.innerHTML = '';
    this.status = 'ready';
    this.renderAll();
    this.renderCopilot();
    // Ajustes recomendados automáticos al abrir un token nuevo.
    const preset = PRESETS[this.quote.stage];
    if (preset && this.settings.autoPreset && this.autoAppliedKey !== this.key && !this.tour) {
      this.autoAppliedKey = this.key;
      if (!this.presetMatches(preset)) this.applyPreset(preset, true);
    }
  }

  async refreshAllQuotes() {
    const keys = Object.keys(this.st?.account.positions || {});
    if (!keys.length) { this.renderList(); return; }
    const res = await send({ type: 'quotes', keys });
    if (res.ok) { this.allQuotes = res.data.quotes || {}; if (res.data.solUsd) this.solUsd = res.data.solUsd; }
    this.renderList();
    if (this.status === 'none') this.renderToken();
  }

  async tick(force) {
    if (this.tour || document.hidden || this.host.hidden) return;
    if (this.view === 'positions' || this.status === 'none') this.refreshAllQuotes();
    if (this.status === 'missing' || this.status === 'offline') {
      if (this.address) return this.resolve();
      return;
    }
    if (!this.key) return;
    const key = this.key;
    const res = await send({ type: 'tick', key, force, address: this.address });
    if (!res.ok || key !== this.key || !res.data.quote) return;
    this.quote = res.data.quote;
    if (res.data.solUsd) this.solUsd = res.data.solUsd;
    this.renderToken(true);
    this.renderCheck();
    this.renderPosition();
    this.renderOrders();
    this.renderQuotes();
    this.renderHead();
    this.renderFresh();
  }

  // ---------- render ----------

  renderAll() {
    if (!this.el) return;
    this.renderUpdate();
    this.renderHead();
    this.renderOnboard();
    this.renderToken();
    this.renderCheck();
    this.renderReco();
    this.renderPosition();
    this.renderOrders();
    this.renderReview();
    this.renderTrade();
    this.renderQuotes();
    this.renderView();
    this.renderFresh();
  }

  renderView() {
    const r = this.refs;
    const changed = this.lastView !== undefined && this.lastView !== this.view;
    this.lastView = this.view;
    if (changed && this.view === 'positions') this.listEnterAt = performance.now();
    r.viewTrade.hidden = this.view !== 'trade';
    r.viewList.hidden = this.view !== 'positions';
    r.viewKeys.hidden = this.view !== 'keys';
    const n = Object.keys(this.st?.account.positions || {}).length;
    const o = this.orders.length;
    r.posBtnLabel.innerHTML = `${tr('Posiciones')}${n + o ? ` <b class="count">${n + o}</b>` : ''}`;
    r.posBtn.setAttribute('aria-pressed', String(this.view === 'positions'));
    this.el.querySelector('[data-v="keys"]').setAttribute('aria-pressed', String(this.view === 'keys'));
    if (this.view === 'positions') this.renderList();
    if (this.view === 'keys') this.renderKeys();
    if (changed) this.animIn({ trade: r.viewTrade, positions: r.viewList, keys: r.viewKeys }[this.view], 'view-in');
  }

  // Reinicia una animación de entrada (clase temporal) en un elemento.
  animIn(el, cls, ms = 600) {
    if (!el || reducedMotion()) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el.__animT);
    el.__animT = setTimeout(() => el.classList.remove(cls), ms);
  }

  renderOnboard() {
    const box = this.refs.onboard;
    if (this.st?.ui?.onboarded) { box.innerHTML = ''; return; }
    if (box.firstChild) return;
    box.innerHTML = `
      <div class="onboard">
        <div class="ob-head">
          <span class="ob-mark">${ICON.mark}</span>
          <div><strong>${tr('Practica sin pólvora')}</strong><span>${tr('Precios reales de Padre, SOL de mentira.')}</span></div>
        </div>
        <ol class="ob-steps">
          <li><i aria-hidden="true">1</i><p>${tr('<b>Abre un token</b> en Padre: el panel lo detecta solo.')}</p></li>
          <li><i aria-hidden="true">2</i><p>${tr('<b>Compra con SOL ficticio</b> y fija Stop y Take antes de entrar.')}</p></li>
          <li><i aria-hidden="true">3</i><p>${tr('<b>Al cerrar, revisa el trade</b>: ¿seguiste tu plan? Así aprendes de verdad.')}</p></li>
        </ol>
        <div class="ob-a">
          <button class="btn-brand" data-act="tour">${tr('Ver el recorrido guiado')}</button>
          <button class="link-btn" data-act="onboarded">${tr('Ya lo conozco')}</button>
        </div>
        <div class="onboard-tip">
          <span>${tr('Con el ratón encima del panel')}</span>
          <span class="ob-keys"><span><kbd>1</kbd>–<kbd>4</kbd> ${tr('compran')}</span><span><kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd> ${tr('venden')}</span></span>
        </div>
      </div>`;
  }

  renderHead() {
    const r = this.refs;
    const bal = Number(this.st?.account.balance);
    // Al cambiar el saldo, la diferencia sube flotando junto a la cifra (no al entrar o salir del recorrido).
    const balKey = this.tour ? 'tour' : 'real';
    if (balKey === this.balKey && isFinite(this.lastBal) && isFinite(bal) && Math.abs(bal - this.lastBal) >= 0.0005) this.floatDelta(bal - this.lastBal);
    this.balKey = balKey; this.lastBal = bal;
    roll(r.bal, bal, (v) => { r.bal.textContent = fmtSol(v, { digits: 3 }); });
    const pos = this.position;
    const pnl = pos && this.quote ? positionPnl(pos, this.quote, this.solUsd) : null;
    if (pnl) {
      r.headChip.className = `head-chip num on ${tone(pnl.pnlPct)}`;
      r.headChip.textContent = fmtPct(pnl.pnlPct, 1, { sign: true });
    } else {
      r.headChip.className = 'head-chip num';
    }
  }

  // Aviso de versión nueva (o de «recién actualizado»). Solo se repinta si cambia algo.
  renderUpdate() {
    const area = this.refs?.updArea;
    if (!area) return;
    const view = this.tour ? null : updateView(this.upd);
    const sig = view ? `${view}|${this.upd.latest}|${this.upd.notes?.version}|${getLang()}` : '';
    // La llama de la cabecera lleva un punto ámbar mientras haya versión nueva, aunque la hayas pospuesto.
    this.el.querySelector('.head .mark')?.classList.toggle('has-upd', updateView(this.upd, { respectSnooze: false }) === 'available');
    if (sig === this.updSig) return;
    this.updSig = sig;
    area.innerHTML = view ? updateCard(this.upd, view) : '';
  }

  floatDelta(d) {
    const host = this.refs.bal?.parentElement;
    if (!host || reducedMotion() || document.hidden) return;
    const s = document.createElement('span');
    s.className = `bal-delta num ${d > 0 ? 'up' : 'down'}`;
    s.setAttribute('aria-hidden', 'true');
    s.textContent = fmtSol(d, { sign: true, digits: 3 });
    host.append(s);
    const kill = () => s.remove();
    s.addEventListener('animationend', kill);
    setTimeout(kill, 1600);
  }

  renderToken() {
    const area = this.refs.tokenArea;
    const q = this.quote;
    if (this.status === 'none' || this.status === 'idle') {
      const n = Object.keys(this.st?.account.positions || {}).length;
      // Con la bienvenida a la vista sobra repetir «abre un token»: ya es su paso 1.
      const onboarding = !this.st?.ui?.onboarded && !this.tour;
      area.innerHTML = `${onboarding ? '' : `<div class="empty">${ICON.target}<p><strong>${tr('Abre un token en Padre')}</strong>${tr('Cuando estés en la página de una memecoin, aquí podrás comprarla y venderla con SOL ficticio.')}</p></div>`}
        ${n ? `<div class="sub-h">${tr('Tus posiciones abiertas')}</div>${this.listHtml()}` : ''}`;
      return;
    }
    if (this.status === 'loading') {
      area.innerHTML = `<div class="token" aria-busy="true"><div class="avatar"></div><span class="skel" style="width:70px"></span><span class="skel" style="width:84px;justify-self:end"></span><span class="skel" style="width:120px"></span><span class="skel" style="width:60px;justify-self:end"></span></div><div class="facts"><span class="skel" style="width:180px"></span></div>`;
      return;
    }
    if (this.status === 'missing') {
      area.innerHTML = `<div class="empty">${ICON.alert}<p><strong>${tr('Aún sin precio para este token')}</strong>${tr('Ni DexScreener ni Jupiter lo tienen todavía (pasa con tokens de hace segundos). Lo vuelvo a intentar solo.')}</p></div>`;
      return;
    }
    if (this.status === 'offline') {
      area.innerHTML = `<div class="empty">${ICON.alert}<p><strong>${tr('Sin conexión con las fuentes de precio')}</strong>${tr('No puedo leer el precio ahora mismo. Reintentando…')}</p></div>`;
      return;
    }
    if (!q) return;
    if (!area.querySelector('.token[data-key]') || area.querySelector('.token').dataset.key !== this.key) {
      const initial = esc((q.symbol || '?').slice(0, 1).toUpperCase());
      area.innerHTML = `
        <div class="token" data-key="${esc(this.key)}">
          <div class="avatar" style="--h:${hueFor(q.symbol)}">${q.icon ? `<img alt="" src="${esc(q.icon)}" referrerpolicy="no-referrer">` : initial}</div>
          <div class="sym">$${esc(q.symbol)}</div>
          <div class="price num" data-ref="price"></div>
          <div class="tname">${esc(q.name)}</div>
          <div class="changes num" data-ref="changes"></div>
        </div>
        <div class="facts">
          <span>MC<b class="num" data-ref="mc"></b></span>
          <span>${tr('Liq.')}<b class="num" data-ref="liq"></b></span>
          <span>SOL<b class="num" data-ref="solp"></b></span>
        </div>`;
      const img = area.querySelector('.avatar img');
      if (img) img.addEventListener('error', () => { img.parentElement.textContent = initial; }, { once: true });
      this.lastPrice = null;
    }
    const $ = (s) => area.querySelector(`[data-ref="${s}"]`);
    const price = $('price');
    if (this.lastPrice != null && q.priceUsd !== this.lastPrice) {
      const cls = q.priceUsd > this.lastPrice ? 'tick-up' : 'tick-down';
      price.classList.remove('tick-up', 'tick-down');
      void price.offsetWidth;
      price.classList.add(cls);
      clearTimeout(this.flashT);
      this.flashT = setTimeout(() => price.classList.remove(cls), 450);
    }
    this.lastPrice = q.priceUsd;
    price.textContent = fmtPrice(q.priceUsd);
    const ch = (label, v) => `<span><em>${label}</em><span class="${tone(v)}">${fmtPct(v, 1, { sign: true })}</span></span>`;
    $('changes').innerHTML = ch('5m', q.change?.m5) + ch('1h', q.change?.h1);
    $('mc').textContent = fmtCompact(q.marketCapUsd, '$');
    $('liq').textContent = q.liquidityUsd ? fmtCompact(q.liquidityUsd, '$') : tr('curva');
    $('liq').title = q.liquidityUsd ? '' : tr('Token en bonding curve: liquidez estimada a partir del market cap');
    $('solp').textContent = this.solUsd ? '$' + fmtNum(this.solUsd, 2) : '—';
  }

  // ---------- ajustes recomendados ----------

  presetSol(P) {
    const bal = this.st?.account.balance ?? 0;
    return Math.max(0.01, Math.round((bal * P.sizePct) / 100 * 100) / 100);
  }

  presetMatches(P) {
    const s = this.settings, r = this.refs;
    const amountOk = s.sizeMode === 'pct'
      ? parseNum(r.amount.value) === P.sizePct
      : Math.abs(parseNum(r.amount.value) - this.presetSol(P)) < 0.0051;
    return amountOk && s.maxSlippagePct === P.maxSlippagePct && s.priorityFee === P.priorityFee
      && Number(s.sellSlippagePct) === P.sellSlippagePct && Number(s.tipSol) === P.tipSol
      && r.useSl.checked && parseNum(r.slPct.value) === P.slPct && !!s.useTrail === P.trailing
      && r.useTp.checked && parseNum(r.tpPct.value) === P.tpPct;
  }

  applyPreset(P, auto) {
    const r = this.refs;
    const settings = {
      maxSlippagePct: P.maxSlippagePct, sellSlippagePct: P.sellSlippagePct, priorityFee: P.priorityFee, tipSol: P.tipSol,
      useSl: true, defaultSlPct: P.slPct, useTrail: P.trailing, useTp: true, defaultTpPct: P.tpPct,
    };
    this.st.settings = { ...this.st.settings, ...settings };
    send({ type: 'saveSettings', settings });
    r.useSl.checked = true; r.slPct.value = fmtNum(P.slPct, 0);
    r.useTp.checked = true; r.tpPct.value = fmtNum(P.tpPct, 0);
    r.amount.value = this.settings.sizeMode === 'pct' ? fmtNum(P.sizePct, 1) : fmtNum(this.presetSol(P), 2);
    if (this.side !== 'buy') this.side = 'buy';
    this.renderTrade(); this.renderQuotes(); this.renderReco();
    this.toast(auto ? 'info' : 'ok', '', {
      title: `${tr(auto ? 'Ajustes aplicados solos' : 'Ajustes aplicados')} · ${tr(P.name).toLowerCase()}`,
      stats: [
        { k: tr('Tamaño'), v: `${fmtNum(P.sizePct, 0)} %` },
        { k: P.trailing ? tr('Stop din.') : 'Stop', v: `−${P.slPct} %`, t: 'down' },
        { k: 'Take', v: `+${P.tpPct} %`, t: 'up' },
        { k: 'Slip.', v: `${P.maxSlippagePct} %` },
        { k: tr('Prio. + tip'), v: fmtSol(P.priorityFee + P.tipSol) },
      ],
    });
  }

  ago(ts) {
    if (!ts) return '';
    const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (m < 1) return tr('hace segundos');
    if (m < 60) return tr('hace {n} min', { n: m });
    const h = Math.round(m / 60);
    if (h < 48) return tr('hace {n} h', { n: h });
    return tr('hace {n} d', { n: Math.round(h / 24) });
  }

  // ---------- chequeo de seguridad ----------

  // Junta lo que Padre enseña en la página del token, lo visto antes en Trenches y nuestro precio.
  screenFacts() {
    const q = this.quote;
    if (!q || this.status !== 'ready') return null;
    const mint = q.chain === 'solana' ? q.address : null;
    const now = Date.now();
    if (!this.pageFacts || now - this.pageFacts.at > 4000 || this.pageFacts.key !== this.key) {
      this.pageFacts = { at: now, key: this.key, f: location.href.includes(q.address) ? readTokenData(document) : {} };
      this.padrePreset = readPadrePreset(document);
      // La comisión real del token según Padre: el motor la usa para simular compras y ventas.
      const tax = this.pageFacts.f.taxPct;
      if (tax != null && this.sentTax?.key !== this.key || (tax != null && this.sentTax?.pct !== tax)) {
        this.sentTax = { key: this.key, pct: tax };
        send({ type: 'padreTax', items: [{ key: this.key, pct: tax }] });
        if (this.quote && this.quote.padreTaxPct !== tax) { this.quote = { ...this.quote, padreTaxPct: tax }; this.renderQuotes(); }
      }
      this.renderPadreSync();
    }
    const curve = q.stage === 'new';
    if (mint) this.requestShield(q);
    const sh = this.shield?.key === this.key ? this.shield.data : null;
    return mergeFacts(
      { curve, mcUsd: q.marketCapUsd, liqUsd: curve ? null : q.liquidityUsd },
      this.pageFacts.f,
      cachedFacts(mint),
      { copies: sh?.copies || null, chart: sh?.chart || null, creator: sh?.creator || null },
    );
  }

  // Escudo anti-rug: copias del nombre y gráfico de la última hora (lo calcula el fondo, con caché).
  requestShield(q) {
    const now = Date.now();
    if (this.shieldReq && this.shieldReq.key === this.key && now - this.shieldReq.at < 60_000) return;
    this.shieldReq = { key: this.key, at: now };
    const key = this.key;
    send({ type: 'shield', mint: q.address, name: q.name, symbol: q.symbol, createdAt: q.pairCreatedAt, mcUsd: q.marketCapUsd }).then((res) => {
      if (!res?.ok || !res.data || key !== this.key) return;
      this.shield = { key, data: res.data };
      this.checkSig = '';
      this.renderCheck();
    });
  }

  // ---------- Optimizar los ajustes de Padre (cuenta real) ----------
  async openPadreOpt() {
    this.popt = { stage: 'confirm', backup: await getPadreBackup() };
    this.renderPadreOpt();
    this.refs.padreArea?.scrollIntoView?.({ block: 'nearest' });
    this.refs.padreArea?.querySelector('[data-act="padreApply"]')?.focus();
  }

  renderPadreOpt() {
    const area = this.refs.padreArea;
    if (!area) return;
    const o = this.popt;
    if (!o) { area.innerHTML = ''; return; }
    const sx = (v) => fmtSol(v);
    const rows = PADRE_PLAN.presets.map((p) => `<tr><th>${tr(p.name)}</th><td class="num">${sx(p.buy.prio)} · ${sx(p.buy.tip)} · ${p.buy.slip} %</td><td class="num">${sx(p.sell.prio)} · ${sx(p.sell.tip)} · ${p.sell.slip} %</td></tr>`).join('');
    let body = '';
    if (o.stage === 'confirm') {
      body = `
        <p>${tr('Voy a cambiar los ajustes de <b>tu cuenta de Padre</b>, que se usan en tus trades reales. Guardo una copia de los actuales para poder deshacerlo.')}</p>
        <table class="popt-t"><thead><tr><td></td><th>${tr('Compra')}</th><th>${tr('Venta')}</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="popt-legend">${tr('Prioridad · tip (SOL) · slippage. MEV «Secure» en todos.')}</p>
        <ul class="popt-list">${[...new Set(planToggles(PADRE_PLAN).map((t) => t.why))].map((why) => `<li><b>${tr(why)}:</b> ${planToggles(PADRE_PLAN).filter((t) => t.why === why).map((t) => tr(t.label).replace(/ (en|in) Trenches$/, '')).join(' · ')}.</li>`).join('')}</ul>
        <p class="popt-legend">${tr('No toco colores, idioma, atajos ni nada de tu gusto personal. Si Padre ha quitado alguna opción, me la salto.')}</p>
        <p class="popt-why">${tr('El tip de 0,01 SOL que trae Padre por defecto cuesta 0,02 SOL por trade: con 0,1 SOL de compra son un 20 % antes de empezar. Con 0,001 la orden entra igual de rápido casi siempre.')}</p>
        <div class="review-a">
          ${o.backup ? `<button class="link-btn" data-act="padreUndo">${tr('Deshacer lo anterior')}</button>` : ''}
          <button class="link-btn" data-act="padreCancel">${tr('Cancelar')}</button>
          <button class="btn-brand" data-act="padreApply">${tr('Aplicar en Padre')}</button>
        </div>`;
    } else if (o.stage === 'run') {
      body = `<p class="popt-run" aria-live="polite"><span class="popt-spin" aria-hidden="true"></span>${esc(o.step || tr('Abriendo los ajustes de Padre…'))}</p>
        <p class="popt-legend">${tr('No toques Padre mientras tanto: tardo unos segundos.')}</p>`;
    } else if (o.stage === 'done') {
      const ch = o.changes || [];
      body = `
        <p>${ch.length ? tr('Listo: he cambiado {n} ajustes en Padre.', { n: ch.length }) : tr('Tu Padre ya tenía estos ajustes. No he cambiado nada.')}</p>
        ${ch.length ? `<ul class="popt-changes">${ch.slice(0, 40).map((c) => `<li><span>${esc(c.what)}</span><b class="num">${esc(String(c.from ?? '—'))} → ${esc(String(c.to))}</b></li>`).join('')}</ul>` : ''}
        <p class="popt-legend">${o.undone ? tr('Has vuelto a tus ajustes anteriores.') : tr('Usa P1 en los nuevos pares y P2 en los graduados. La práctica ya cobra lo mismo.')}</p>
        <div class="review-a">
          ${ch.length && !o.undone ? `<button class="link-btn" data-act="padreUndo">${tr('Deshacer')}</button>` : ''}
          <button class="btn-brand" data-act="padreCancel">${tr('Cerrar')}</button>
        </div>`;
    } else if (o.stage === 'error') {
      body = `<p class="popt-err">${esc(o.error)}</p>
        <div class="review-a"><button class="link-btn" data-act="padreCancel">${tr('Cerrar')}</button><button class="btn-brand" data-act="padreApply">${tr('Reintentar')}</button></div>`;
    }
    area.innerHTML = `<section class="review popt" aria-labelledby="fx-popt-h"><div class="review-h"><b id="fx-popt-h">${tr('Optimizar Padre')}</b><span>${tr('P1 nuevos · P2 graduados · P3 urgente')}</span></div>${body}</section>`;
  }

  async runPadreOpt(undo = false) {
    if (this.popt?.stage === 'run') return;
    this.popt = { stage: 'run', step: '' };
    this.renderPadreOpt();
    const onStep = (t) => { if (this.popt?.stage === 'run') { this.popt.step = t; this.renderPadreOpt(); } };
    try {
      const res = undo ? await restorePadreBackup({ onStep }) : await applyPadrePlan(PADRE_PLAN, { onStep });
      if (!undo) {
        // La práctica cobra lo mismo que el P1 recién puesto (en cada token el ajuste automático elige P1 o P2).
        const P = PADRE_PLAN.presets[0];
        const settings = { priorityFee: P.buy.prio, tipSol: P.buy.tip, maxSlippagePct: P.buy.slip, sellSlippagePct: P.sell.slip, mevSecure: PADRE_PLAN.mev };
        this.st.settings = { ...this.st.settings, ...settings };
        send({ type: 'saveSettings', settings });
      }
      this.popt = { stage: 'done', changes: res.changes, undone: undo };
      this.padreSyncSig = null; this.pageFacts = null;
    } catch (e) {
      this.popt = { stage: 'error', error: e?.message || String(e) };
    }
    this.renderPadreOpt();
  }

  // Si la extensión simula con otra prioridad, tip o slippage que el preset que usas en Padre, lo decimos.
  renderPadreSync() {
    const el = this.refs?.padreSync;
    if (!el) return;
    const P = this.padrePreset, s = this.settings;
    const same = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 1e-9;
    const eqRun = (a, b) => a && b && same(a.prio, b.prio) && same(a.tip, b.tip) && same(a.slip, b.slip);
    // ¿El preset activo de Padre es uno de los optimizados? Entonces solo importa que sea el adecuado al token.
    const planned = P && PADRE_PLAN.presets.find((x) => eqRun(P.buy, x.buy) && (!P.sell || eqRun(P.sell, x.sell)));
    const want = PADRE_PLAN.presets.find((x) => x.stage && x.stage === this.quote?.stage);
    let html = '';
    if (planned && want && `P${want.n}` !== P.id && planned.stage) {
      html = `<div class="psync"><span>${tr(want.stage === 'graduated'
        ? 'Este token ya está <b>graduado</b>: en Padre cambia a <b>P{n}</b> (menos slippage y prioridad que en la curva).'
        : 'Este token sigue en su <b>curva</b>: en Padre cambia a <b>P{n}</b> (más margen de slippage para entrar).', { n: want.n })}</span></div>`;
    } else if (!planned) {
      const differs = P && (!same(P.buy.prio, s.priorityFee) || !same(P.buy.tip, s.tipSol) || !same(P.buy.slip, s.maxSlippagePct)
        || (P.sell && !same(P.sell.slip, s.sellSlippagePct)) || (P.buy.mev != null && P.buy.mev !== !!s.mevSecure));
      if (differs) html = `<div class="psync">
        <span>${tr('En Padre usas <b>{id}</b>: prio {p} · tip {t} · slip. {sl} %{sell}', { id: esc(P.id), p: fmtSol(P.buy.prio), t: fmtSol(P.buy.tip), sl: fmtNum(P.buy.slip, 1), sell: P.sell ? tr(' (venta {v} %)', { v: fmtNum(P.sell.slip, 1) }) : '' })}</span>
        <span class="psync-acts"><button class="psync-btn" data-act="padreSync">${tr('Usar en la práctica')}</button><button class="psync-btn alt" data-act="padreOpt">${tr('Optimizar Padre')}</button></span>
      </div>`;
    }
    if (html === this.padreSyncSig) return;
    this.padreSyncSig = html;
    el.innerHTML = html;
  }

  screenSnapshot() {
    const f = this.screenFacts();
    if (!f) return null;
    const res = screenToken(f, { rigor: this.settings.screenRigor });
    const { at, ...facts } = f;
    return { verdict: res.verdict, risks: screenRisks(res), facts };
  }

  renderCheck() {
    const area = this.refs.checkArea;
    if (!area) return;
    const f = this.status === 'ready' ? this.screenFacts() : null;
    if (!f) { if (area.innerHTML) area.innerHTML = ''; this.checkSig = ''; return; }
    const res = screenToken(f, { rigor: this.settings.screenRigor });
    const open = !!this.st?.ui?.checkOpen;
    const sig = JSON.stringify([open, getLang(), res.score, res.checks.map((c) => [c.id, c.level, c.value, c.n, c.sold, c.curve, c.copy?.kind, c.chart?.signals?.length])]);
    if (sig === this.checkSig && area.firstElementChild) return;
    this.checkSig = sig;
    const V = VERDICT[res.verdict];
    const known = res.checks.filter((c) => c.level !== 'na');
    const missing = res.checks.filter((c) => c.level === 'na').map((c) => c.id);
    const dots = known.map((c) => `<i class="lv-${c.level}" title="${esc(checkName(c.id))}"></i>`).join('');
    const tally = [res.ok && tr('{n} bien', { n: res.ok }), res.warn && tr('{n} ojo', { n: res.warn }), res.bad && tr('{n} peligro', { n: res.bad })].filter(Boolean).join(' · ');
    const lvTxt = { ok: tr('Bien'), warn: tr('Ojo'), bad: tr('Peligro'), na: tr('Sin dato') };
    const rows = res.checks.map((c) => `
      <div class="chk-row lv-${c.level}">
        <dt><span class="chk-name"><i></i>${checkName(c.id)}</span><b class="num">${esc(checkValue(c))}</b><em>${lvTxt[c.level]}</em></dt>
        <dd>${esc(checkWhy(c))}</dd>
      </div>`).join('');
    const settled = area.querySelector('.chk') ? ' settled' : '';
    const needTrenches = missing.some((id) => id === 'snipers' || id === 'insiders');
    area.innerHTML = `
      <div class="chk is-${res.verdict}${open ? ' open' : ''}${settled}">
        <button class="chk-head" data-act="checkToggle" aria-expanded="${open}" aria-controls="fx-chk-body">
          <span class="chk-verdict"><span class="chk-shield" aria-hidden="true"></span>${tr(V.label)}</span>
          ${res.score != null ? `<span class="chk-score sc-${scoreBand(res.score)}" title="${esc(tr('Nota del escudo anti-rug (0-100)'))}"><b class="num">${res.score}</b>/100</span>` : ''}
          <span class="chk-dots" aria-hidden="true">${dots}</span>
          <span class="chk-tally" title="${esc(tally)}">${tally || tr('sin datos aún')}</span>
          <span class="reco-more">${open ? tr('Ocultar') : tr('Detalles')}${ICON.chevron}</span>
        </button>
        <div class="chk-body" id="fx-chk-body" ${open ? '' : 'hidden'}>
          <dl class="chk-list">${rows}</dl>
          ${needTrenches ? `<p class="chk-note">${tr('Snipers e insiders solo salen en las tarjetas de Trenches: abre Trenches un momento y los recuerdo para este token.')}</p>` : ''}
          <p class="chk-note">${tr('Datos de Padre y de las fuentes de precio. Es una ayuda para filtrar, no una garantía: un token puede pasar el chequeo y aun así hundirse.')}</p>
        </div>
      </div>`;
  }

  renderReco() {
    const area = this.refs.recoArea;
    const P = this.status === 'ready' ? PRESETS[this.quote?.stage] : null;
    if (!P) { area.innerHTML = ''; return; }
    const open = !!this.st?.ui?.recoOpen;
    const applied = this.presetMatches(P);
    const when = P.id === 'graduated'
      ? (this.quote.graduatedAt ? tr('graduado {ago}', { ago: this.ago(Date.parse(this.quote.graduatedAt)) }) : tr(P.where))
      : (this.quote.pairCreatedAt ? tr('creado {ago}', { ago: this.ago(this.quote.pairCreatedAt) }) : tr(P.where));
    const sol = this.presetSol(P);
    const row = (label, value, why) => `<div class="reco-row"><dt>${label}<b class="num">${value}</b></dt><dd>${why}</dd></div>`;
    area.innerHTML = `
      <div class="reco is-${P.id} ${open ? 'open' : ''}">
        <button class="reco-head" data-act="recoToggle" aria-expanded="${open}" aria-controls="fx-reco-body">
          <span class="stage"><i></i>${tr(P.name)}</span>
          <span class="reco-when">${esc(when)}</span>
          <span class="reco-more">${open ? tr('Ocultar') : tr('Por qué')}${ICON.chevron}</span>
        </button>
        <div class="reco-line">
          <span>${tr('Recomendado: <b class="num">{size} %</b> saldo · Stop <b class="num">−{sl} %</b>{trail} · Take <b class="num">+{tp} %</b> · Slip. <b class="num">{slip} %</b>', { size: fmtNum(P.sizePct, 0), sl: P.slPct, trail: P.trailing ? tr(' din.') : '', tp: P.tpPct, slip: P.maxSlippagePct })}</span>
          <button class="reco-apply ${applied ? 'done' : ''}" data-act="recoApply" ${applied ? 'aria-disabled="true"' : ''}>${applied ? `${ICON.check}${tr('Aplicados')}` : tr('Aplicar')}</button>
        </div>
        <div class="reco-body" id="fx-reco-body" ${open ? '' : 'hidden'}>
          <p class="reco-intro">${tr(P.intro)}</p>
          <dl class="reco-list">
            ${row(tr('Tamaño'), `${fmtNum(P.sizePct, 0)} % · ${fmtSol(sol, { digits: 2 })} SOL`, tr(P.why.size))}
            ${row('Stop', `−${P.slPct} %${P.trailing ? tr(' dinámico') : ''}`, tr(P.why.stop))}
            ${row('Take', `+${P.tpPct} %`, tr(P.why.take))}
            ${row(tr('Slippage máx.'), tr('{b} % compra · {s} % venta', { b: P.maxSlippagePct, s: P.sellSlippagePct }), tr(P.why.slippage))}
            ${row(tr('Prioridad + tip'), `${fmtSol(P.priorityFee)} + ${fmtSol(P.tipSol)} SOL`, tr(P.why.priority))}
          </dl>
          <p class="reco-tip">${tr(P.tip)}</p>
          <div class="reco-foot">
            <button class="trail auto" data-act="recoAuto" role="switch" aria-checked="${!!this.settings.autoPreset}"><span class="sw"></span><span>${tr('<b>Aplicar siempre</b> al abrir cada token')}</span></button>
          </div>
          <div class="popt-cta"><span>${tr('¿Lo quieres igual en tu Padre de verdad? Un clic pone P1 para nuevos pares, P2 para graduados y P3 para salir rápido.')}</span><button class="btn-brand" data-act="padreOpt">${tr('Optimizar Padre')}</button></div>
          <p class="reco-note">${tr('Son puntos de partida para practicar, no reglas fijas: ajústalos a tu estilo y mira en Estadísticas cuáles te funcionan.')}</p>
        </div>
      </div>`;
  }

  fmtPnl(sol, opts = {}) {
    if (this.settings.pnlUnit === 'usd' && this.solUsd) return fmtUsd(sol * this.solUsd, opts);
    return `${fmtSol(sol, opts)} SOL`;
  }

  renderPosition() {
    const area = this.refs.posArea;
    const pos = this.position;
    if (!pos || this.status !== 'ready') { area.innerHTML = ''; this.editing = null; return; }
    const pnl = positionPnl(pos, this.quote, this.solUsd);
    const t = tone(pnl?.pnlSol);
    const nowMc = this.quote?.marketCapUsd;
    const entryMc = pos.avgEntryUsd && this.quote?.priceUsd
      ? (this.quote.marketCapUsd * pos.avgEntryUsd) / this.quote.priceUsd : pos.entryMcUsd;
    if (!area.querySelector('.pos') || area.querySelector('.pos').dataset.id !== pos.id) {
      area.innerHTML = `
        <div class="pos" data-id="${esc(pos.id)}">
          <span class="pos-label">${tr('Tu posición')}</span>
          <span class="pos-value num" data-ref="pval" style="text-align:right"></span>
          <button class="pos-pnl num" data-ref="ppnl" data-act="unitPnl" title="${tr('Cambiar entre SOL y dólares')}"></button>
          <div class="range" data-ref="prange" hidden>
            <div class="range-track"><i class="range-fill" data-ref="pfill"></i><i class="range-zero" data-ref="pzero"></i><i class="range-peak" data-ref="ppeak" hidden></i><span class="range-dot-wrap" data-ref="pdot"><i class="range-dot"></i></span></div>
            <div class="range-labels"><span class="down" data-ref="plo"></span><span class="up" data-ref="phi"></span></div>
          </div>
          <div class="pos-meta" data-ref="pmeta"></div>
          <div class="targets" data-ref="ptargets"></div>
        </div>`;
    }
    const $ = (s) => area.querySelector(`[data-ref="${s}"]`);
    $('pval').innerHTML = this.settings.pnlUnit === 'usd' && this.solUsd ? fmtUsd(pnl?.value * this.solUsd) : `${fmtSol(pnl?.value)} SOL`;
    $('ppnl').className = `pos-pnl num ${t}`;
    // Brillo de fondo según vas ganando o perdiendo, y el resultado rueda hasta su nuevo valor.
    area.querySelector('.pos').dataset.tone = t;
    const pnlEl = $('ppnl');  // referencia fija: si la posición se cierra a mitad, la animación no busca un nodo que ya no existe
    roll(pnlEl, Number(pnl?.pnlSol), (v) => {
      const pct = pnl && Math.abs(pnl.pnlSol) > 1e-12 ? pnl.pnlPct * (v / pnl.pnlSol) : pnl?.pnlPct;
      pnlEl.innerHTML = `${this.fmtPnl(v, { sign: true })}<small>${fmtPct(pct, 1, { sign: true })}</small>`;
    });
    $('pmeta').innerHTML = `
      <span>${tr('Entrada')} <b class="num">${fmtCompact(entryMc, '$')}</b> → <b class="num">${fmtCompact(nowMc, '$')}</b></span>
      <span>${tr('Invertido')} <b class="num">${fmtSol(pos.costSol)}</b></span>
      <span><b class="num">${fmtCompact(pos.qty)}</b> tokens</span>`;
    this.renderRange(pnl, pos);
    if (!this.editing) this.renderTargets();
  }

  renderRange(pnl, pos) {
    const $ = (s) => this.refs.posArea.querySelector(`[data-ref="${s}"]`);
    const box = $('prange');
    if (!box) return;
    // Con stop dinámico, el stop efectivo va por debajo del máximo alcanzado.
    const trailing = !!(pos.sl?.trailing && (pos.peakPct ?? 0) > 0);
    const stopLevel = stopLevelPct(pos);
    const m = rangeModel(pnl?.pnlPct, pos, stopLevel);
    box.hidden = !m;
    if (!m) return;
    const a = Math.min(m.x0, m.x) * 100, b = Math.max(m.x0, m.x) * 100;
    const fill = $('pfill');
    fill.className = `range-fill ${m.x >= m.x0 ? 'up' : 'down'}`;
    fill.style.clipPath = `inset(0 ${(100 - b).toFixed(2)}% 0 ${a.toFixed(2)}%)`;
    $('pzero').style.transform = `translateX(${(m.x0 * 100).toFixed(2)}%)`;
    const dot = $('pdot');
    dot.style.transform = `translateX(${(m.x * 100).toFixed(2)}%)`;
    dot.className = `range-dot-wrap ${tone(pnl.pnlPct)} ${m.near >= 0.8 ? 'near' : ''}`;
    $('plo').textContent = pos.sl
      ? (trailing ? `${tr('Stop dinámico')} ${fmtPct(stopLevel, 0, { sign: true })}` : `Stop ${fmtPct(-pos.sl.pct, 0)}${pos.sl.trailing ? tr(' · dinámico') : ''}`)
      : '';
    $('phi').textContent = m.hasTp ? `Take ${fmtPct(m.R, 0, { sign: true })}` : '';
    const peak = $('ppeak');
    if (trailing && pos.peakPct > 0) {
      const px = Math.min(1, Math.max(0, (pos.peakPct - m.L) / (m.R - m.L)));
      peak.hidden = false;
      peak.style.transform = `translateX(${(px * 100).toFixed(2)}%)`;
      peak.title = tr('Máximo alcanzado: {p}', { p: fmtPct(pos.peakPct, 1, { sign: true }) });
    } else peak.hidden = true;
    box.setAttribute('aria-label', tr('Recorrido: {p}', { p: fmtPct(pnl.pnlPct, 1, { sign: true }) }));
  }

  renderTargets() {
    const box = this.refs.posArea.querySelector('[data-ref="ptargets"]');
    const pos = this.position;
    if (!box || !pos) return;
    const one = (kind) => {
      const on = !!pos[kind];
      const label = kind === 'tp' ? 'Take profit' : 'Stop loss';
      const short = kind === 'tp' ? 'Take' : (pos.sl?.trailing ? tr('Stop din.') : 'Stop');
      const val = on ? `${kind === 'tp' ? '+' : '−'}${fmtNum(pos[kind].pct, 0)}%` : tr('Añadir');
      return `<button class="target ${kind} ${on ? 'on' : ''}" data-act="editTarget" data-kind="${kind}" title="${label}: ${on ? val : tr('sin fijar')}"><span>${short}</span><b>${val}</b></button>`;
    };
    box.innerHTML = one('sl') + one('tp');
  }

  startEditTarget(kind) {
    const box = this.refs.posArea.querySelector('[data-ref="ptargets"]');
    const pos = this.position;
    if (!box || !pos) return;
    this.editing = kind;
    const btn = box.querySelector(`.target.${kind}`);
    const cur = pos[kind]?.pct ?? (kind === 'tp' ? this.settings.defaultTpPct : this.settings.defaultSlPct);
    const edit = document.createElement('label');
    edit.className = 'target-edit';
    edit.innerHTML = `<span>${kind === 'tp' ? 'Take +' : 'Stop −'}</span><input inputmode="decimal" value="${fmtNum(cur, 0)}" aria-label="${tr('Porcentaje')}"><span>%</span>`;
    btn.replaceWith(edit);
    const input = edit.querySelector('input');
    input.focus(); input.select();
    const commit = async (save) => {
      if (this.editing !== kind) return;
      this.editing = null;
      if (save) {
        const v = parseNum(input.value);
        const payload = { type: 'setTargets', key: this.key };
        payload[kind === 'tp' ? 'tpPct' : 'slPct'] = isFinite(v) && v > 0 ? v : 0;
        const res = await send(payload);
        if (!res.ok) this.toast('err', res.error);
      }
      this.renderTargets();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') commit(true);
      if (e.key === 'Escape') commit(false);
    });
    input.addEventListener('blur', () => commit(true));
  }

  renderOrders() {
    const area = this.refs.ordersArea;
    const mine = this.status === 'ready' ? this.orders.filter((o) => o.key === this.key) : [];
    if (!mine.length) { area.innerHTML = ''; return; }
    const mc = this.quote?.marketCapUsd;
    area.innerHTML = `<div class="orders">${mine.map((o) => {
      const dist = mc ? (o.mc / mc - 1) * 100 : null;
      return `<div class="order">${ICON.clock}<span>${tr('Comprar <b class="num">{sol} SOL</b> si MC ≤ <b class="num">{mc}</b>', { sol: fmtSol(o.solIn), mc: fmtCompact(o.mc, '$') })}${dist != null ? ` <em class="num">(${fmtPct(dist, 0, { sign: true })})</em>` : ''}</span><button data-act="cancelOrder" data-id="${esc(o.id)}">${tr('Cancelar')}</button></div>`;
    }).join('')}</div>`;
  }

  // Revisión rápida al cerrar una posición.
  openReview(round) {
    this.review = round;
    this.reviewDraft = { tags: [], followedPlan: null };
    this.reviewFresh = true;
    this.renderReview();
  }

  renderReview() {
    const area = this.refs.reviewArea;
    const r = this.review;
    if (!r) { area.innerHTML = ''; return; }
    const d = this.reviewDraft;
    let box = area.querySelector('.review');
    if (!box || box.dataset.id !== String(r.id)) {
      const t = tone(r.pnlSol);
      // Solo al abrirla: la tarjeta entra con un barrido de color y el resultado cuenta desde cero.
      const fresh = this.reviewFresh && !reducedMotion();
      const sparks = fresh && r.pnlSol > 0 ? `<span class="sparks" aria-hidden="true">${'<i></i>'.repeat(6)}</span>` : '';
      area.innerHTML = `
        <div class="review ${fresh ? `enter rv-${t}` : ''}" data-id="${esc(r.id)}" role="group" aria-label="${tr('Revisión del trade')}">
          <div class="review-h"><span>${tr('Trade cerrado')} · <b>$${esc(r.symbol)}</b></span><span class="review-res"><b class="num ${t}" data-ref="rvPnl"></b>${sparks}</span></div>
          <div class="review-q">${tr('¿Seguiste tu plan?')}
            <span class="yn">
              <button data-act="plan" data-v="yes">${tr('Sí')}</button>
              <button data-act="plan" data-v="no">${tr('No')}</button>
            </span>
          </div>
          <div class="tags">${REVIEW_TAGS.map((tg) => `<button class="tag-chip" data-act="tag" data-id="${tg.id}">${tr(tg.label)}</button>`).join('')}</div>
          <div class="review-a"><button class="link-btn" data-act="reviewSkip">${tr('Ahora no')}</button><button class="btn-brand" data-act="reviewSave">${tr('Guardar revisión')}</button></div>
        </div>`;
      box = area.querySelector('.review');
      const el = box.querySelector('[data-ref="rvPnl"]');
      const show = (v) => {
        const pct = Math.abs(r.pnlSol) > 1e-12 ? r.pnlPct * (v / r.pnlSol) : r.pnlPct;
        el.textContent = `${fmtSol(v, { sign: true })} SOL · ${fmtPct(pct, 1, { sign: true })}`;
      };
      el.__v = fresh ? 0 : r.pnlSol;
      if (fresh) { show(0); roll(el, Number(r.pnlSol), show, 900); } else show(r.pnlSol);
    }
    this.reviewFresh = false;
    box.querySelector('[data-v="yes"]').setAttribute('aria-pressed', String(d.followedPlan === true));
    box.querySelector('[data-v="no"]').setAttribute('aria-pressed', String(d.followedPlan === false));
    box.querySelectorAll('.tag-chip').forEach((b) => b.setAttribute('aria-pressed', String(d.tags.includes(b.dataset.id))));
  }

  async saveReview() {
    const r = this.review;
    if (!r) return;
    const res = await send({ type: 'review', id: r.id, tags: this.reviewDraft.tags, followedPlan: this.reviewDraft.followedPlan });
    this.review = null;
    this.renderReview();
    if (res.ok) this.toast('ok', tr('La verás en Estadísticas: plan vs. sin plan.'), { title: tr('Revisión guardada') });
    else this.toast('err', res.error);
  }

  renderTrade() {
    const r = this.refs;
    const ready = this.status === 'ready';
    r.tradeArea.hidden = !ready;
    if (!ready) return;
    const s = this.settings;
    const hasPos = !!this.position;
    if (!hasPos && this.side === 'sell') this.side = 'buy';
    const seg = this.el.querySelector('.seg');
    seg.dataset.side = this.side;
    seg.querySelectorAll('button').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.side === this.side));
      if (b.dataset.side === 'sell') {
        b.disabled = !hasPos;
        b.title = hasPos ? '' : tr('Compra primero para poder vender');
      }
    });
    r.buyForm.hidden = this.side !== 'buy';
    r.sellForm.hidden = this.side !== 'sell';

    // Tipo de orden
    r.buyForm.querySelectorAll('[data-act="otype"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.o === this.orderType)));
    r.limitRow.hidden = this.orderType !== 'limit';

    // Unidad SOL / %
    const pct = s.sizeMode === 'pct';
    r.unit.textContent = pct ? tr('% saldo') : 'SOL';
    r.amount.setAttribute('aria-label', pct ? tr('Porcentaje de tu saldo a usar') : tr('Cantidad de SOL a usar'));
    const quick = pct ? s.quickPcts : s.quickBuys;
    const sig = (pct ? 'p' : 's') + quick.join('|');
    if (r.quickBuys.dataset.sig !== sig) {
      r.quickBuys.dataset.sig = sig;
      r.quickBuys.innerHTML = quick.map((v, i) => `<button class="chip num" data-act="quick" data-v="${v}" data-k="${i + 1}" aria-pressed="false">${fmtNum(v, 3)}${pct ? '%' : ''}</button>`).join('');
    }
    r.trailBtn.hidden = !r.useSl.checked;
    r.trailBtn.setAttribute('aria-checked', String(!!s.useTrail));
    this.syncQuickPressed();
    this.syncOpts();
    r.sellChips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.pct) === this.sellPct)));
  }

  syncQuickPressed() {
    const v = parseNum(this.refs.amount.value);
    this.refs.quickBuys.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(Number(c.dataset.v) === v)));
  }

  syncOpts(persist) {
    const r = this.refs;
    r.optTp.classList.toggle('on', r.useTp.checked);
    r.optSl.classList.toggle('on', r.useSl.checked);
    r.trailBtn.hidden = !r.useSl.checked;
    if (persist) {
      const tp = parseNum(r.tpPct.value), sl = parseNum(r.slPct.value);
      const settings = { useTp: r.useTp.checked, useSl: r.useSl.checked };
      if (tp > 0) settings.defaultTpPct = tp;
      if (sl > 0) settings.defaultSlPct = sl;
      send({ type: 'saveSettings', settings });
    }
  }

  solFromInput() {
    const v = parseNum(this.refs.amount.value);
    if (!(v > 0)) return NaN;
    if (this.settings.sizeMode === 'pct') {
      // El % es del saldo, pero dejando sitio para la priority fee (si no, el 100 % nunca se podría comprar).
      const bal = this.st?.account.balance ?? 0;
      return Math.max(0, Math.min(bal * Math.min(v, 100) / 100, bal - txCost(this.settings)));
    }
    return v;
  }

  dailyState() {
    const limit = Number(this.settings.dailyLossLimit) || 0;
    if (!limit || !this.st) return null;
    const today = realizedSince(this.st.account, startOfDay());
    return { limit, today, locked: today <= -limit };
  }

  initialsPlan() {
    const pos = this.position;
    if (!pos || !this.quote || !this.solUsd) return null;
    const s = this.settings;
    const all = simulateSell({ qty: pos.qty, quote: this.quote, solUsd: this.solUsd, settings: s });
    if (!(all.netSol > pos.costSol)) return { ok: false };
    let lo = 0, hi = pos.qty;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (simulateSell({ qty: mid, quote: this.quote, solUsd: this.solUsd, settings: s }).netSol >= pos.costSol) hi = mid; else lo = mid;
    }
    return { ok: true, pct: (hi / pos.qty) * 100 };
  }

  renderQuotes() {
    const r = this.refs;
    if (this.status !== 'ready' || !this.quote) return;
    const s = this.settings;
    const bal = this.st?.account.balance ?? 0;
    const sym = esc(this.quote.symbol);
    const isLimit = this.orderType === 'limit';

    // Límite diario
    const daily = this.dailyState();
    r.daily.innerHTML = daily
      ? `<span class="${daily.locked ? 'bad' : daily.today < 0 ? 'warn' : ''}" title="${tr('Pérdida realizada hoy frente a tu límite diario')}">${tr('Hoy')} ${fmtSol(daily.today, { sign: true })} / −${fmtSol(daily.limit)}</span>`
      : '';

    // Orden límite
    let limitMc = NaN;
    if (isLimit) {
      limitMc = parseMc(r.limitMc.value);
      const mc = this.quote.marketCapUsd;
      // Escala: de tu objetivo (punto) a donde está ahora; el tramo ámbar es lo que tiene que caer.
      const x = limitMc > 0 && mc && limitMc < mc ? (limitMc / mc) * 100 : null;
      const scale = x == null ? '' : `<span class="lim-scale" aria-hidden="true"><b>${fmtCompact(limitMc, '$')}</b><span class="lim-track"><i style="left:${x.toFixed(1)}%"></i><em style="left:${x.toFixed(1)}%"></em></span><b>${fmtCompact(mc, '$')}</b></span>`;
      r.limitHint.innerHTML = limitMc > 0 && mc
        ? (limitMc >= mc ? `<span class="bad">${tr('Ya está por debajo ({mc}): usa «Ahora»', { mc: fmtCompact(mc, '$') })}</span>` : scale + `<span>${tr('Ahora {mc} · tiene que caer un <b>{pct}</b>', { mc: fmtCompact(mc, '$'), pct: fmtPct((1 - limitMc / mc) * 100, 0) })}</span>`)
        : tr('Ahora {mc}. Escribe p. ej. {ex}', { mc: fmtCompact(mc, '$'), ex: fmtCompact(mc * 0.7, '') });
    }

    // Comprar
    const solIn = this.solFromInput();
    const btn = r.buyForm.querySelector('.go');
    // Dentro del importe: cuánto es en dólares y qué parte de tu saldo arriesgas (verde ≤ 10 %, ámbar ≤ 25 %, rojo más).
    const share = solIn > 0 && bal > 0 ? (solIn / bal) * 100 : 0;
    r.amtMeta.innerHTML = solIn > 0
      ? `${this.solUsd ? `≈ ${solIn * this.solUsd >= 100 ? fmtCompact(solIn * this.solUsd, '$') : fmtUsd(solIn * this.solUsd)} · ` : ''}<b>${fmtPct(share, share < 10 ? 1 : 0)}</b>`
      : '';
    r.amtMeta.title = solIn > 0 ? tr('{pct} de tu saldo', { pct: fmtPct(share, 1) }) : '';
    r.amtBar.className = `amt-bar ${share > 25 ? 'hi' : share > 10 ? 'mid' : 'lo'}`;
    r.amtBar.firstChild.style.transform = `scaleX(${Math.min(1, share / 100).toFixed(4)})`;
    if (solIn > 0) {
      const sim = simulateBuy({ solIn, quote: this.quote, solUsd: this.solUsd, settings: s });
      const costs = (sim.fee || 0) + (sim.priorityFee || 0);
      const parts = [];
      if (s.sizeMode === 'pct') parts.push(`<span>= <b>${fmtSol(solIn)}</b> SOL</span>`);
      if (!isLimit && sim.qty) parts.push(`<span>${tr('Recibes ≈ <b>{qty}</b> {sym}', { qty: fmtCompact(sim.qty), sym })}</span>`);
      if (!isLimit && isFinite(sim.slipPct)) parts.push(`<span class="${sim.slipPct > s.maxSlippagePct ? 'bad' : sim.slipPct > 5 ? 'warn' : ''}">Slippage <b>${fmtPct(sim.slipPct, sim.slipPct < 1 ? 2 : 1)}</b></span>`);
      parts.push(`<span>${tr('Costes')} <b>${fmtSol(costs)}</b></span>`);
      // Prioridad + tip se pagan dos veces (comprar y vender) y no dependen del tamaño: en trades pequeños pesan mucho.
      const fixedPct = (2 * txCost(s) / solIn) * 100;
      if (!isLimit && fixedPct >= 5) parts.push(`<span class="${fixedPct >= 15 ? 'bad' : 'warn'}" title="${tr('Prioridad y tip de la compra y de la venta: {sol} SOL', { sol: fmtSol(2 * txCost(s)) })}">${tr('Prioridad y tip: <b>{p}</b> de la compra, ida y vuelta', { p: fmtPct(fixedPct, 0) })}</span>`);
      if (sim.totalDebit > bal) parts.push(`<span class="bad">${tr('Saldo insuficiente')}</span>`);
      r.buyQuote.innerHTML = parts.join('');
      r.buyLabel.innerHTML = isLimit
        ? `${tr('Colocar orden')} · ${fmtNum(solIn, 4)} SOL <span class="tag">${tr('práctica')}</span>`
        : `${tr('Comprar')} ${fmtNum(solIn, 4)} SOL <span class="tag">${tr('práctica')}</span>`;
    } else {
      const pool = s.poolFees === false || !this.quote ? 0 : poolFeePct(this.quote, this.solUsd);
      const src = this.quote?.padreTaxPct != null ? tr('según Padre') : tr('estimada');
      r.buyQuote.innerHTML = `<span title="${tr('Padre {a} + pool {b} ({src}) · prioridad {p} + tip {t} SOL por transacción', { a: fmtPct(s.feePct, 2), b: fmtPct(pool, 2), src, p: fmtSol(Number(s.priorityFee) || 0), t: fmtSol(Number(s.tipSol) || 0) })}">${tr('Disponible <b>{bal}</b> SOL · comisiones {fee} + {prio} SOL por orden', { bal: fmtSol(bal), fee: fmtPct(s.feePct + pool, 2), prio: fmtSol(txCost(s)) })}</span>`;
      r.buyLabel.innerHTML = `${isLimit ? tr('Colocar orden') : tr('Comprar')} <span class="tag">${tr('práctica')}</span>`;
    }
    if (daily?.locked) {
      r.buyQuote.innerHTML = `<span class="bad">${tr('Has llegado a tu límite de pérdida diaria. Se desbloquea mañana: aprovecha para revisar tus trades.')}</span>`;
    }
    const stale = !this.tour && this.quote.at && Date.now() - this.quote.at > 15000;
    if (stale) {
      r.buyQuote.innerHTML = `<span class="bad">${tr('Precio congelado: no se puede operar hasta que vuelva a actualizarse.')}</span>`;
    }
    const cantAfford = solIn > 0 && solIn + txCost(s) > bal + 1e-12;
    const badLimit = isLimit && !(limitMc > 0 && limitMc < (this.quote.marketCapUsd || Infinity));
    btn.disabled = !(solIn > 0) || cantAfford || this.busy || !!daily?.locked || (badLimit) || (stale && !isLimit);
    btn.classList.toggle('limit', isLimit);

    // Vender
    const pos = this.position;
    if (pos) {
      const qty = this.sellPct >= 100 ? pos.qty : pos.qty * (this.sellPct / 100);
      const sim = simulateSell({ qty, quote: this.quote, solUsd: this.solUsd, settings: s });
      const basis = pos.costSol * (qty / pos.qty);
      const pnl = sim.netSol - basis;
      r.sellQuote.innerHTML = [
        `<span>${tr('Recibes ≈ <b>{sol}</b> SOL', { sol: fmtSol(sim.netSol) })}</span>`,
        `<span>${tr('Resultado')} <b class="${tone(pnl)}">${fmtSol(pnl, { sign: true })}</b></span>`,
        `<span class="${sim.slipPct > sim.maxSlip ? 'bad' : sim.slipPct > 5 ? 'warn' : ''}">Slippage <b>${fmtPct(sim.slipPct, sim.slipPct < 1 ? 2 : 1)}</b></span>`,
      ].join('');
      r.sellLabel.innerHTML = `${tr('Vender')} ${this.sellPct === 100 ? tr('todo') : this.sellPct + '%'} <span class="tag">${tr('práctica')}</span>`;
      r.sellForm.querySelector('.go').disabled = this.busy || stale;
      if (stale) r.sellQuote.innerHTML = `<span class="bad">${tr('Precio congelado: espera a que se actualice para vender.')}</span>`;
      const plan = this.initialsPlan();
      r.initialsBtn.disabled = !plan?.ok || this.busy || stale;
      r.initialsLabel.innerHTML = plan?.ok
        ? tr('Recuperar lo invertido · vende <b class="num">{pct}</b>', { pct: fmtPct(plan.pct, 0) })
        : tr('Recuperar lo invertido · aún no da');
      r.initialsBtn.title = plan?.ok ? tr('Vende justo lo necesario para recuperar lo que has metido; el resto sigue corriendo gratis') : tr('Ahora mismo vender todo no cubre lo invertido');
    }
  }

  // ---------- lista de posiciones ----------

  listHtml() {
    const positions = Object.entries(this.st?.account.positions || {}).sort((a, b) => b[1].openedAt - a[1].openedAt);
    const orders = this.orders;
    if (!positions.length && !orders.length) {
      return `<div class="empty small">${ICON.stack}<p><strong>${tr('Sin posiciones abiertas')}</strong>${tr('Lo que compres aparecerá aquí, con su resultado en vivo.')}</p></div>`;
    }
    const rows = positions.map(([k, p], i) => {
      const q = k === this.key ? this.quote : this.allQuotes[k];
      const pnl = positionPnl(p, q, this.solUsd);
      const t = tone(pnl?.pnlSol);
      const m = rangeModel(pnl?.pnlPct, p);
      const initial = esc((p.symbol || '?').slice(0, 1).toUpperCase());
      const bar = m ? `<span class="mini-range"><i class="${m.x >= m.x0 ? 'up' : 'down'}" style="clip-path:inset(0 ${(100 - Math.max(m.x0, m.x) * 100).toFixed(1)}% 0 ${(Math.min(m.x0, m.x) * 100).toFixed(1)}%)"></i><b style="left:${(m.x0 * 100).toFixed(1)}%"></b></span>` : '';
      return `<button class="prow ${k === this.key ? 'here' : ''}" style="--i:${i}" data-act="goto" data-key="${esc(k)}" data-url="${esc(p.url || '')}">
        <span class="avatar sm" style="--h:${hueFor(p.symbol)}">${p.icon ? `<img alt="" src="${esc(p.icon)}" referrerpolicy="no-referrer">` : initial}</span>
        <span class="prow-main"><b>$${esc(p.symbol)}</b><small class="num">${fmtSol(p.costSol)} → ${pnl ? fmtSol(pnl.value) : '…'} SOL</small></span>
        <span class="prow-end num ${t}">${pnl ? fmtPct(pnl.pnlPct, 1, { sign: true }) : '—'}<small>${pnl ? fmtSol(pnl.pnlSol, { sign: true }) : ''}</small></span>
        ${bar}
      </button>`;
    }).join('');
    const ord = orders.map((o) => `<div class="order">${ICON.clock}<span><b>$${esc(o.symbol)}</b> · ${tr('comprar <b class="num">{sol}</b> si MC ≤ <b class="num">{mc}</b>', { sol: fmtSol(o.solIn), mc: fmtCompact(o.mc, '$') })}</span><button data-act="cancelOrder" data-id="${esc(o.id)}">${tr('Cancelar')}</button></div>`).join('');
    return `<div class="plist">${rows}</div>${ord ? `<div class="sub-h">${tr('Órdenes límite')}</div><div class="orders">${ord}</div>` : ''}`;
  }

  renderList() {
    if (this.view !== 'positions') return;
    const box = this.refs.viewList;
    const back = this.status === 'ready' ? `<button class="back" data-act="view" data-v="positions">${ICON.back}${tr('Volver a')} $${esc(this.quote?.symbol)}</button>` : '';
    // La lista se repinta a menudo (precios): la cascada de entrada continúa donde iba en vez de empezar de nuevo.
    const el = performance.now() - (this.listEnterAt ?? -1e9);
    const enter = el < 700 && !reducedMotion();
    box.innerHTML = `<div class="list-wrap${enter ? ' enter' : ''}"${enter ? ` style="--el:${Math.round(el)}ms"` : ''}>${back}<div class="sub-h">${tr('Posiciones abiertas')}</div>${this.listHtml()}</div>`;
  }

  renderKeys() {
    const row = (k, d) => `<div><span>${k}</span><em>${d}</em></div>`;
    this.refs.viewKeys.innerHTML = `
      <div class="list-wrap">
        <button class="back" data-act="view" data-v="keys">${ICON.back}${tr('Volver')}</button>
        <div class="sub-h">${tr('Atajos (con el ratón encima del panel)')}</div>
        <div class="keys">
          ${row('<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd>', tr('Comprar con la cantidad rápida'))}
          ${row('<kbd>Q</kbd><kbd>W</kbd><kbd>E</kbd><kbd>R</kbd>', tr('Vender 25 / 50 / 75 / 100 %'))}
          ${row('<kbd>I</kbd>', tr('Recuperar lo invertido'))}
          ${row(`<kbd>B</kbd> <kbd>${tr('V')}</kbd>`, tr('Pestaña Comprar / Vender'))}
          ${row('<kbd>P</kbd>', tr('Ver tus posiciones'))}
          ${row('<kbd>Esc</kbd>', tr('Volver'))}
          ${row('<kbd>Alt</kbd><kbd>Shift</kbd><kbd>F</kbd>', tr('Mostrar u ocultar el panel'))}
        </div>
        <p class="keys-note">${tr('Los atajos solo funcionan con el puntero sobre el panel, así no interfieren con los de Padre.')}</p>
      </div>`;
  }

  renderFresh() {
    const r = this.refs;
    if (!r?.fresh) return;
    const at = this.tour ? Date.now() : this.quote?.at;
    if (this.status !== 'ready' || !at) { r.fresh.className = 'fresh'; r.freshText.textContent = 'DexScreener'; return; }
    const age = Math.max(0, Math.round((Date.now() - at) / 1000));
    r.fresh.className = `fresh ${age <= 8 ? 'is-live' : 'is-stale'}`;
    const isStale = age > 15;
    if (isStale !== this.wasStale) { this.wasStale = isStale; this.renderQuotes(); }
    const src = this.quote?.source === 'jupiter' ? 'Jupiter' : 'DexScreener';
    // En vivo basta con la fuente (el punto verde ya dice «en vivo»); si se retrasa, decimos cuánto.
    r.freshText.textContent = age <= 8 ? src : tr('Hace {n} s', { n: age });
    r.fresh.setAttribute('aria-label', age <= 8 ? tr('En vivo · {src}', { src }) : tr('Hace {n} s · {src}', { n: age, src }));
    r.fresh.title = tr('Fuente del precio: {src}', { src });
  }

  // ---------- acciones ----------

  onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const r = this.refs;
    if (act === 'tour') { this.startTour(); return; }
    if (act === 'lang') { this.switchLang(); return; }
    if (act === 'collapse') this.toggleCollapse();
    else if (act === 'side') { if (!b.disabled) this.switchSide(b.dataset.side); }
    else if (act === 'otype') { this.orderType = b.dataset.o; this.renderTrade(); this.renderQuotes(); if (this.orderType === 'limit') r.limitMc.focus(); }
    else if (act === 'unit') {
      const sizeMode = this.settings.sizeMode === 'pct' ? 'sol' : 'pct';
      r.amount.value = '';
      this.st.settings = { ...this.st.settings, sizeMode };
      send({ type: 'saveSettings', settings: { sizeMode } });
      this.renderTrade(); this.renderQuotes();
    }
    else if (act === 'quick') { r.amount.value = fmtNum(Number(b.dataset.v), 4); this.syncQuickPressed(); this.renderQuotes(); this.renderReco(); }
    else if (act === 'sellpct') { this.sellPct = Number(b.dataset.pct); this.renderTrade(); this.renderQuotes(); }
    else if (act === 'trail') {
      const useTrail = !this.settings.useTrail;
      this.st.settings = { ...this.st.settings, useTrail };
      if (!this.tour) send({ type: 'saveSettings', settings: { useTrail } });
      this.renderTrade();
    }
    else if (act === 'note') {
      const ta = r[b.dataset.for];
      ta.hidden = !ta.hidden;
      b.setAttribute('aria-expanded', String(!ta.hidden));
      if (!ta.hidden) ta.focus();
    }
    else if (act === 'padreOpt') this.openPadreOpt();
    else if (act === 'padreApply') this.runPadreOpt(false);
    else if (act === 'padreUndo') this.runPadreOpt(true);
    else if (act === 'padreCancel') { this.popt = null; this.renderPadreOpt(); }
    else if (act === 'padreSync') {
      const P = this.padrePreset;
      if (!P) return;
      const settings = { priorityFee: P.buy.prio, tipSol: P.buy.tip, maxSlippagePct: P.buy.slip };
      if (P.sell) settings.sellSlippagePct = P.sell.slip;
      if (P.buy.mev != null) settings.mevSecure = P.buy.mev;
      this.st.settings = { ...this.st.settings, ...settings };
      send({ type: 'saveSettings', settings });
      this.padreSyncSig = null;
      this.renderPadreSync(); this.renderTrade();
      this.toast('ok', tr('Ahora la práctica cobra lo mismo que tu preset {id} de Padre.', { id: P.id }));
    }
    else if (act === 'checkToggle') {
      const checkOpen = !this.st?.ui?.checkOpen;
      this.st.ui = { ...(this.st.ui || {}), checkOpen };
      send({ type: 'saveUi', ui: { checkOpen } });
      this.renderCheck();
    }
    else if (act === 'recoToggle') {
      const recoOpen = !this.st?.ui?.recoOpen;
      this.st.ui = { ...(this.st.ui || {}), recoOpen };
      send({ type: 'saveUi', ui: { recoOpen } });
      this.renderReco();
    }
    else if (act === 'recoApply') { const P = PRESETS[this.quote?.stage]; if (P && !this.presetMatches(P)) this.applyPreset(P, false); }
    else if (act === 'recoAuto') {
      const autoPreset = !this.settings.autoPreset;
      this.st.settings = { ...this.st.settings, autoPreset };
      send({ type: 'saveSettings', settings: { autoPreset } });
      this.renderReco();
      if (autoPreset) this.toast('info', tr('A partir de ahora, al abrir un token se aplicarán sus ajustes recomendados (nuevo par o graduado).'));
    }
    else if (act === 'buy') this.buy();
    else if (act === 'guardGo') { this.guardOk = this.key; this.refs.guardArea.innerHTML = ''; this.buy(); }
    else if (act === 'guardCancel') { this.refs.guardArea.innerHTML = ''; this.toast('info', tr('Bien visto: descartar una moneda dudosa también es un buen trade.')); }
    else if (act === 'sell') this.sell();
    else if (act === 'initials') this.sellInitials();
    else if (act === 'editTarget') this.startEditTarget(b.dataset.kind);
    else if (act === 'closeToast') this.hideToast();
    else if (act === 'unitPnl') {
      const pnlUnit = this.settings.pnlUnit === 'usd' ? 'sol' : 'usd';
      this.st.settings = { ...this.st.settings, pnlUnit };
      if (!this.tour) send({ type: 'saveSettings', settings: { pnlUnit } });
      this.renderPosition();
    }
    else if (act === 'view') this.setView(b.dataset.v);
    else if (act === 'goto') {
      if (b.dataset.key === this.key) { this.view = 'trade'; this.renderView(); }
      else if (b.dataset.url) location.href = b.dataset.url;
    }
    else if (act === 'cancelOrder') send({ type: 'cancelOrder', id: b.dataset.id }).then(() => this.toast('info', tr('Orden límite cancelada.')));
    else if (act === 'onboarded') send({ type: 'saveUi', ui: { onboarded: true } });
    else if (act === 'plan') { this.reviewDraft.followedPlan = b.dataset.v === 'yes'; this.renderReview(); }
    else if (act === 'tag') {
      const id = b.dataset.id; const tags = this.reviewDraft.tags;
      this.reviewDraft.tags = tags.includes(id) ? tags.filter((t) => t !== id) : [...tags, id];
      this.renderReview();
    }
    else if (act === 'reviewSave') this.saveReview();
    else if (act === 'reviewSkip') { this.review = null; this.renderReview(); }
  }

  startTour() {
    if (this.tour || !this.st) return;
    this.hideToast();
    new Tour(this).start();
  }

  saveUiAfterTour(finished, resume = null) {
    if (this.st) this.st.ui = { ...(this.st.ui || {}), tourResume: resume };
    send({ type: 'saveUi', ui: { onboarded: true, toured: !!finished || !!this.st?.ui?.toured, tourResume: resume } });
    if (finished) this.toast('ok', tr('Puedes repetirlo cuando quieras con el botón ? de abajo.'), { title: tr('Recorrido terminado') });
  }

  setBusy(on, which) {
    this.busy = on;
    const btn = this.refs[which === 'buy' ? 'buyForm' : 'sellForm'].querySelector('.go');
    btn.classList.toggle('busy', on);
    btn.disabled = on;
    btn.setAttribute('aria-busy', String(on));
    if (!on) this.renderQuotes();
  }

  async buy() {
    if (this.busy || this.status !== 'ready') return;
    const r = this.refs;
    const solIn = this.solFromInput();
    if (!(solIn > 0)) { r.amount.focus(); return; }
    const tp = r.useTp.checked ? parseNum(r.tpPct.value) : 0;
    const sl = r.useSl.checked ? parseNum(r.slPct.value) : 0;
    if (this.strictGuard(solIn)) return;
    const base = { key: this.key, solIn: Math.round(solIn * 1e6) / 1e6, tpPct: tp > 0 ? tp : 0, slPct: sl > 0 ? Math.min(sl, 99) : 0, trailing: !!(sl > 0 && this.settings.useTrail), note: r.buyNote.value.trim(), url: location.href, screen: this.screenSnapshot() };

    if (this.orderType === 'limit') {
      const mc = parseMc(r.limitMc.value);
      if (!(mc > 0)) { r.limitMc.focus(); return; }
      this.setBusy(true, 'buy');
      const res = await send({ type: 'placeOrder', ...base, mc });
      this.setBusy(false, 'buy');
      if (!res.ok) return this.fail('buy', res.error);
      r.limitMc.value = ''; r.buyNote.value = ''; r.buyNote.hidden = true;
      this.orderType = 'market';
      this.renderTrade();
      return this.toast('ok', tr('Funciona aunque cierres Padre, mientras el navegador esté abierto.'), {
        title: tr('Orden límite colocada'),
        stats: [{ k: tr('Compra'), v: `${fmtSol(base.solIn)} SOL` }, { k: tr('Si el MC baja a'), v: fmtCompact(mc, '$'), t: 'amber' }],
      });
    }

    this.setBusy(true, 'buy');
    const res = await send({ type: 'buy', ...base });
    this.setBusy(false, 'buy');
    if (!res.ok) return this.fail('buy', res.error);
    const d = res.data;
    if (!d.ok) return this.fail('buy', d.error, d.chargedFee);
    r.buyNote.value = ''; r.buyNote.hidden = true;
    this.fire('buy');
    this.toast('ok', '', {
      title: tr('Compra hecha · ${sym}', { sym: this.quote.symbol }),
      stats: [
        { k: tr('Recibes'), v: fmtCompact(d.fill.qty) },
        { k: tr('Entrada'), v: `MC ${fmtCompact(d.fill.mc, '$')}` },
        { k: tr('Pagas'), v: `${fmtSol(d.fill.sol)} SOL` },
      ],
    });
    this.renderQuotes();
  }

  // Modo estricto: antes de gastar saldo de práctica en una moneda con señales de rug, se avisa y se pide confirmar.
  // Aviso del copiloto: el bot compraría (o vendería) esta moneda. Lo ejecutas tú en Padre; esto solo informa.
  renderCopilot() {
    const area = this.refs?.copilotArea;
    if (!area) return;
    const addr = this.quote?.address, now = Date.now();
    const list = (this.copSignals || []).filter((x) => x.addr === addr);
    const buy = list.filter((x) => x.kind === 'buy' && x.expires > now).at(-1);
    const sell = list.filter((x) => x.kind === 'sell' && now - x.at < 10 * 60e3).at(-1);
    const sig = sell && (!buy || sell.at > buy.at) ? sell : buy;
    const html = !sig ? '' : sig.kind === 'buy'
      ? `<div class="cop-card buy" role="status"><b>${tr('Copiloto: el bot compraría aquí')}</b>
          <p>${tr('{sol} SOL · slippage {sl} · stop −{st} % · objetivo +{tp} %', { sol: fmtSol(sig.sizeSol), sl: sig.slipPct ? sig.slipPct + ' %' : '—', st: sig.stopPct, tp: sig.tpPct })}</p>
          <p class="cop-f">${tr('Caduca en {m} min. Si entras, hazlo tú en Padre con tu wallet aparte.', { m: Math.max(1, Math.ceil((sig.expires - now) / 60e3)) })}</p></div>`
      : `<div class="cop-card sell" role="status"><b>${tr('Copiloto: el bot vendería aquí')}</b>
          <p>${tr('Motivo: {r}. Si la compraste, véndela tú en Padre.', { r: tr({ stop: 'stop duro', tp: 'objetivo cumplido', trail: 'se dio la vuelta desde el máximo', time: 'no se movió', halt: 'freno de la sesión', manual: 'cerrada a mano' }[sig.exit] || sig.exit) })}</p></div>`;
    if (area.innerHTML !== html) area.innerHTML = html;
  }

  strictGuard(solIn) {
    const area = this.refs.guardArea;
    if (this.settings.strictShield === false || this.guardOk === this.key) { if (area) area.innerHTML = ''; return false; }
    const f = this.screenFacts();
    if (!f) return false;
    const res = screenToken(f, { rigor: this.settings.screenRigor });
    if (res.verdict !== 'avoid' && !(res.score != null && res.score < 50)) return false;
    const why = res.checks.filter((c) => c.level === 'bad').map((c) => checkShort(c) || checkName(c.id)).filter(Boolean).slice(0, 4);
    if (area) {
      area.innerHTML = `<div class="guard" role="alertdialog" aria-labelledby="fx-guard-h">
        <b id="fx-guard-h">${tr('Esta moneda tiene señales de rug')}</b>
        <p>${tr('Motivos: {why}.', { why: esc(why.join(' · ') || tr('nota baja del escudo')) })}${res.score != null ? ' ' + tr('Nota {s}/100.', { s: res.score }) : ''}</p>
        <p class="guard-q">${tr('¿Seguro que quieres gastar {sol} SOL de práctica aquí? Con dinero real, esta es la moneda que te vacía la wallet.', { sol: fmtSol(solIn) })}</p>
        <div class="guard-a"><button class="link-btn" data-act="guardCancel">${tr('No, la descarto')}</button><button class="guard-go" data-act="guardGo">${tr('Comprar igualmente')}</button></div>
      </div>`;
      area.querySelector('[data-act="guardCancel"]')?.focus();
    }
    return true;
  }

  // Chispa al ejecutar una orden: onda en el botón y la llama de la marca se aviva.
  fire(kind) {
    const btn = this.refs[kind === 'buy' ? 'buyForm' : 'sellForm']?.querySelector('.go');
    const mark = this.el?.querySelector('.head .mark');
    [btn, mark].forEach((n) => { if (!n) return; n.classList.remove('fired'); void n.offsetWidth; n.classList.add('fired'); });
    clearTimeout(this.fireTimer);
    this.fireTimer = setTimeout(() => { btn?.classList.remove('fired'); mark?.classList.remove('fired'); }, 900);
  }

  afterSell(d) {
    this.fire('sell');
    this.refs.sellNote.value = ''; this.refs.sellNote.hidden = true;
    if (d.round) {
      this.side = 'buy';
      const rr = d.round;
      this.toast(rr.pnlSol >= 0 ? 'ok' : 'info', '', { title: tr('Posición cerrada · ${sym}', { sym: rr.symbol }), stats: this.resultStats(rr) });
      this.openReview(rr);
    } else {
      const ini = d.fill.reason === 'initials';
      this.toast('ok', ini ? tr('El resto sigue corriendo gratis.') : '', {
        title: ini ? tr('Inversión recuperada · ${sym}', { sym: this.quote.symbol }) : tr('Venta hecha · ${sym}', { sym: this.quote.symbol }),
        stats: [
          { k: tr('Vendes'), v: fmtCompact(d.fill.qty) },
          { k: tr('Recibes'), v: `${fmtSol(d.fill.sol)} SOL` },
          { k: tr('Resultado'), v: fmtSol(d.fill.pnlSol, { sign: true }), t: tone(d.fill.pnlSol) },
        ],
      });
    }
    this.renderAll();
  }

  async sell() {
    if (this.busy || this.status !== 'ready' || !this.position) return;
    this.setBusy(true, 'sell');
    const res = await send({ type: 'sell', key: this.key, pct: this.sellPct, note: this.refs.sellNote.value.trim() });
    this.setBusy(false, 'sell');
    if (!res.ok) return this.fail('sell', res.error);
    const d = res.data;
    if (!d.ok) return this.fail('sell', d.error, d.chargedFee);
    this.afterSell(d);
  }

  async sellInitials() {
    if (this.busy || this.status !== 'ready' || !this.position) return;
    this.setBusy(true, 'sell');
    const res = await send({ type: 'sellInitials', key: this.key, note: this.refs.sellNote.value.trim() });
    this.setBusy(false, 'sell');
    if (!res.ok) return this.fail('sell', res.error);
    const d = res.data;
    if (!d.ok) return this.fail('sell', d.error, d.chargedFee);
    this.afterSell(d);
  }

  // Error: el botón da un pequeño «no» con la cabeza y sale el aviso.
  fail(which, msg, chargedFee) {
    const btn = this.refs[which === 'buy' ? 'buyForm' : 'sellForm']?.querySelector('.go');
    this.animIn(btn, 'nope', 420);
    const rich = { title: tr(which === 'buy' ? 'No se pudo comprar' : 'No se pudo vender') };
    if (chargedFee > 0) {
      rich.stats = [{ k: tr('Prioridad cobrada'), v: `−${fmtSol(chargedFee)} SOL`, t: 'down' }];
      rich.note = tr('Como en real: sin MEV protegido la transacción falla en la cadena y la prioridad se paga.');
    } else if (chargedFee === 0) {
      rich.stats = [{ k: tr('Coste'), v: '0 SOL', t: 'up' }];
      rich.note = tr('Con MEV protegido una orden que falla no llega a la cadena: no pagas nada.');
    }
    return this.toast('err', msg, rich);
  }

  // Resultado de un trade cerrado, en dos cifras.
  resultStats(r) {
    if (!r) return [];
    const t = tone(r.pnlSol);
    return [{ k: tr('Resultado'), v: `${fmtSol(r.pnlSol, { sign: true })} SOL`, t }, { k: tr('Rentabilidad'), v: fmtPct(r.pnlPct, 1, { sign: true }), t }];
  }

  // La barrita de abajo marca el tiempo que le queda al aviso; con el ratón encima se para.
  // Aviso: título corto + las cifras clave en fichas + (si hace falta) una línea de texto.
  toast(kind, text, rich = {}) {
    const t = this.refs.toast;
    const ms = kind === 'err' ? 9000 : rich.stats ? 7000 : 6000;
    t.className = `toast show ${kind}${rich.title ? ' rich' : ''}`;
    t.style.setProperty('--life', `${ms}ms`);
    const stats = rich.stats?.length
      ? `<div class="t-stats">${rich.stats.map((x) => `<span class="t-stat ${x.t || ''}"><small>${esc(x.k)}</small><b class="num">${esc(x.v)}</b></span>`).join('')}</div>` : '';
    const body = [text, rich.note].filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
    t.innerHTML = `<span class="t-ico">${kind === 'ok' ? ICON.ok : kind === 'info' ? ICON.mark : ICON.err}</span>
      <div class="t-main">${rich.title ? `<strong>${esc(rich.title)}</strong>` : ''}${kind === 'err' ? `${text ? `<p>${esc(text)}</p>` : ''}${stats}${rich.note ? `<p class="t-note">${esc(rich.note)}</p>` : ''}` : stats + body}</div>
      <button class="x" data-act="closeToast" aria-label="${tr('Cerrar aviso')}">${ICON.x}</button><i class="toast-life" aria-hidden="true"></i>`;
    const life = t.querySelector('.toast-life');
    life.addEventListener('animationend', () => this.hideToast());
    clearTimeout(this.toastTimer);
    // Por si la animación no llega a correr: se cierra igual, salvo con el ratón encima.
    const arm = (wait) => { this.toastTimer = setTimeout(() => (t.matches(':hover') ? arm(1500) : this.hideToast()), wait); };
    arm(ms + 3000);
  }

  hideToast() {
    const t = this.refs.toast;
    clearTimeout(this.toastTimer);
    if (!t.classList.contains('show') || t.classList.contains('leaving')) return;
    if (reducedMotion() || document.hidden) { t.className = 'toast'; return; }
    t.classList.add('leaving');
    setTimeout(() => { if (t.classList.contains('leaving')) t.className = 'toast'; }, 180);
  }
}
