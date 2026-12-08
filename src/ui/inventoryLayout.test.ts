import { describe, expect, it } from 'vitest';
import type { ItemDef } from '../sim/types';
import {
  bagGridShape,
  bagsNeeds,
  bodyBudget,
  characterNeeds,
  clampGearMove,
  clampPage,
  combinedSlots,
  detailBox,
  gearLayout,
  GEAR_BORDER,
  GEAR_PAD,
  inventoryStacked,
  keyStats,
  layoutFits,
  merchantBox,
  merchantListHeight,
  merchantNeeds,
  merchantRowsFor,
  pageCount,
  pageForSlot,
  SECTION_GAP,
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
    expect(bagGridShape(390, 844).cols).toBeGreaterThanOrEqual(4);
    expect(bagGridShape(844, 390).rows).toBeGreaterThanOrEqual(1);
    expect(bagGridShape(1024, 768).cols).toBeGreaterThanOrEqual(4);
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
      expect(characterNeeds(layout.slot), `${w}x${h} doll`).toBeLessThanOrEqual(bodyBudget(layout.character.h) + 12);
      expect(bagsNeeds(layout.holderRows, layout.cell, layout.rows, layout.holderGap, layout.holder), `${w}x${h} grid`).toBeLessThanOrEqual(bodyBudget(layout.bags.h) + 12);
      expect(layout.cell, `${w}x${h} cell`).toBeGreaterThanOrEqual(CELL_MIN);
      const inner = layout.bags.w - GEAR_BORDER - GEAR_PAD;
      const used = layout.cols * layout.cell + SECTION_GAP * Math.max(0, layout.cols - 1);
      expect(inner - used, `${w}x${h} gutter`).toBeGreaterThanOrEqual(0);
      expect(inner - used, `${w}x${h} gutter`).toBeLessThan(layout.cols);
      expect(layout.character.h, `${w}x${h} character slack`).toBeLessThan(h);
      expect(layout.bags.h, `${w}x${h} bags slack`).toBeLessThanOrEqual(h);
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

  it('hugs the contents, scales slots up off the phone, and fills the bag width', () => {
    const roomy = gearLayout(390, 844);
    expect(roomy.stacked).toBe(true);
    expect(roomy.character.y).toBeLessThan(roomy.bags.y);
    expect(roomy.character.h).toBeGreaterThan(200);
    expect(roomy.character.h).toBeLessThan(360);
    expect(roomy.cell).toBeGreaterThanOrEqual(44);
    expect(gearLayout(375, 667).cell).toBeGreaterThanOrEqual(44);
    const land = gearLayout(844, 390);
    expect(land.character.y).toBe(land.bags.y);
    expect(land.bags.x).toBeGreaterThanOrEqual(land.character.x + land.character.w + 8);
    const deskPair = gearLayout(1440, 900);
    const ipadLand = gearLayout(1024, 768);
    for (const layout of [land, deskPair, ipadLand]) {
      const gap = layout.bags.x - (layout.character.x + layout.character.w);
      expect(gap, `${layout.character.w}`).toBeGreaterThanOrEqual(8);
      const inner = layout.character.w - 4 - 8;
      expect(inner).toBeGreaterThanOrEqual(layout.slot * 2 + layout.stat + 12);
    }
    const ipad = gearLayout(820, 1180);
    const desk = gearLayout(1440, 900);
    expect(ipad.stacked).toBe(false);
    expect(ipad.character.x).toBeLessThan(ipad.bags.x);
    expect(ipad.cell).toBeGreaterThan(roomy.cell);
    expect(desk.slot).toBeGreaterThan(roomy.slot);
    expect(ipad.character.h).toBeLessThan(700);
    expect(desk.bags.h).toBeLessThan(700);
    expect(desk.bags.w).toBeGreaterThan(desk.character.w);
  });

  it('slides a window back inside the safe area and off an obstacle', () => {
    const obstacle = { x: 300, y: 8, w: 78, h: 48 };
    const pushed = clampGearMove({ x: 280, y: 12, w: 200, h: 220 }, 390, 844, { top: 47, right: 0, bottom: 34, left: 0 }, [obstacle]);
    expect(pushed.y).toBeGreaterThanOrEqual(47);
    expect(pushed.x).toBeGreaterThanOrEqual(0);
    expect(pushed.x + pushed.w).toBeLessThanOrEqual(390);
    expect(pushed.y + pushed.h).toBeLessThanOrEqual(844);
    const overlaps = pushed.x < obstacle.x + obstacle.w && pushed.x + pushed.w > obstacle.x && pushed.y < obstacle.y + obstacle.h && pushed.y + pushed.h > obstacle.y;
    expect(overlaps).toBe(false);
    const edge = clampGearMove({ x: -40, y: 900, w: 120, h: 80 }, 390, 844, { top: 20, right: 10, bottom: 16, left: 12 }, []);
    expect(edge.x).toBe(12);
    expect(edge.y + edge.h).toBeLessThanOrEqual(844 - 16);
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
