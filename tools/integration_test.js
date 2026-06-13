/* Integration test: loads the real index.html + app.js in jsdom,
   stubs fetch with GamerPower-shaped data, and verifies rendering,
   de-duplication, 6-month expiry, and the details modal. */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace('<script src="./app.js" defer></script>', ''); // inject manually instead
const APP = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

const DAY = 86400000;
const SAMPLE = [
  { id: 100, title: 'Hogwarts Legacy', worth: '$59.99', thumbnail: 'https://x/t1.jpg',
    image: 'https://x/i1.jpg', platforms: 'PC, Steam', end_date: new Date(Date.now() + 5 * DAY).toISOString().replace('T', ' ').slice(0, 19),
    published_date: '2026-06-10 12:00:00', users: 1234, description: 'A wizarding RPG.',
    instructions: 'Click and claim.', open_giveaway_url: 'https://www.gamerpower.com/open/hogwarts' },
  { id: 101, title: 'Control', worth: '$29.99', thumbnail: 'https://x/t2.jpg', image: 'https://x/i2.jpg',
    platforms: 'Epic Games Store', end_date: 'N/A', published_date: '2026-06-11 12:00:00', users: 56000,
    open_giveaway_url: 'https://www.gamerpower.com/open/control' },
  { id: 102, title: 'GOG Freebie', worth: 'N/A', thumbnail: 'https://x/t3.jpg', image: 'https://x/i3.jpg',
    platforms: 'GOG, DRM-Free', end_date: new Date(Date.now() + 36e5).toISOString().replace('T', ' ').slice(0, 19),
    published_date: '2026-06-12 12:00:00', users: 0, open_giveaway_url: 'https://www.gamerpower.com/open/gog' },
];

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) { passed++; } else { failed++; console.error('  ✗ ' + m); } };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(label, seedSeen) {
  const dom = new JSDOM(HTML, { runScripts: 'dangerously', url: 'https://example.com/', pretendToBeVisual: true });
  const { window } = dom;
  if (seedSeen) window.localStorage.setItem('fglt_seen_v1', JSON.stringify(seedSeen));
  window.fetch = async () => ({ ok: true, status: 200, json: async () => SAMPLE });
  window.eval(APP);
  await wait(60); // let async load() settle
  return { dom, window, doc: window.document, label };
}

const cards = (doc) => doc.querySelectorAll('#feed .card');

(async () => {
  // ---- Run 1: fresh user → everything is new ----
  {
    const { window, doc } = await run('fresh');
    console.log('Run 1 — fresh user (empty storage)');
    ok(cards(doc).length === SAMPLE.length, `expected ${SAMPLE.length} cards, got ${cards(doc).length}`);
    ok(doc.querySelector('#newCount').textContent === String(SAMPLE.length), 'newCount should equal sample size');
    ok(doc.querySelectorAll('#feed .card .pbadge').length > 0, 'platform badges should render');
    const stored = JSON.parse(window.localStorage.getItem('fglt_seen_v1') || '{}');
    ok(Object.keys(stored).length === SAMPLE.length, 'all games should be marked seen after first load');

    // open modal on first card and verify details
    cards(doc)[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    const body = doc.querySelector('#modalBody').innerHTML;
    ok(!doc.querySelector('#modal').hidden, 'modal should open on card click');
    ok(/Hogwarts Legacy/.test(body), 'modal shows title');
    ok(/\$59\.99/.test(body) && /חינם!/.test(body), 'modal shows crossed price → free');
    ok(/href="https:\/\/www\.gamerpower\.com\/open\/hogwarts"/.test(body), 'modal has claim link');
  }

  // ---- Run 2: returning user (all already seen) → nothing new ----
  {
    const now = Date.now();
    const seed = { 100: now - DAY, 101: now - DAY, 102: now - DAY };
    const { window, doc } = await run('returning', seed);
    console.log('Run 2 — returning user (all seen)');
    ok(cards(doc).length === 0, `"new" tab should be empty, got ${cards(doc).length}`);
    ok(doc.querySelector('#newCount').textContent === '0', 'newCount should be 0');
    ok(!!doc.querySelector('#feed .state'), 'empty state should render');
    const showAll = doc.querySelector('#showAllBtn');
    ok(!!showAll, 'empty state offers "show all" button');
    showAll.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    ok(cards(doc).length === SAMPLE.length, '"all" tab still shows every active giveaway');
  }

  // ---- Run 3: 6-month expiry → an old "seen" game reappears as new ----
  {
    const now = Date.now();
    const seed = { 100: now - 200 * DAY, 101: now - 10 * DAY, 102: now - 10 * DAY }; // 100 is >183d old
    const { doc } = await run('expiry', seed);
    console.log('Run 3 — 6-month expiry');
    ok(cards(doc).length === 1, `exactly 1 game should reappear, got ${cards(doc).length}`);
    ok(/Hogwarts Legacy/.test(doc.querySelector('#feed .card .card-title')?.textContent || ''),
      'the expired game (100) should be the one shown again');
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
