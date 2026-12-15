import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import atlas from '../assets/atlas.json';

/**
 * East faces right. A pointed ear sweeps back behind the skull, and a bow
 * slung on the back sits on that same trailing side. West is the east frame
 * flipped. Axe, blade, and staff stay in the leading hand.
 */
const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'hero.png')));
const hero = atlas.hero;
const columns = png.width / hero.frameW;
const per = hero.dirs.length * hero.framesPerDir;

function frameOrigin(rowName: string, dir: string): { x: number; y: number } {
  const row = hero.rows[rowName as keyof typeof hero.rows];
  const index = row * per + hero.dirs.indexOf(dir) * hero.framesPerDir + hero.poses.indexOf('walk0');
  return { x: (index % columns) * hero.frameW, y: Math.floor(index / columns) * hero.frameH };
}

function opaque(rowName: string, dir: string, x: number, y: number): boolean {
  const origin = frameOrigin(rowName, dir);
  const i = ((origin.y + y) * png.width + origin.x + x) * 4;
  return png.data[i + 3] > 16;
}

/** Pixels outside the skull in the head band, where a long ear sticks out. */
function earWings(rowName: string, dir: string): { left: number; right: number } {
  let left = 0;
  let right = 0;
  for (let y = 3; y <= 14; y++) {
    for (let x = 0; x < hero.frameW; x++) {
      if (!opaque(rowName, dir, x, y)) continue;
      if (x <= 6) left += 1;
      if (x >= 17) right += 1;
    }
  }
  return { left, right };
}

function centroidX(rowName: string, dir: string): number {
  const origin = frameOrigin(rowName, dir);
  let count = 0;
  let sum = 0;
  for (let y = 0; y < hero.frameH; y++) {
    for (let x = 0; x < hero.frameW; x++) {
      const i = ((origin.y + y) * png.width + origin.x + x) * 4;
      if (png.data[i + 3] <= 16) continue;
      count += 1;
      sum += x;
    }
  }
  return count ? sum / count : hero.frameW / 2;
}

const POINTED = ['high_elf', 'wood_elf', 'dark_elf'] as const;
const BOW_RACES = ['human', 'wood_elf', 'high_elf', 'dark_elf', 'dwarf', 'ogre', 'halfling', 'troll', 'zasarizian'] as const;

describe('east walk frames face east', () => {
  it('trails a pointed ear behind the head, and mirrors it for west', () => {
    for (const race of POINTED) {
      for (const sex of ['m', 'f'] as const) {
        const row = `body_${race}_${sex}`;
        const east = earWings(row, 'e');
        const west = earWings(row, 'w');
        const south = earWings(row, 's');
        expect(east.left, `${row} east`).toBeGreaterThan(east.right + 8);
        expect(west.right, `${row} west`).toBeGreaterThan(west.left + 8);
        expect(south.left, `${row} south`).toBeGreaterThan(8);
        expect(south.right, `${row} south`).toBeGreaterThan(8);
      }
    }
  });

  it('slings a bow on the back and keeps a held weapon in the leading hand', () => {
    const bows = ['weapon_bow', ...BOW_RACES.map((race) => `${race}_weapon_bow`)];
    for (const row of bows) {
      expect(centroidX(row, 'e'), `${row} east`).toBeLessThan(8);
      expect(centroidX(row, 'w'), `${row} west`).toBeGreaterThan(16);
      expect(centroidX(row, 's'), `${row} south`).toBeGreaterThan(16);
    }
    for (const row of ['weapon_axe', 'weapon_blade', 'weapon_staff', 'wood_elf_weapon_staff', 'high_elf_weapon_blade']) {
      expect(centroidX(row, 'e'), `${row} east`).toBeGreaterThan(16);
      expect(centroidX(row, 'w'), `${row} west`).toBeLessThan(8);
    }
  });
});
