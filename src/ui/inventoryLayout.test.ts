import { describe, expect, it } from 'vitest';
import type { ItemDef } from '../sim/types';
import {
  bagGridShape,
  bagsNeeds,
  bodyBudget,
  characterNeeds,
  clampPage,
  combinedSlots,
  detailBox,
  gearLayout,
  inventoryStacked,
  keyStats,
  layoutFits,
  merchantBox,
  merchantListHeight,
  merchantNeeds,
  merchantRowsFor,
  pageCount,
  pageForSlot,
  CELL_MIN,
} from './inventoryLayout';

const PHONES: Array<[number, number]> = [
  [320, 700],
  [340, 760],
  [375, 667],
  [390, 844],
];

const WIDE: Array<[number, number]> = [
  [844, 390],
  [1024, 768],
  [820, 1180],
  [1280, 800],
  [1440, 900],
];

function item(partial: Partial<ItemDef> & Pick<ItemDef, 'id' | 'name' | 'kind'>): ItemDef {
  return { value: 1, stack: 1, blurb: '', weight: 1, ...partial };
}

describe('inventory windows', () => {
  it('stacks on iPhone portrait and sits side by side everywhere else', () => {
    for (const [w, h] of PHONES) expect(inventoryStacked(w, h), `${w}x${h}`).toBe(true);
    for (const [w, h] of WIDE) expect(inventoryStacked(w, h), `${w}x${h}`).toBe(false);
    expect(bagGridShape(390, 844)).toEqual({ cols: 6, rows: 4 });
    expect(bagGridShape(320, 700)).toEqual({ cols: 6, rows: 4 });
    expect(bagGridShape(844, 390)).toEqual({ cols: 8, rows: 4 });
    expect(bagGridShape(1024, 768)).toEqual({ cols: 8, rows: 4 });
    expect(bagGridShape(820, 1180)).toEqual({ cols: 8, rows: 4 });
    expect(bagGridShape(1440, 900)).toEqual({ cols: 8, rows: 4 });
  });

  it('fits character, bags, and one merchant page on every target screen without scrolling', () => {
    for (const [w, h] of [...PHONES, ...WIDE]) {
      const layout = gearLayout(w, h);
      expect(layoutFits(layout), `${w}x${h} ${JSON.stringify(layout)}`).toBe(true);
      expect(layout.character.x + layout.character.w, `${w} character`).toBeLessThanOrEqual(w);
      expect(layout.character.y + layout.character.h, `${w} character`).toBeLessThanOrEqual(h);
      expect(layout.bags.x + layout.bags.w, `${w} bags`).toBeLessThanOrEqual(w);
      expect(layout.bags.y + layout.bags.h, `${w} bags`).toBeLessThanOrEqual(h);
      expect(layout.character.x < layout.bags.x + layout.bags.w && layout.character.x + layout.character.w > layout.bags.x && layout.character.y < layout.bags.y + layout.bags.h && layout.character.y + layout.character.h > layout.bags.y, `${w}x${h} overlap`).toBe(false);
      expect(characterNeeds(layout.slot), `${w}x${h} doll`).toBeLessThanOrEqual(bodyBudget(layout.character.h));
      expect(bagsNeeds(layout.holderRows, layout.cell, layout.rows, layout.holderGap), `${w}x${h} grid`).toBeLessThanOrEqual(bodyBudget(layout.bags.h));
      expect(layout.cell, `${w}x${h} cell`).toBeGreaterThanOrEqual(CELL_MIN);
      const shop = merchantBox(w, h);
      const rows = merchantRowsFor(shop.h);
      expect(merchantNeeds(rows), `${w}x${h} merchant`).toBeLessThanOrEqual(bodyBudget(shop.h));
      expect(merchantListHeight(rows)).toBeLessThanOrEqual(bodyBudget(shop.h));
      const detail = detailBox(w, h);
      expect(detail.x + detail.w).toBeLessThanOrEqual(w);
      expect(detail.y + detail.h).toBeLessThanOrEqual(h);
      expect(detail.h).toBeGreaterThan(120);
    }
  });

  it('keeps Character about 280px on roomy phones and both windows fully on screen', () => {
    const roomy = gearLayout(390, 844);
    expect(roomy.stacked).toBe(true);
    expect(roomy.character.h).toBe(280);
    expect(roomy.character.y).toBeLessThan(roomy.bags.y);
    expect(roomy.cell).toBe(52);
    expect(gearLayout(340, 760).character.h).toBe(280);
    expect(gearLayout(320, 700).character.h).toBe(280);
    expect(gearLayout(375, 667).character.h).toBe(280);
    expect(gearLayout(375, 667).cell).toBeGreaterThanOrEqual(44);
    const land = gearLayout(844, 390);
    expect(land.character.y).toBe(land.bags.y);
    expect(land.character.x).toBeLessThan(land.bags.x);
    expect(land.cols).toBe(8);
    const ipad = gearLayout(820, 1180);
    expect(ipad.stacked).toBe(false);
    expect(ipad.character.x).toBeLessThan(ipad.bags.x);
  });

  it('pages every equipped bag together and clamps the page', () => {
    const bags = [
      { slots: [1, 2, 3, 4] },
      null,
      { slots: [5, 6, 7, 8, 9, 10] },
    ];
    const cells = combinedSlots(bags);
    expect(cells).toHaveLength(10);
    expect(cells[0]).toEqual({ bag: 0, slot: 0, bagNo: 1 });
    expect(cells[4]).toEqual({ bag: 2, slot: 0, bagNo: 3 });
    expect(pageCount(10, 24)).toBe(1);
    expect(pageCount(25, 24)).toBe(2);
    expect(pageCount(0, 24)).toBe(1);
    expect(clampPage(5, 2)).toBe(1);
    expect(clampPage(-3, 4)).toBe(0);
    expect(pageForSlot(24, 24)).toBe(1);
    expect(pageForSlot(0, 24)).toBe(0);
  });

  it('keeps the popover to four stats and carries compare deltas', () => {
    const helm = item({
      id: 'iron_helm',
      name: 'iron helm',
      kind: 'armor',
      slot: 'head',
      ac: 4,
      bonuses: { sta: 1, str: 2 },
    });
    const stats = keyStats(helm, [{ label: 'AC', change: '2 → 4', delta: '+2', tone: 'up' }]);
    expect(stats.length).toBeGreaterThanOrEqual(3);
    expect(stats.length).toBeLessThanOrEqual(4);
    expect(stats[0]).toMatchObject({ label: 'AC', value: '4', delta: '+2', tone: 'up' });
    const drink = item({ id: 'draught', name: 'draught', kind: 'consumable', heal: 12 });
    expect(keyStats(drink)).toEqual([{ label: 'Heal', value: '12' }]);
  });
});
