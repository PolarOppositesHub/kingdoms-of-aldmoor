import { mkdirSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

type SelectReport = {
  userSelect: string;
  webkitUserSelect: string;
  touchCallout: string;
};

async function styleOf(page: Page, selector: string): Promise<SelectReport> {
  return page.locator(selector).first().evaluate((node) => {
    const style = getComputedStyle(node);
    return {
      userSelect: style.userSelect,
      webkitUserSelect: style.getPropertyValue('-webkit-user-select') || style.userSelect,
      touchCallout: style.getPropertyValue('-webkit-touch-callout'),
    };
  });
}

describe('play chrome stays unhighlighted', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let origin = '';

  beforeAll(async () => {
    server = await createServer({
      server: { host: '127.0.0.1', port: 4191, strictPort: true },
      logLevel: 'error',
    });
    await server.listen();
    origin = 'http://127.0.0.1:4191';
    browser = await chromium.launch();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('blocks HUD and inventory highlighting, keeps text boxes selectable, and still drags or taps bags', async () => {
    mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#title-notes-btn', { timeout: 30000 });

    await page.click('#title-notes-btn');
    await page.waitForSelector('#notes-screen:not([hidden])');
    expect(await page.locator('.notes-entry.is-latest').textContent()).toMatch(/v0\.4\.1/);
    expect(await page.locator('.notes-entry.is-latest').textContent()).toMatch(/weapon|rogue|skybridge|bandage/i);
    expect((await page.locator('#notes-build').textContent()) ?? '').toMatch(/v0\.4\.1/);
    await page.screenshot({ path: '/opt/cursor/artifacts/patch-notes-v0.4.1-cycle-390x844.png' });
    await page.click('#notes-back');
    await page.waitForSelector('#title-screen:not([hidden])');

    await page.click('#new-btn');
    await page.waitForSelector('#hero-name');
    const nameStyle = await styleOf(page, '#hero-name');
    expect(nameStyle.userSelect).toBe('text');
    expect(nameStyle.webkitUserSelect === 'text' || nameStyle.webkitUserSelect === '').toBe(true);
    await page.fill('#hero-name', 'Aldric');
    await page.locator('#hero-name').evaluate((node) => {
      const field = node as HTMLInputElement;
      field.focus();
      field.setSelectionRange(0, 3);
    });
    expect(await page.locator('#hero-name').evaluate((node) => {
      const field = node as HTMLInputElement;
      return { value: field.value, start: field.selectionStart, end: field.selectionEnd, active: document.activeElement === field };
    })).toEqual({ value: 'Aldric', start: 0, end: 3, active: true });
    const nameSelect = await page.locator('#hero-name').evaluate((node) => {
      const event = new Event('selectstart', { bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(nameSelect).toBe(false);

    await page.click('#random-name');
    await page.click('#enter');
    await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 15000 });
    await page.waitForSelector('#hud');
    await page.screenshot({ path: '/opt/cursor/artifacts/gameplay-no-highlight-390x844.png' });

    for (const selector of ['#hud', '#who', '#pack', '#map-slot canvas', '#log', '.menu-row']) {
      const report = await styleOf(page, selector);
      expect(report.userSelect, selector).toBe('none');
    }

    const hudSelect = await page.locator('#who').evaluate((node) => {
      const event = new Event('selectstart', { bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(hudSelect).toBe(true);

    const whoBox = await page.locator('#who').boundingBox();
    if (!whoBox) throw new Error('missing hero name');
    await page.mouse.move(whoBox.x + 2, whoBox.y + whoBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(whoBox.x + whoBox.width - 2, whoBox.y + whoBox.height / 2, { steps: 6 });
    await page.mouse.up();
    expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('');

    await page.evaluate(() => {
      const api = (window as unknown as { __ALDMOOR__: { getState: () => any; push: (intent: { type: string }) => void } }).__ALDMOOR__;
      const state = api.getState();
      const goods = ['iron_helm', 'wool_bandage', 'iron_breastplate', 'bearded_handaxe', 'trail_ration', 'yarrow_draught', 'iron_shield', 'leather_cap'];
      for (let bag = 0; bag < 6; bag += 1) {
        state.bags[bag] = {
          itemId: 'hide_satchel',
          slots: Array.from({ length: 8 }, (_, slot) => ({ itemId: goods[(bag + slot) % goods.length]!, qty: slot === 1 ? 4 : 1 })),
        };
      }
      api.push({ type: 'openPack' });
    });
    await page.waitForSelector('[data-sheet="bags"] .bag-cell[data-item]:not([data-item=""])');
    await page.screenshot({ path: '/opt/cursor/artifacts/inventory-no-highlight-390x844.png' });

    for (const selector of ['[data-sheet="character"]', '[data-sheet="bags"]', '[data-sheet="bags"] .bag-cell', '[data-sheet="character"] .slot-frame']) {
      const report = await styleOf(page, selector);
      expect(report.userSelect, selector).toBe('none');
    }

    const bagSelect = await page.locator('[data-sheet="bags"] .bag-cell').first().evaluate((node) => {
      const event = new Event('selectstart', { bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(bagSelect).toBe(true);

    await page.evaluate(() => {
      const later = document.getElementById('reward-later');
      if (later) later.click();
      const offer = document.getElementById('reward-offer');
      if (offer) offer.hidden = true;
    });
    const filled = page.locator('[data-sheet="bags"] .bag-cell[data-item]:not([data-item=""])');
    const readBags = () => page.evaluate(() => {
      const api = (window as unknown as { __ALDMOOR__: { getState: () => any } }).__ALDMOOR__;
      const bags = api.getState().bags as Array<{ slots: Array<{ itemId: string } | null> } | null>;
      return bags.map((bag) => bag?.slots.map((slot) => slot?.itemId ?? '') ?? []);
    });
    const clearBagChrome = async () => {
      await page.evaluate(() => {
        const later = document.getElementById('reward-later');
        if (later) later.click();
        const offer = document.getElementById('reward-offer');
        if (offer) offer.hidden = true;
        const close = document.querySelector<HTMLButtonElement>('#item-popover [data-action="clear-inspect"]');
        close?.click();
        const tip = document.getElementById('item-popover');
        if (tip) tip.hidden = true;
      });
    };
    const before = await readBags();
    const from = filled.nth(0);
    const to = filled.nth(1);
    const fromBag = Number(await from.getAttribute('data-bag'));
    const fromSlot = Number(await from.getAttribute('data-slot'));
    const toBag = Number(await to.getAttribute('data-bag'));
    const toSlot = Number(await to.getAttribute('data-slot'));
    const dragOnce = async () => {
      await clearBagChrome();
      await page.waitForFunction(() => {
        const cells = [...document.querySelectorAll<HTMLElement>('[data-sheet="bags"] .bag-cell[data-item]:not([data-item=""])')];
        if (cells.length < 2) return false;
        return cells.slice(0, 2).every((cell) => {
          const rect = cell.getBoundingClientRect();
          if (rect.width < 8 || rect.height < 8) return false;
          const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return Boolean(top && (top === cell || cell.contains(top)));
        });
      }, undefined, { timeout: 8000 });
      const fromBox = await from.boundingBox();
      const toBox = await to.boundingBox();
      if (!fromBox || !toBox) throw new Error('missing bag cells');
      await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
      await page.mouse.down();
      await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 16 });
      await page.mouse.up();
      await page.waitForTimeout(120);
      return readBags();
    };
    let after = await dragOnce();
    if (after[fromBag]?.[fromSlot] !== before[toBag]?.[toSlot] || after[toBag]?.[toSlot] !== before[fromBag]?.[fromSlot]) {
      after = await dragOnce();
    }
    expect(after[fromBag]?.[fromSlot]).toBe(before[toBag]?.[toSlot]);
    expect(after[toBag]?.[toSlot]).toBe(before[fromBag]?.[fromSlot]);

    const tapCell = filled.nth(0);
    const tapName = ((await tapCell.getAttribute('aria-label')) ?? '').split(',')[0] ?? '';
    await tapCell.click();
    await page.waitForFunction((name) => {
      const tip = document.getElementById('item-popover');
      return Boolean(tip && !tip.hidden && name && tip.textContent?.toLowerCase().includes(name.toLowerCase()));
    }, tapName, { timeout: 4000 });

    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.openPanel('settings');
    });
    await page.waitForSelector('[data-bug="body"]');
    const bugStyle = await styleOf(page, '[data-bug="body"]');
    expect(bugStyle.userSelect).toBe('text');
    await page.fill('[data-bug="body"]', 'The bags stayed still.');
    await page.locator('[data-bug="body"]').evaluate((node) => {
      const field = node as HTMLTextAreaElement;
      field.focus();
      field.setSelectionRange(4, 8);
    });
    expect(await page.locator('[data-bug="body"]').evaluate((node) => {
      const field = node as HTMLTextAreaElement;
      return { value: field.value, start: field.selectionStart, end: field.selectionEnd };
    })).toEqual({ value: 'The bags stayed still.', start: 4, end: 8 });
    const bugSelect = await page.locator('[data-bug="body"]').evaluate((node) => {
      const event = new Event('selectstart', { bubbles: true, cancelable: true });
      node.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(bugSelect).toBe(false);

    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.openPanel('maps');
    });
    const mapsSearch = page.locator('[data-maps-search]');
    if (await mapsSearch.count()) {
      expect((await styleOf(page, '[data-maps-search]')).userSelect).toBe('text');
      await mapsSearch.fill('Hoffender');
      expect(await mapsSearch.inputValue()).toBe('Hoffender');
    }

    expect(errors, errors.join('\n')).toEqual([]);
    await page.close();
  }, 120000);
});
