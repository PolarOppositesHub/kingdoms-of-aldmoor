import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';
import { latestPatchNote, PATCH_NOTES } from '../content/patchNotes';

describe('patch notes on the title screen', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await createServer({
      server: { host: '127.0.0.1', port: 0, strictPort: false },
      logLevel: 'error',
    });
    await server.listen();
    const address = server.httpServer?.address();
    const port = typeof address === 'object' && address ? address.port : 5173;
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`http://127.0.0.1:${port}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#title-notes-btn', { timeout: 30000 });
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('opens from the main menu, lists history newest first, and returns with Back or Escape', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = await page.locator('#title-screen .title-menu button').allTextContents();
    expect(menu.map((label) => label.trim())).toEqual(['Play', 'Character Select', 'New Character', 'Patch Notes', 'Settings']);
    const titleBuild = (await page.locator('#title-build-line').textContent())?.trim() ?? '';
    expect(titleBuild.startsWith(latestPatchNote().version)).toBe(true);

    await page.click('#title-notes-btn');
    await page.waitForSelector('#notes-screen:not([hidden])');
    expect(await page.locator('#title-screen').isHidden()).toBe(true);
    const notesBuild = (await page.locator('#notes-build').textContent())?.trim() ?? '';
    expect(notesBuild).toBe(titleBuild);
    const ids = await page.locator('.notes-entry').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.note));
    expect(ids).toEqual(PATCH_NOTES.map((note) => note.id));
    expect(await page.locator('.notes-entry.is-latest .notes-body').isVisible()).toBe(true);
    expect(await page.locator('[data-note="rampart-watch"] .notes-body').isHidden()).toBe(true);

    await page.click('[data-note="rampart-watch"] .notes-fold');
    expect(await page.locator('[data-note="rampart-watch"] .notes-body').isVisible()).toBe(true);

    await page.keyboard.press('Escape');
    await page.waitForSelector('#title-screen:not([hidden])');
    expect(await page.locator('#notes-screen').isHidden()).toBe(true);

    await page.click('#title-notes-btn');
    await page.waitForSelector('#notes-screen:not([hidden])');
    await page.click('#notes-back');
    await page.waitForSelector('#title-screen:not([hidden])');
  }, 60000);
});
