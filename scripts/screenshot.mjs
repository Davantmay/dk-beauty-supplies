// Screenshot helper — drives installed Edge via puppeteer-core.
// Usage: node scripts/screenshot.mjs <url> <out.png> [width] [height] [mobile]
import puppeteer from 'puppeteer-core';

const [url, out, w = '1280', h = '900', mobile = '0'] = process.argv.slice(2);
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'shell',
  args: ['--disable-gpu', '--hide-scrollbars'],
});
const page = await browser.newPage();
await page.setViewport({
  width: Number(w),
  height: Number(h),
  isMobile: mobile === '1',
  hasTouch: mobile === '1',
  deviceScaleFactor: mobile === '1' ? 3 : 1,
});
await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: out });
await browser.close();
console.log('written', out);
