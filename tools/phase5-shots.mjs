/**
 * Phase 5 screenshots. Requires `npm run dev` on port 5173.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const out = '/opt/cursor/artifacts/phase5';
mkdirSync(out, { recursive: true });

async function boot(page) {
  await page.goto('http://127.0.0.1:5173/?debug=1', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.removeItem('aldmoor-save');
    localStorage.removeItem('aldmoor-roster');
    localStorage.removeItem('aldmoor-hero');
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__ALDMOOR__);
}

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name);
}

const browser = await chromium.launch();
const sizes = [
  [390, 844, 'phone'],
  [375, 667, 'se'],
  [1024, 1366, 'ipad'],
  [1366, 1024, 'ipad-land'],
];

for (const [width, height, tag] of sizes) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true });
  page.on('pageerror', (err) => console.error(tag, err));
  await boot(page);
  await shot(page, `title-${tag}`);
  if (tag === 'phone' || tag === 'ipad' || tag === 'ipad-land') {
    await page.click('#new-btn');
    await page.waitForTimeout(200);
    await page.locator('#race-pick button[data-race="zasarizian"]').click();
    await page.locator('#class-pick button[data-class="warrior"]').click();
    await page.locator('#create-screen').evaluate((el) => {
      el.scrollTop = 0;
    });
    await shot(page, `create-zasar-${tag}`);
    await page.click('#enter');
    await page.waitForTimeout(900);
    await shot(page, `zasar-${tag}`);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.evaluate(() => {
        window.dispatchEvent(new Event('aldmoor-leave'));
      }),
    ]);
    await page.waitForFunction(() => window.__ALDMOOR__);
    await page.click('#roster-btn');
    await page.waitForTimeout(300);
    await shot(page, `roster-${tag}`);
    await page.click('#enter-world');
    await page.waitForTimeout(800);
    await page.evaluate(() => {
      const toast = document.getElementById('toast');
      if (toast) toast.hidden = true;
      window.__ALDMOOR__.push({ type: 'debugZone', zoneId: 'morzul', x: 128 * 16 + 8, y: 188 * 16 + 14 });
    });
    await page.waitForTimeout(700);
    await shot(page, `morzul-${tag}`);
    await page.evaluate(() => {
      window.__ALDMOOR__.push({ type: 'openSettings' });
    });
    await page.waitForTimeout(300);
    await shot(page, `settings-${tag}`);
    await page.evaluate(() => {
      window.__ALDMOOR__.push({ type: 'openJournal' });
    });
    await page.waitForTimeout(250);
    await shot(page, `journal-${tag}`);
  }
  await page.close();
}

await browser.close();
console.log('shots written');
