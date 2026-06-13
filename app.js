/* =========================================================
   Free Game Loot Tracker — Vanilla JS
   • Live giveaways from the GamerPower API (type=game only,
     so permanent Free-to-Play titles like Fortnite are excluded).
   • Smart de-duplication: a game is shown only the first time it
     is fetched, then remembered in localStorage and hidden.
   • "Seen" memory self-expires after ~6 months, so a title that
     becomes free again next year notifies the user once more.
   ========================================================= */
'use strict';

/* ---------- Config ---------- */
const API = 'https://www.gamerpower.com/api/giveaways?type=game&sort-by=date';
// Try the API directly first; fall back to CORS proxies for resilience.
const PROXIES = [
  (u) => u,
  (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
  (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
];
const SEEN_KEY = 'fglt_seen_v1';     // { "<id>": firstSeenEpochMs }
const CACHE_KEY = 'fglt_cache_v1';   // { ts, data }  (offline fallback)
const PROXY_KEY = 'fglt_proxy_v1';   // index of last working strategy
const SIX_MONTHS = 1000 * 60 * 60 * 24 * 183;
const REFRESH_THROTTLE = 45 * 1000;

/* ---------- State ---------- */
const STATE = { all: [], new: [], tab: 'new', loading: true, error: null, modalOpen: false };
let lastLoad = 0;
let deferredPrompt = null;
let toastTimer = null;

/* ---------- DOM ---------- */
const $ = (s) => document.querySelector(s);
const feed = $('#feed');
const newCount = $('#newCount');
const updatedAt = $('#updatedAt');
const banner = $('#banner');
const modal = $('#modal');
const modalBody = $('#modalBody');
const refreshBtn = $('#refreshBtn');
const tabNew = $('#tabNew');
const tabAll = $('#tabAll');
const installBtn = $('#installBtn');
const clearBtn = $('#clearBtn');
const toastEl = $('#toast');
const cardTpl = $('#cardTpl');

/* ---------- Helpers ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');

const heDate = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
const heTime = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' });

function parseDate(str) {
  if (!str || /^n\/?a$/i.test(String(str).trim())) return null;
  const d = new Date(String(str).replace(' ', 'T'));
  return isNaN(d) ? null : d;
}
function formatDate(d) { return d ? heDate.format(d) : null; }

function formatPrice(w) {
  const s = String(w == null ? '' : w).trim();
  if (!s || /^n\/?a$/i.test(s) || !/[0-9]/.test(s)) return null;
  return s;
}

/** Hebrew "time remaining" string + urgency flag. */
function timeLeft(end) {
  if (!end) return null;
  const ms = end - Date.now();
  if (ms <= 0) return { text: 'הסתיים', urgent: true };
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor(ms / 3600000);
  if (days >= 3) return { text: `נותרו ${days} ימים`, urgent: days <= 3 };
  if (days === 2) return { text: 'נותרו יומיים', urgent: true };
  if (days === 1) return { text: 'נותר יום אחד', urgent: true };
  if (hours >= 2) return { text: `נותרו ${hours} שעות`, urgent: true };
  if (hours === 1) return { text: 'נותרה שעה', urgent: true };
  return { text: 'נותרו דקות', urgent: true };
}

/* ---------- Platform icons ---------- */
const lettermark = (t) =>
  `<svg viewBox="0 0 24 24"><text x="12" y="12.5" text-anchor="middle" dominant-baseline="central" font-size="${t.length > 1 ? 8.5 : 12}" font-weight="800" fill="#fff" font-family="system-ui,sans-serif">${t}</text></svg>`;

const G = {
  win: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M3 5.6 11 4.4V11H3V5.6ZM12 4.25 21 3v8h-9V4.25ZM3 12h8v6.6L3 17.4V12Zm9 0h9v9l-9-1.1V12Z"/></svg>',
  steam: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#fff" stroke-width="1.5"/><circle cx="15" cy="9.2" r="2.5" fill="#fff"/><circle cx="8.7" cy="14.6" r="1.9" fill="#fff"/><path d="M13.6 10.6 9.6 13.4" stroke="#fff" stroke-width="1.4"/></svg>',
  xbox: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M7 6.5c3.2 2.3 5.3 6 8 11.5M17 6.5c-3.2 2.3-5.3 6-8 11.5"/></svg>',
  apple: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M15.8 12.4c0-2 1.6-2.9 1.7-3-.9-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6.1 1 8.1.7 1 1.4 2 2.4 2 .9 0 1.3-.6 2.4-.6 1.1 0 1.4.6 2.4.6s1.7-1 2.3-2c.4-.6.6-1 .9-1.6-2.3-.9-2.4-3.4-1.7-4.3Z"/><path d="M13.6 6.4c.6-.7 1-1.7.9-2.6-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.5 1 .1 1.9-.5 2.5-1.2Z"/></svg>',
  android: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M7 10.5h10V16a1 1 0 0 1-1 1h-1v2.6a1.1 1.1 0 1 1-2.2 0V17h-1.6v2.6a1.1 1.1 0 1 1-2.2 0V17H8a1 1 0 0 1-1-1v-5.5Zm-2.4 0a1.1 1.1 0 0 1 1.1 1.1v3.6a1.1 1.1 0 1 1-2.2 0v-3.6a1.1 1.1 0 0 1 1.1-1.1Zm14.8 0a1.1 1.1 0 0 1 1.1 1.1v3.6a1.1 1.1 0 1 1-2.2 0v-3.6a1.1 1.1 0 0 1 1.1-1.1ZM8.4 9.4a3.6 3.6 0 0 1 7.2 0H8.4Z"/></svg>',
  drm: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.7"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8.2A4 4 0 0 1 15.4 6" stroke-linecap="round"/></svg>',
  pad: '<svg viewBox="0 0 24 24" fill="#fff"><path d="M8 8h8c3 0 5 2.4 5 6 0 2.6-1.7 4.5-3.8 4.5-1.3 0-2.1-.5-2.9-1.3l-.8-.7H9.5l-.8.7c-.8.8-1.6 1.3-2.9 1.3C3.7 18.5 2 16.6 2 14c0-3.6 2-6 5-6Z"/></svg>',
};

function platformInfo(name) {
  const n = name.toLowerCase();
  if (/steam/.test(n)) return { label: 'Steam', color: '#1b2838', glyph: G.steam };
  if (/epic/.test(n)) return { label: 'Epic Games', color: '#2a2a2a', glyph: lettermark('E') };
  if (/\bgog\b/.test(n)) return { label: 'GOG', color: '#7b3fb0', glyph: lettermark('GOG') };
  if (/ubisoft|uplay/.test(n)) return { label: 'Ubisoft', color: '#0a84ff', glyph: lettermark('U') };
  if (/origin|\bea\b|electronic arts/.test(n)) return { label: 'EA', color: '#e8463b', glyph: lettermark('EA') };
  if (/battle\.?net|blizzard/.test(n)) return { label: 'Battle.net', color: '#1b9cfc', glyph: lettermark('B') };
  if (/itch/.test(n)) return { label: 'itch.io', color: '#fa5c5c', glyph: lettermark('itch') };
  if (/geforce|nvidia/.test(n)) return { label: 'GeForce', color: '#76b900', glyph: lettermark('GF') };
  if (/prime|amazon/.test(n)) return { label: 'Prime', color: '#00a8e1', glyph: lettermark('P') };
  if (/playstation|ps[45]|\bps\b/.test(n)) return { label: 'PlayStation', color: '#0a3aa5', glyph: lettermark('PS') };
  if (/xbox/.test(n)) return { label: 'Xbox', color: '#107c10', glyph: G.xbox };
  if (/switch|nintendo/.test(n)) return { label: 'Nintendo', color: '#e60012', glyph: lettermark('NS') };
  if (/android/.test(n)) return { label: 'Android', color: '#0d7a3e', glyph: G.android };
  if (/ios|iphone|ipad|apple|app store/.test(n)) return { label: 'iOS', color: '#333', glyph: G.apple };
  if (/drm/.test(n)) return { label: 'DRM-Free', color: '#2e7d5b', glyph: G.drm };
  if (/\bpc\b|windows/.test(n)) return { label: 'PC', color: '#0a3d91', glyph: G.win };
  return { label: name, color: '#1b1b22', glyph: G.pad };
}

function parsePlatforms(str) {
  const out = new Map();
  String(str || '').split(',').map((s) => s.trim()).filter(Boolean).forEach((raw) => {
    const info = platformInfo(raw);
    if (!out.has(info.label)) out.set(info.label, info);
  });
  return [...out.values()];
}

const pbadge = (p) =>
  `<span class="pbadge" style="background:${p.color}" title="${esc(p.label)}" aria-label="${esc(p.label)}">${p.glyph}</span>`;

/* ---------- "Seen" memory (de-dup + 6-month expiry) ---------- */
function loadSeen() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || {}; } catch { return {}; }
}
function pruneSeen(seen) {
  const now = Date.now();
  for (const id in seen) if (now - seen[id] > SIX_MONTHS) delete seen[id];
  return seen;
}
function saveSeen(seen) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch { /* quota */ }
}

function processData(list) {
  const games = (Array.isArray(list) ? list : []).filter((g) => g && g.id != null);
  const seen = pruneSeen(loadSeen());

  STATE.all = games;
  // "new" = not in (pruned) seen memory  →  shown only on first sighting
  STATE.new = games.filter((g) => !(String(g.id) in seen));

  // remember everything currently live; keep the original first-seen stamp
  const now = Date.now();
  for (const g of games) {
    const k = String(g.id);
    if (!(k in seen)) seen[k] = now;
  }
  saveSeen(seen);
}

/* ---------- Data cache (offline fallback) ---------- */
function cacheData(data) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch {}
}
function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)); } catch { return null; }
}

/* ---------- Fetch with proxy fallback ---------- */
function proxyOrder() {
  let pref = 0;
  try { pref = parseInt(localStorage.getItem(PROXY_KEY), 10) || 0; } catch {}
  const order = [...PROXIES.keys()];
  if (pref > 0 && pref < order.length) { order.splice(pref, 1); order.unshift(pref); }
  return order;
}

async function fetchGiveaways() {
  let lastErr;
  for (const idx of proxyOrder()) {
    try {
      const res = await fetch(PROXIES[idx](API), { cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error('Unexpected payload');
      try { localStorage.setItem(PROXY_KEY, String(idx)); } catch {}
      return data;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('fetch failed');
}

/* ---------- Load (auto-update) ---------- */
async function load() {
  STATE.loading = true;
  feed.setAttribute('aria-busy', 'true');
  refreshBtn.querySelector('.ic').classList.add('spinning');
  render();
  try {
    const data = await fetchGiveaways();
    cacheData(data);
    processData(data);
    STATE.error = null;
    hideBanner();
    stampUpdated(Date.now());
  } catch (e) {
    STATE.error = e;
    const cached = readCache();
    if (cached && Array.isArray(cached.data)) {
      processData(cached.data);
      stampUpdated(cached.ts);
      showBanner('אופליין — מציג את הנתונים השמורים האחרונים.', true);
    }
  } finally {
    STATE.loading = false;
    feed.setAttribute('aria-busy', 'false');
    refreshBtn.querySelector('.ic').classList.remove('spinning');
    lastLoad = Date.now();
    render();
  }
}

function stampUpdated(ts) {
  updatedAt.textContent = 'עודכן ' + heTime.format(new Date(ts));
}
function showBanner(msg, warn) {
  banner.textContent = msg;
  banner.classList.toggle('warn', !!warn);
  banner.hidden = false;
}
function hideBanner() { banner.hidden = true; }

/* ---------- Render ---------- */
function render() {
  const newSet = new Set(STATE.new.map((g) => String(g.id)));
  newCount.textContent = STATE.new.length;

  if (STATE.loading && !STATE.all.length) return renderSkeleton();
  if (STATE.error && !STATE.all.length) return renderError();

  const list = STATE.tab === 'new' ? STATE.new : STATE.all;
  if (!list.length) return renderEmpty();

  feed.innerHTML = '';
  const frag = document.createDocumentFragment();
  list.forEach((g, i) => frag.appendChild(buildCard(g, newSet.has(String(g.id)), i)));
  feed.appendChild(frag);
}

function renderSkeleton() {
  feed.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const s = document.createElement('div');
    s.className = 'skel';
    s.innerHTML = '<div class="sk-media"></div><div class="sk-line"></div><div class="sk-line short"></div>';
    feed.appendChild(s);
  }
}

function renderEmpty() {
  const newTab = STATE.tab === 'new';
  feed.innerHTML = `
    <div class="state">
      <div class="state-ic"><svg class="ic" aria-hidden="true"><use href="#${newTab ? 'i-spark' : 'i-empty'}"/></svg></div>
      <h2>${newTab ? 'אין משחקים חדשים כרגע' : 'אין מבצעים פעילים'}</h2>
      <p>${newTab
        ? 'כבר ראית את כל המשחקים שמחולקים בחינם כרגע. נעדכן אותך ברגע שיתווסף משהו חדש — פשוט פתח/י שוב את האפליקציה.'
        : 'לא נמצאו מבצעי משחקים חינמיים פעילים. נסה/י לרענן עוד מעט.'}</p>
      ${newTab && STATE.all.length
        ? '<button class="cta" id="showAllBtn" type="button">הצג את כל המבצעים הפעילים</button>'
        : '<button class="cta" id="retryBtn" type="button">רענון</button>'}
    </div>`;
  const sa = $('#showAllBtn'); if (sa) sa.onclick = () => setTab('all');
  const rt = $('#retryBtn'); if (rt) rt.onclick = () => load();
}

function renderError() {
  feed.innerHTML = `
    <div class="state">
      <div class="state-ic"><svg class="ic" aria-hidden="true"><use href="#i-close"/></svg></div>
      <h2>לא הצלחנו לטעון את המבצעים</h2>
      <p>בדוק/י את החיבור לאינטרנט ונסה/י שוב.</p>
      <button class="cta" id="retryBtn" type="button">נסה/י שוב</button>
    </div>`;
  const rt = $('#retryBtn'); if (rt) rt.onclick = () => load();
}

function buildCard(g, isNew, i) {
  const node = cardTpl.content.firstElementChild.cloneNode(true);
  node.style.setProperty('--d', Math.min(i, 12) * 45 + 'ms');

  const media = node.querySelector('.card-media');
  const img = node.querySelector('.card-img');
  const src = g.thumbnail || g.image;
  if (src) {
    img.src = src;
    img.alt = g.title || '';
    img.onerror = () => media.classList.add('broken');
  } else {
    media.classList.add('broken');
  }

  node.querySelector('.card-title').textContent = g.title || 'ללא שם';

  const price = node.querySelector('.card-price');
  const worth = formatPrice(g.worth);
  price.innerHTML = worth
    ? `<span class="price-old" dir="ltr">${esc(worth)}</span><span class="price-free">חינם</span>`
    : '<span class="price-free">חינם</span>';

  const platforms = node.querySelector('.card-platforms');
  parsePlatforms(g.platforms).slice(0, 3).forEach((p) => {
    platforms.insertAdjacentHTML('beforeend', pbadge(p));
  });

  const time = node.querySelector('.card-time');
  const tl = timeLeft(parseDate(g.end_date));
  if (tl) {
    time.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-clock"/></svg>${esc(tl.text)}`;
    if (tl.urgent) time.classList.add('urgent');
  } else {
    time.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-clock"/></svg>ללא תאריך סיום';
  }

  const dot = node.querySelector('.card-newdot');
  if (isNew) dot.hidden = false;

  const open = () => openModal(g);
  node.addEventListener('click', open);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
  return node;
}

/* ---------- Modal ---------- */
function fact(iconId, label, valueHtml, urgent) {
  return `<div class="fact">
    <div class="k"><svg class="ic" aria-hidden="true"><use href="#${iconId}"/></svg>${label}</div>
    <div class="v${urgent ? ' urgent' : ''}">${valueHtml}</div>
  </div>`;
}

function buildModal(g) {
  const worth = formatPrice(g.worth);
  const platforms = parsePlatforms(g.platforms);
  const start = parseDate(g.published_date);
  const end = parseDate(g.end_date);
  const tl = timeLeft(end);
  const hero = g.image || g.thumbnail;
  const url = safeUrl(g.open_giveaway_url || g.open_giveaway || g.gamerpower_url);
  const users = Number(g.users) || 0;

  const sections = [];
  if (g.description) sections.push(`<div class="m-section"><h4>על המשחק</h4><p>${esc(g.description)}</p></div>`);
  if (g.instructions) sections.push(`<div class="m-section"><h4>איך אוספים?</h4><p>${esc(g.instructions)}</p></div>`);

  modalBody.innerHTML = `
    <div class="m-hero">
      <span class="m-grab"></span>
      ${hero ? `<img src="${esc(hero)}" alt="" onerror="this.style.display='none'">` : ''}
    </div>
    <div class="m-body">
      <h2 class="m-title" id="modalTitle">${esc(g.title || 'ללא שם')}</h2>

      <div class="price-row">
        <span class="lbl">מחיר מקורי</span>
        ${worth ? `<span class="old" dir="ltr">${esc(worth)}</span><span class="arrow">←</span>` : ''}
        <span class="now">חינם!</span>
      </div>

      <div class="facts">
        ${fact('i-logo', 'פלטפורמה',
          platforms.length
            ? `<span class="platforms">${platforms.map(pbadge).join('')}</span>`
            : '—')}
        ${fact('i-clock', 'בתוקף עד', tl ? esc(tl.text) : 'ללא הגבלת זמן', tl && tl.urgent)}
        ${fact('i-calendar', 'זמין מ־', formatDate(start) || '—')}
        ${fact('i-users', 'כבר אספו', users ? users.toLocaleString('he-IL') : '—')}
      </div>

      ${sections.join('')}

      <a class="claim-btn" href="${url}" target="_blank" rel="noopener">
        <svg class="ic" aria-hidden="true"><use href="#i-external"/></svg>
        לאיסוף המשחק בחינם
      </a>
    </div>`;
}

function openModal(g) {
  buildModal(g);
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  STATE.modalOpen = true;
  history.pushState({ fgltModal: true }, '');
  const close = modal.querySelector('.modal-close');
  if (close) close.focus();
}

function closeModal() {
  if (!STATE.modalOpen) return;
  STATE.modalOpen = false;
  modal.hidden = true;
  document.body.style.overflow = '';
}

// Route close through history so the device Back button also closes the sheet.
function uiClose() {
  if (history.state && history.state.fgltModal) history.back();
  else closeModal();
}

/* ---------- Tabs ---------- */
function setTab(tab) {
  STATE.tab = tab;
  const isNew = tab === 'new';
  tabNew.classList.toggle('active', isNew);
  tabAll.classList.toggle('active', !isNew);
  tabNew.setAttribute('aria-selected', String(isNew));
  tabAll.setAttribute('aria-selected', String(!isNew));
  render();
}

/* ---------- Toast ---------- */
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2600);
}

/* ---------- Events ---------- */
refreshBtn.addEventListener('click', () => load());
tabNew.addEventListener('click', () => setTab('new'));
tabAll.addEventListener('click', () => setTab('all'));

clearBtn.addEventListener('click', () => {
  try { localStorage.removeItem(SEEN_KEY); } catch {}
  toast('היסטוריית ה"נראו" אופסה — כל המבצעים יוצגו כחדשים');
  load();
});

modal.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) uiClose(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && STATE.modalOpen) uiClose(); });
window.addEventListener('popstate', () => { if (STATE.modalOpen) closeModal(); });

// keep focus inside the open modal
modal.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !STATE.modalOpen) return;
  const f = modal.querySelectorAll('a[href], button:not([disabled])');
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

// Auto-update the moment the app regains focus / connectivity.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastLoad > REFRESH_THROTTLE) load();
});
window.addEventListener('online', () => load());

// Install prompt (Android / desktop Chromium).
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.hidden = true;
});
window.addEventListener('appinstalled', () => { installBtn.hidden = true; toast('האפליקציה הותקנה 🎮'); });

/* ---------- Service Worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

/* ---------- Go ---------- */
load();
