// Storefront visual/UX regression — requires `astro dev` running on :4321.
// Creates 2 throwaway checkout orders; clean them up afterwards by ref.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: 'new' });
const p = await b.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${x ? ' — ' + x : ''}`); c ? pass++ : fail++; };

// --- 1. viewports ----------------------------------------------------------
for (const w of [320, 360, 390, 430, 768, 1440]) {
  await p.setViewport({ width: w, height: 900, deviceScaleFactor: w < 768 ? 2 : 1 });
  await p.goto('http://localhost:4321/', { waitUntil: 'networkidle0' });
  const sw = await p.evaluate(() => document.documentElement.scrollWidth);
  check(`viewport ${w}px no overflow`, sw <= w, `scrollWidth=${sw}`);
}
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await p.screenshot({ path: 'C:/Users/David Maynard/Desktop/s4-home-390.png' });
await p.setViewport({ width: 1440, height: 900 });
await p.goto('http://localhost:4321/', { waitUntil: 'networkidle0' });
await p.screenshot({ path: 'C:/Users/David Maynard/Desktop/s4-home-1440.png' });
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

// --- 2. search + category filter ------------------------------------------
await p.goto('http://localhost:4321/shop?q=oil', { waitUntil: 'networkidle0' });
const qCount = await p.evaluate(() => document.body.innerText.match(/(\d+) product/)?.[1]);
check('search q=oil returns results', +qCount > 0, `${qCount} products`);
await p.goto('http://localhost:4321/shop?cat=braiding-hair', { waitUntil: 'networkidle0' });
const catHeading = await p.evaluate(() => document.querySelector('nav')?.innerText);
check('category filter braiding-hair', catHeading?.includes('Braiding'));
await p.goto('http://localhost:4321/', { waitUntil: 'networkidle0' });
await p.click('button[aria-label="Open menu"]');
await sleep(600);
check('drawer opens with Home first', await p.evaluate(() => document.querySelector('#mobile-nav a')?.textContent === 'Home'));
await p.keyboard.press('Escape');
await sleep(400);
check('drawer closes on Esc', await p.evaluate(() => !document.getElementById('mobile-nav')));

// --- 3. currency format ----------------------------------------------------
await p.goto('http://localhost:4321/shop', { waitUntil: 'networkidle0' });
const fmt = await p.evaluate(() => document.body.innerText.includes('BDS $'));
const oldFmt = await p.evaluate(() => document.body.innerText.includes('BDS$'));
check('currency uses BDS $ format', fmt && !oldFmt);

// --- 4. stepper + badge sync + persistence --------------------------------
// AddToBasketButton hydrates on visibility — scroll the first enabled one
// into view and give the island a moment to bind before clicking.
await p.evaluate(() => {
  [...document.querySelectorAll('button')]
    .find((x) => x.textContent.trim() === 'Add to Basket' && !x.disabled)
    ?.scrollIntoView({ block: 'center' });
});
await sleep(900);
await p.evaluate(() => { [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Add to Basket' && !x.disabled)?.click(); });
await sleep(700);
let st = await p.evaluate(() => ({
  badge: document.querySelector('a[aria-label*="Shopping basket"] span')?.textContent,
  stepper: !!document.querySelector('button[aria-label^="Add one more"]'),
  bar: document.querySelector('a[href="/basket"].fixed')?.innerText.replace(/\n/g, ' '),
}));
check('stepper appears after add', st.stepper);
check('header badge = 1', st.badge === '1', st.badge);
check('sticky bar shows subtotal', /BDS \$\d/.test(st.bar ?? ''), st.bar);
await p.evaluate(() => document.querySelector('button[aria-label^="Add one more"]')?.click());
await sleep(400);
st = await p.evaluate(() => ({
  badge: document.querySelector('a[aria-label*="Shopping basket"] span')?.textContent,
  qty: document.querySelector('span[aria-label*="in basket"]')?.textContent,
}));
check('badge sync after +', st.badge === '2' && st.qty === '2', `badge=${st.badge} qty=${st.qty}`);
await p.reload({ waitUntil: 'networkidle0' });
await sleep(700);
st = await p.evaluate(() => ({
  badge: document.querySelector('a[aria-label*="Shopping basket"] span')?.textContent,
  stepper: !!document.querySelector('button[aria-label^="Add one more"]'),
}));
check('basket persists after refresh', st.badge === '2' && st.stepper, `badge=${st.badge}`);

// --- 5. sold-out + variation + sale ---------------------------------------
const counts = await p.evaluate(() => ({
  soldOutBtns: [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === 'Sold Out').length,
  soldOutDisabled: [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === 'Sold Out').every((x) => x.disabled),
  choose: [...document.querySelectorAll('a')].filter((x) => x.textContent.trim() === 'Choose Options').length,
  sale: [...document.querySelectorAll('span')].filter((x) => x.textContent.trim() === 'SALE').length,
  struck: [...document.querySelectorAll('.line-through, s')].length,
}));
check('sold-out button disabled', counts.soldOutBtns > 0 && counts.soldOutDisabled);
check('variation products show Choose Options', counts.choose > 0, `${counts.choose}`);
check('sale badges present', counts.sale > 0, `${counts.sale}`);
check('struck-through prices present', counts.struck > 0, `${counts.struck}`);
await p.goto('http://localhost:4321/product/p01', { waitUntil: 'networkidle0' });
check('variation product page renders', await p.evaluate(() => document.body.innerText.length > 500));
await p.screenshot({ path: 'C:/Users/David Maynard/Desktop/s4-product-var.png' });

// --- 6. basket page --------------------------------------------------------
await p.goto('http://localhost:4321/basket', { waitUntil: 'networkidle0' });
await sleep(900);
const basketPage = await p.evaluate(() => ({
  barHidden: !document.querySelector('a[href="/basket"].fixed'),
  contLink: !!([...document.querySelectorAll('a')].find((a) => a.textContent.includes('Continue Shopping') && a.getAttribute('href') === '/shop')),
  stepper: !!document.querySelector('button[aria-label="Increase quantity"]'),
}));
check('sticky bar hidden on /basket', basketPage.barHidden);
check('Continue Shopping link present', basketPage.contLink);
check('basket stepper present', basketPage.stepper);
await p.screenshot({ path: 'C:/Users/David Maynard/Desktop/s4-basket-390.png' });

// bottom padding clears the floating bar
await p.goto('http://localhost:4321/shop', { waitUntil: 'networkidle0' });
const pad = await p.evaluate(() => {
  const pb = getComputedStyle(document.body).paddingBottom;
  const bar = document.querySelector('a[href="/basket"].fixed');
  return { pb: parseFloat(pb), barH: bar ? bar.getBoundingClientRect().height + 12 : 0 };
});
check('body bottom padding clears bar', pad.pb >= pad.barH, `pb=${pad.pb} bar=${pad.barH}`);

// --- 7. accessibility spot-checks -----------------------------------------
const a11y = await p.evaluate(() => ({
  imgsNoAlt: [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length,
  btnNoLabel: [...document.querySelectorAll('button')].filter((x) => !x.textContent.trim() && !x.getAttribute('aria-label')).length,
  iconLinks: [...document.querySelectorAll('a')].filter((a) => !a.textContent.trim() && !a.getAttribute('aria-label') && a.querySelector('svg')).length,
}));
check('all images have alt', a11y.imgsNoAlt === 0, `${a11y.imgsNoAlt}`);
check('icon buttons labelled', a11y.btnNoLabel === 0, `${a11y.btnNoLabel}`);
check('icon links labelled', a11y.iconLinks === 0, `${a11y.iconLinks}`);

// --- 8. checkout collection + delivery + dedupe ----------------------------
const api = async (body) =>
  (await fetch('http://localhost:4321/api/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const cr1 = crypto.randomUUID();
const c1 = await api({ items: [{ productId: 'p13', qty: 1 }], fulfilment: 'collection', clientRef: cr1 });
check('collection checkout ok', !!c1.orderRef && c1.whatsappNumber?.length >= 7, c1.orderRef);
const c1b = await api({ items: [{ productId: 'p13', qty: 1 }], fulfilment: 'collection', clientRef: cr1 });
check('collection dedupe', c1b.orderRef === c1.orderRef);
const cr2 = crypto.randomUUID();
const d1 = await api({ items: [{ productId: 'p13', qty: 1 }], fulfilment: 'delivery', deliveryArea: 'Christ Church', clientRef: cr2 });
check('delivery checkout ok', !!d1.orderRef, `${d1.orderRef ?? ''} err=${d1.error ?? ''}`);

// --- 9. image optimisation -------------------------------------------------
const imgMeta = await p.evaluate(() => ({
  lazy: [...document.querySelectorAll('main img')].filter((i) => i.loading === 'lazy').length,
  total: [...document.querySelectorAll('main img')].length,
  webp: performance.getEntriesByType('resource').filter((r) => r.name.includes('.webp')).length,
}));
check('product images lazy-loaded', imgMeta.lazy > 0, `${imgMeta.lazy}/${imgMeta.total}`);
check('webp assets served', imgMeta.webp > 0, `${imgMeta.webp}`);

console.log(`\npageerrors: ${errs.length}`);
errs.slice(0, 3).forEach((e) => console.log('  ' + e));
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
process.exit(fail ? 1 : 0);
