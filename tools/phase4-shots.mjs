/**
 * Phase 4 screenshots. Requires `npm run preview` on port 4173.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const out = '/opt/cursor/artifacts/phase4';
mkdirSync(out, { recursive: true });

async function boot(page) {
  await page.addInitScript(() => {
    localStorage.removeItem('aldmoor-save');
    localStorage.removeItem('aldmoor-hero');
  });
  await page.goto('http://127.0.0.1:4173/?debug=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__ALDMOOR__);
}

async function pick(page, race, cls) {
  await page.locator(`#race-pick button[data-race="${race}"]`).click();
  await page.locator(`#class-pick button[data-class="${cls}"]`).click();
  await page.locator('.create-card').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.waitForTimeout(150);
}

async function enter(page) {
  await page.click('#enter');
  await page.waitForTimeout(700);
}

async function go(page, zoneId, tx, ty) {
  await page.evaluate(({ zoneId, x, y }) => {
    window.__ALDMOOR__.push({ type: 'debugZone', zoneId, x, y });
  }, { zoneId, x: tx * 16 + 8, y: ty * 16 + 14 });
  await page.waitForTimeout(600);
}

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name);
}

async function standByMob(page, gap = 40) {
  return page.evaluate((gap) => {
    const api = window.__ALDMOOR__;
    const state = api.getState();
    const player = state.actors.find((actor) => actor.id === state.playerId);
    let best = null;
    let bestD = 1e9;
    for (const actor of state.actors) {
      if (actor.kind !== 'mob' || !actor.alive) continue;
      const d = Math.hypot(actor.x - player.x, actor.y - player.y);
      if (d < bestD) {
        best = actor;
        bestD = d;
      }
    }
    if (!best) return null;
    api.push({ type: 'debugTeleport', x: best.x - gap, y: best.y });
    api.push({ type: 'target', id: best.id });
    return { name: best.name, level: best.level };
  }, gap);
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
  await pick(page, 'dark_elf', 'wizard');
  await shot(page, `dark-elf-create-${tag}`);
  await enter(page);
  await shot(page, `illindral-${tag}`);
  await page.evaluate(() => window.__ALDMOOR__.push({ type: 'openSettings' }));
  await page.waitForTimeout(250);
  await shot(page, `settings-${tag}`);
  await page.evaluate(() => window.__ALDMOOR__.push({ type: 'close' }));
  await go(page, 'kharn_dolum', 128, 200);
  await shot(page, `kharn-${tag}`);
  await go(page, 'gloomreach', 64, 124);
  await shot(page, `rotmaw-${tag}`);
  await go(page, 'illindral', 128, 48);
  const marked = await standByMob(page, 48);
  console.log(tag, 'target', marked);
  await page.waitForTimeout(200);
  await shot(page, `target-ring-${tag}`);
  await page.close();
}

const sit = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
await boot(sit);
await pick(sit, 'troll', 'warrior');
await shot(sit, 'troll-create-phone');
await enter(sit);
await shot(sit, 'rotmaw-troll-phone');
await sit.evaluate(() => window.__ALDMOOR__.push({ type: 'toggleSit' }));
await sit.waitForTimeout(400);
await shot(sit, 'troll-sit-phone');
await sit.evaluate(() => {
  const api = window.__ALDMOOR__;
  api.setRunning(false);
  const state = api.getState();
  state.dead = true;
  state.deathMs = 600000;
  state.sitting = false;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  player.alive = false;
});
await sit.waitForTimeout(450);
await shot(sit, 'troll-death-phone');
await sit.close();

const bow = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
await boot(bow);
await pick(bow, 'wood_elf', 'ranger');
await enter(bow);
await bow.evaluate(() => {
  const api = window.__ALDMOOR__;
  api.push({ type: 'debugZone', zoneId: 'canipure', x: 400, y: 400 });
});
await bow.waitForTimeout(500);
await standByMob(bow, 70);
await bow.evaluate(() => window.__ALDMOOR__.push({ type: 'toggleAutoAttack' }));
await bow.waitForTimeout(120);
await shot(bow, 'ranged-shot-phone');
await bow.close();

const ipadTroll = await browser.newPage({ viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 1, hasTouch: true });
await boot(ipadTroll);
await pick(ipadTroll, 'troll', 'shaman');
await shot(ipadTroll, 'troll-create-ipad');
await enter(ipadTroll);
await shot(ipadTroll, 'rotmaw-troll-ipad');
await ipadTroll.evaluate(() => window.__ALDMOOR__.push({ type: 'toggleSit' }));
await ipadTroll.waitForTimeout(400);
await shot(ipadTroll, 'troll-sit-ipad');
await ipadTroll.close();

const land = await browser.newPage({ viewport: { width: 1366, height: 1024 }, deviceScaleFactor: 1, hasTouch: true });
await boot(land);
await pick(land, 'dark_elf', 'rogue');
await enter(land);
await go(land, 'gloomreach', 180, 160);
await standByMob(land, 48);
await land.waitForTimeout(200);
await shot(land, 'gloomreach-ring-ipad-land');
await land.evaluate(() => window.__ALDMOOR__.push({ type: 'openSettings' }));
await land.waitForTimeout(200);
await shot(land, 'settings-ipad-land');
await land.close();

await browser.close();
console.log('done');
