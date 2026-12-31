import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page, type Request, type Response } from 'playwright';
import type { ViewDump } from './camera';

export const PLAYTEST_VIEWS = [
  { id: '390x844', width: 390, height: 844 },
  { id: '844x390', width: 844, height: 390 },
  { id: '1280x800', width: 1280, height: 800 },
] as const;

export type PlaytestView = { id: string; width: number; height: number };

export interface HealthLog {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

export interface PlayerSnap {
  zoneId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mana: number;
  copper: number;
  level: number;
  xp: number;
  dead: boolean;
  panel: string;
  targetId: string | null;
  autoAttack: boolean;
  name: string;
  equipment: Record<string, string | null>;
  bags: Array<Array<{ itemId: string; qty: number } | null> | null>;
  quests: Record<string, { stage: string; progress?: number }>;
  charts: string[];
}

export interface PlaytestSession {
  server: ViteDevServer;
  browser: Browser;
  origin: string;
}

const ARTIFACT_DIR = join(process.cwd(), 'test-results', 'playtest');
const CURSOR_ARTIFACTS = '/opt/cursor/artifacts';

export async function startPlaytest(): Promise<PlaytestSession> {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const browser = await chromium.launch();
  return { server, browser, origin: `http://127.0.0.1:${port}` };
}

export async function stopPlaytest(session: PlaytestSession | undefined): Promise<void> {
  await session?.browser.close();
  await session?.server.close();
}

export function attachHealth(page: Page): HealthLog {
  const log: HealthLog = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  page.on('pageerror', (error) => log.pageErrors.push(String(error)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') log.consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (request: Request) => {
    log.failedRequests.push(`${request.failure()?.errorText ?? 'failed'} ${request.url()}`);
  });
  page.on('response', (response: Response) => {
    const status = response.status();
    if (status < 400) return;
    const url = response.url();
    if (/\.(png|jpe?g|gif|webp|svg|woff2?|ttf|otf|mp3|ogg|wav|aac|m4a)(\?|$)/i.test(url) || /\/(assets|audio|icons|fonts)\//i.test(url)) {
      log.failedRequests.push(`${status} ${url}`);
    }
  });
  return log;
}

export async function saveBugShot(page: Page, name: string): Promise<string> {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const safe = name.replace(/[^a-zA-Z0-9._-]+/g, '-');
  const path = join(ARTIFACT_DIR, `${safe}.png`);
  await page.screenshot({ path, fullPage: true });
  if (existsSync('/opt/cursor')) {
    mkdirSync(CURSOR_ARTIFACTS, { recursive: true });
    await page.screenshot({ path: join(CURSOR_ARTIFACTS, `${safe}.png`), fullPage: true });
  }
  return path;
}

export async function openGamePage(
  session: PlaytestSession,
  view: PlaytestView,
  query = 'debug=1&hour=12',
): Promise<{ page: Page; health: HealthLog }> {
  const page = await session.browser.newPage({
    viewport: { width: view.width, height: view.height },
    hasTouch: view.width < 900,
  });
  const health = attachHealth(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto(`${session.origin}/?${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#title-screen, #play-btn, #menu-open', { timeout: 60000 });
  return { page, health };
}

export async function enterWorld(page: Page, heroName = 'Playtest'): Promise<void> {
  await page.waitForFunction(() => Boolean((window as unknown as Window & { __aldmoorTest?: unknown }).__aldmoorTest), undefined, { timeout: 60000 });
  const gateHidden = await page.evaluate(() => document.getElementById('gate')?.hidden === true);
  if (!gateHidden) {
    await page.evaluate((nameValue) => {
      const create = document.getElementById('create-screen');
      if (create?.hidden !== false) document.getElementById('new-btn')?.click();
      const name = document.querySelector<HTMLInputElement>('#hero-name');
      if (name) {
        name.value = nameValue;
        name.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const error = document.getElementById('name-error');
      if (error && !error.hidden) {
        document.getElementById('random-name')?.click();
      }
      const enter = document.getElementById('enter') as HTMLButtonElement | null;
      if (enter) {
        enter.disabled = false;
        enter.click();
      }
    }, heroName);
    try {
      await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
    } catch {
      await page.evaluate((nameValue) => {
        const name = document.querySelector<HTMLInputElement>('#hero-name');
        if (name) {
          name.value = nameValue;
          name.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const enter = document.getElementById('enter') as HTMLButtonElement | null;
        if (enter) {
          enter.disabled = false;
          enter.click();
        }
      }, heroName);
      await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
    }
  }
  await page.waitForSelector('#menu-open', { state: 'visible', timeout: 60000 });
  await page.waitForFunction(() => Boolean((window as unknown as Window & { __ALDMOOR__?: unknown }).__ALDMOOR__), undefined, { timeout: 30000 });
  await page.waitForFunction(() => (document.querySelector('#place')?.textContent ?? '').includes(' - ') || (document.querySelector('#place')?.textContent ?? '').length > 0, undefined, {
    timeout: 20000,
  });
}

export async function waitForZones(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const api = (window as unknown as Window & { __ALDMOOR__?: { whenZonesReady: () => Promise<void> } }).__ALDMOOR__;
    await api?.whenZonesReady();
  });
}

export async function readPlayer(page: Page): Promise<PlayerSnap> {
  return page.evaluate(() => {
    const api = (window as unknown as Window & {
      __ALDMOOR__: {
        getState: () => {
          zoneId: string;
          copper: number;
          mana: number;
          level: number;
          xp: number;
          dead: boolean;
          targetId: string | null;
          autoAttack: boolean;
          ui: { panel: string };
          equipment: Record<string, string | null>;
          bags: Array<{ slots: Array<{ itemId: string; qty: number } | null> } | null>;
          quests: Record<string, { stage: string; progress?: number }>;
          charts: string[];
          actors: Array<{ id: string; x: number; y: number; hp: number; maxHp: number; name: string }>;
          playerId: string;
        };
      };
    }).__ALDMOOR__;
    const state = api.getState();
    const player = state.actors.find((actor) => actor.id === state.playerId)!;
    return {
      zoneId: state.zoneId,
      x: player.x,
      y: player.y,
      hp: player.hp,
      maxHp: player.maxHp,
      mana: state.mana,
      copper: state.copper,
      level: state.level,
      xp: state.xp,
      dead: state.dead,
      panel: state.ui.panel,
      targetId: state.targetId,
      autoAttack: state.autoAttack,
      name: player.name,
      equipment: { ...state.equipment },
      bags: state.bags.map((bag) => bag?.slots.map((slot) => (slot ? { itemId: slot.itemId, qty: slot.qty } : null)) ?? null),
      quests: { ...state.quests },
      charts: [...state.charts],
    };
  });
}

export async function readView(page: Page): Promise<ViewDump> {
  const view = await page.evaluate(() => (window as unknown as Window & { __VIEW__?: () => ViewDump }).__VIEW__?.() ?? null);
  if (!view) throw new Error('missing camera view');
  return view;
}

export async function pushIntent(page: Page, intent: Record<string, unknown>): Promise<void> {
  await page.evaluate((next) => {
    const api = (window as unknown as Window & { __ALDMOOR__?: { push: (intent: Record<string, unknown>) => void } }).__ALDMOOR__;
    api?.push(next);
  }, intent);
}

export async function standAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([px, py]) => {
      (window as unknown as Window & { __aldmoorTest?: { standAt: (x: number, y: number) => void } }).__aldmoorTest?.standAt(px, py);
    },
    [x, y] as [number, number],
  );
}

export async function enterZone(page: Page, zoneId: string): Promise<void> {
  await waitForZones(page);
  await page.evaluate((id) => {
    (window as unknown as Window & { __aldmoorTest?: { enterZone: (zoneId: string) => void } }).__aldmoorTest?.enterZone(id);
  }, zoneId);
  await page.waitForFunction((id) => (window as unknown as Window & { __VIEW__?: () => { zoneId: string } }).__VIEW__?.().zoneId === id, zoneId, { timeout: 15000 });
  await page.waitForTimeout(180);
}

export async function waitForZone(page: Page, zoneId: string, timeout = 12000): Promise<void> {
  await page.waitForFunction((id) => (window as unknown as Window & { __ALDMOOR__?: { getState: () => { zoneId: string } } }).__ALDMOOR__?.getState().zoneId === id, zoneId, {
    timeout,
  });
  await page.waitForTimeout(160);
}

export async function clearPortalLock(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { portalLockMs: number } } }).__ALDMOOR__;
    if (api) api.getState().portalLockMs = 0;
  });
}

export async function walkDoor(page: Page, x: number, y: number, expectZone: string): Promise<void> {
  await clearPortalLock(page);
  await standAt(page, x, y);
  await waitForZone(page, expectZone);
}

export async function closePanels(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = (window as unknown as Window & { __ALDMOOR__?: { push: (intent: { type: string }) => void } }).__ALDMOOR__;
    api?.push({ type: 'close' });
    document.querySelector<HTMLButtonElement>('#panel [data-action="close"]')?.click();
    const later = document.getElementById('reward-later');
    later?.click();
    const offer = document.getElementById('reward-offer');
    if (offer) offer.hidden = true;
    const toast = document.getElementById('toast');
    if (toast) toast.hidden = true;
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(80);
}

export async function openPanel(page: Page, id: string): Promise<void> {
  await page.evaluate((panel) => {
    (window as unknown as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest?.openPanel(panel);
  }, id);
  await page.waitForTimeout(120);
}

export async function persistSave(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
  });
  await page.waitForTimeout(80);
}

export function writeHealthDump(name: string, health: HealthLog): void {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  writeFileSync(join(ARTIFACT_DIR, `${name}-health.json`), JSON.stringify(health, null, 2));
}
