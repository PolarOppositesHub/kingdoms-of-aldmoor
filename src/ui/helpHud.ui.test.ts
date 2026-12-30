import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

async function enterWorld(page: Page): Promise<void> {
  await page.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
  await page.waitForFunction(() => Boolean((window as Window & { __aldmoorTest?: unknown }).__aldmoorTest), undefined, { timeout: 60000 });
  await page.evaluate(() => {
    const name = document.querySelector<HTMLInputElement>('#hero-name');
    if (name) {
      name.value = 'HelpHud';
      name.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const enter = document.getElementById('enter') as HTMLButtonElement | null;
    if (enter) {
      enter.disabled = false;
      enter.click();
    }
  });
  await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 60000 });
  await page.waitForSelector('#menu-open', { state: 'visible', timeout: 60000 });
}

describe('v0.4.2 help and HUD', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let origin = '';

  beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
    await server.listen();
    const address = server.httpServer?.address();
    const port = typeof address === 'object' && address ? address.port : 5173;
    origin = `http://127.0.0.1:${port}`;
    browser = await chromium.launch();
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('keeps Help in the Menu with four tabs, hides the HUD mark by default, and can show a movable button', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page);
    const hidden = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('#help-dock');
      return { hidden: dock?.hidden ?? true, hud: dock?.dataset.hud ?? '' };
    });
    expect(hidden.hidden).toBe(true);
    expect(hidden.hud).toBe('help');

    await page.click('#menu-open');
    await page.click('#menu-help');
    await page.waitForSelector('[data-sheet="help"]');
    const tabs = await page.locator('.help-tab').allTextContents();
    expect(tabs).toEqual(['Controls & Movement', 'Combat & Abilities', 'World & Cities', 'Saves & Tips']);
    await page.click('.help-tab[data-tab="combat"]');
    expect(await page.locator('.help-card').textContent()).toMatch(/rogue|Charm|action bar/i);

    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.openPanel('settings');
    });
    await page.waitForSelector('[data-action="toggle-help-hud"]');
    await page.click('[data-action="toggle-help-hud"]');
    const shown = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('#help-dock');
      const button = document.querySelector('#help');
      return {
        hidden: dock?.hidden ?? true,
        hud: dock?.getAttribute('data-hud'),
        w: button?.getBoundingClientRect().width ?? 0,
      };
    });
    expect(shown.hidden).toBe(false);
    expect(shown.hud).toBe('help');
    expect(shown.w).toBeGreaterThanOrEqual(44);
    await page.close();
  }, 120000);

  it('keeps Return to the title off every Help tab bullet at 390x844', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page);
    await page.click('#menu-open');
    await page.click('#menu-help');
    await page.waitForSelector('[data-sheet="help"]');

    for (const tab of ['controls', 'combat', 'world', 'saves'] as const) {
      await page.click(`.help-tab[data-tab="${tab}"]`);
      await page.waitForFunction((id) => document.querySelector(`.help-tab[data-tab="${id}"]`)?.getAttribute('aria-pressed') === 'true', tab);
      const layout = await page.evaluate(() => {
        const sheet = document.querySelector<HTMLElement>('[data-sheet="help"]');
        const card = sheet?.querySelector<HTMLElement>('.help-card');
        const foot = sheet?.querySelector<HTMLElement>('.sheet-foot');
        const button = sheet?.querySelector<HTMLElement>('[data-action="reload"]');
        const body = sheet?.querySelector<HTMLElement>('.sheet-body');
        if (!sheet || !card || !foot || !button || !body) return { ok: false, reason: 'missing' };
        const cardBox = card.getBoundingClientRect();
        const footBox = foot.getBoundingClientRect();
        const buttonBox = button.getBoundingClientRect();
        const cardStyle = getComputedStyle(card);
        const hits = (a: DOMRect, b: DOMRect) =>
          a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5;
        const visibleClip = (box: DOMRect) => {
          const top = Math.max(box.top, cardBox.top);
          const bottom = Math.min(box.bottom, cardBox.bottom);
          const left = Math.max(box.left, cardBox.left);
          const right = Math.min(box.right, cardBox.right);
          if (bottom - top < 1 || right - left < 1) return null;
          return { top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top } as DOMRect;
        };
        const bullets = [...card.querySelectorAll('li')].map((item) => item.getBoundingClientRect());
        const overlapping = bullets.filter((box) => {
          const visible = visibleClip(box);
          return Boolean(visible && hits(visible, buttonBox));
        }).length;
        const midX = buttonBox.left + buttonBox.width / 2;
        const midY = buttonBox.top + buttonBox.height / 2;
        const topHit = document.elementFromPoint(midX, midY);
        card.scrollTop = card.scrollHeight;
        const last = card.querySelector('li:last-child')?.getBoundingClientRect();
        const lastVisible = last ? visibleClip(last) : null;
        return {
          ok: true,
          reason: '',
          cardFlex: cardStyle.flexGrow,
          cardMinH: cardStyle.minHeight,
          cardOverflow: cardStyle.overflowY,
          bodyOverflow: getComputedStyle(body).overflowY,
          gap: footBox.top - cardBox.bottom,
          buttonInFoot: button.parentElement === foot,
          buttonBelowCard: buttonBox.top >= cardBox.bottom - 0.5,
          overlapping,
          hitsButton: Boolean(topHit && (topHit === button || button.contains(topHit))),
          lastClear: Boolean(lastVisible && lastVisible.bottom <= buttonBox.top - 4),
        };
      });
      expect(layout.ok, tab).toBe(true);
      expect(layout.cardFlex, `${tab} flex`).toBe('1');
      expect(layout.cardMinH, `${tab} min-height`).toBe('0px');
      expect(['auto', 'scroll'], `${tab} card overflow`).toContain(layout.cardOverflow);
      expect(layout.buttonInFoot, `${tab} footer`).toBe(true);
      expect(layout.buttonBelowCard, `${tab} button below card`).toBe(true);
      expect(layout.gap, `${tab} gap`).toBeGreaterThanOrEqual(8);
      expect(layout.overlapping, `${tab} overlap`).toBe(0);
      expect(layout.hitsButton, `${tab} button hit`).toBe(true);
      expect(layout.lastClear, `${tab} last bullet`).toBe(true);
    }
    await page.close();
  }, 120000);

  it('keeps the landscape tutorial hint off Menu, actions, quest, and speech at 844x390', async () => {
    const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page);
    await page.evaluate(() => {
      const toast = document.getElementById('toast');
      if (!toast) return;
      if (!toast.textContent?.includes('The pad walks')) {
        toast.textContent = 'The pad walks. Tap to move is in Settings. North of the gate is the Frostmere Wilds.';
      }
      toast.hidden = false;
    });
    const layout = await page.evaluate(() => {
      const toast = document.getElementById('toast');
      if (!toast || toast.hidden) return { ok: false, reason: 'toast hidden', hits: [] as string[], text: '', toast: null };
      const toastBox = toast.getBoundingClientRect();
      const hits = (el: Element | null) => {
        if (!(el instanceof HTMLElement) || el.hidden) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) return false;
        return toastBox.left < box.right - 0.5 && toastBox.right > box.left + 0.5 && toastBox.top < box.bottom - 0.5 && toastBox.bottom > box.top + 0.5;
      };
      const named: Array<[string, string]> = [
        ['menu', '#menu-open'],
        ['next', '#next'],
        ['interact', '#talk'],
        ['torch', '#torch-place'],
        ['item', '#item'],
        ['util', '[data-hud="util"]'],
        ['quest', '#quest-tracker'],
        ['speech', '#log'],
        ['vitals', '[data-hud="vitals"]'],
        ['pad', '[data-hud="pad"]'],
      ];
      const found = named.filter(([, sel]) => hits(document.querySelector(sel))).map(([name]) => name);
      const utilButtons = [...document.querySelectorAll<HTMLElement>('.util-row button')].filter((button) => hits(button)).map((button) => button.id || button.textContent?.trim() || 'util');
      return {
        ok: found.length === 0 && utilButtons.length === 0,
        reason: [...found, ...utilButtons].join(','),
        hits: [...found, ...utilButtons],
        toast: { x: toastBox.x, y: toastBox.y, w: toastBox.width, h: toastBox.height },
        text: toast.textContent ?? '',
      };
    });
    expect(layout.text).toMatch(/The pad walks/);
    expect(layout.hits, layout.reason).toEqual([]);
    expect(layout.ok).toBe(true);
    await page.close();
  }, 120000);
});
