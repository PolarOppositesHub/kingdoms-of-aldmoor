import { describe, expect, it } from 'vitest';
import {
  HUD_DESIGN,
  HUD_IDS,
  HUD_LIMITS,
  SHEET_IDS,
  placedGearLayout,
  clampHudBox,
  clampHudPoint,
  actionWrapRows,
  defaultHotbarStyle,
  defaultHudBox,
  defaultHudLayout,
  defaultSheetBox,
  hudContentScale,
  parseHudLayout,
  hudChromeBox,
  hudSpotFor,
  inferSavedView,
  layoutBucket,
  snapHudBox,
  SNAP_PX,
  resolveSafeInset,
  resolveSheetBox,
  resetHudLayout,
  resizeHudBox,
  resolveHotbarStyle,
  resolveHudBox,
  clampSheetMove,
  seatSheet,
  sheetHeaderControls,
  topRightExclusionZone,
  TOP_RIGHT_EXCLUSION_MIN_HEIGHT,
  TOP_RIGHT_EXCLUSION_WIDTH,
  type HudFit,
  type HudId,
  type HudInset,
  type HudMode,
  type SheetId,
  windowsOverlap,
} from './hudLayout';

describe('hud layout', () => {
  it('drags a window flush to the screen edge and keeps it on screen', () => {
    const inset = { top: 47, right: 12, bottom: 34, left: 8 };
    expect(clampHudPoint(20, 80, 100, 40, 390, 844, inset)).toEqual({ x: 20, y: 80 });
    expect(clampHudPoint(-30, -10, 100, 40, 390, 844, inset)).toEqual({ x: 0, y: 0 });
    expect(clampHudPoint(400, 900, 100, 40, 390, 844, inset)).toEqual({ x: 290, y: 804 });
    expect(clampHudPoint(0, 0, 100, 40, 390, 844, inset)).toEqual({ x: 0, y: 0 });
    expect(clampHudPoint(390 - 100, 844 - 40, 100, 40, 390, 844, inset)).toEqual({ x: 290, y: 804 });
  });

  it('pins an oversized window to the screen edge', () => {
    expect(clampHudPoint(80, 80, 500, 40, 390, 844, { top: 20, right: 0, bottom: 0, left: 10 })).toEqual({ x: 0, y: 80 });
  });

  it('defaults to a locked layout and ignores junk', () => {
    expect(parseHudLayout(null).locked).toBe(true);
    expect(parseHudLayout(null).sheets).toEqual({});
    expect(parseHudLayout('not json').portrait).toEqual({});
    const parsed = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: false,
        portrait: { vitals: { x: 12, y: 40 }, nope: { x: 1, y: 2 }, target: { x: 'a', y: 3 } },
        wide: { pad: { x: 4, y: 9 } },
      }),
    );
    expect(parsed.locked).toBe(false);
    expect(parsed.portrait).toEqual({ vitals: { x: 12, y: 40 } });
    expect(parsed.wide).toEqual({ pad: { x: 4, y: 9 } });
    expect(parseHudLayout(JSON.stringify({ v: 1 })).locked).toBe(true);
  });

  it('migrates saved layouts that have no sizes', () => {
    const parsed = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: true,
        portrait: {
          vitals: { x: 20, y: 180 },
          log: { x: 4, y: 9, w: 180, h: 60 },
          target: { x: 8, y: 8, w: 0, h: -4 },
          pad: { x: 1, y: 2, w: Number.NaN, h: 80 },
        },
        wide: { pad: { x: 4, y: 9 } },
      }),
    );
    expect(parsed.portrait.vitals).toEqual({ x: 20, y: 180 });
    expect(parsed.portrait.log).toEqual({ x: 4, y: 9, w: 180, h: 60 });
    expect(parsed.portrait.target).toEqual({ x: 8, y: 8 });
    expect(parsed.portrait.pad).toEqual({ x: 1, y: 2, h: 80 });
    expect(parsed.sheets).toEqual({});

    const fallback = defaultHudBox('vitals', 'portrait', 390, 844);
    const resolved = resolveHudBox('vitals', parsed.portrait.vitals, 'portrait', 390, 844);
    expect(resolved).toEqual({ x: 20, y: 180, w: fallback.w, h: fallback.h });
    expect(resolveHudBox('log', parsed.portrait.log, 'portrait', 390, 844)).toEqual({ x: 4, y: 9, w: 180, h: 60 });
  });

  it('keeps a resized window through a save round trip', () => {
    const start = defaultHudBox('target', 'portrait', 390, 844);
    const resized = resizeHudBox(start, 40, 24, HUD_LIMITS.target, 390, 844);
    expect(resized).toEqual({ x: start.x, y: start.y, w: start.w + 40, h: start.h + 24 });
    const file = defaultHudLayout();
    file.locked = false;
    file.portrait.target = { x: resized.x, y: resized.y, w: resized.w, h: resized.h };
    file.sheets.journal = { x: 16, y: 40, w: 300, h: 420 };
    const again = parseHudLayout(JSON.stringify(file));
    expect(again.portrait.target).toEqual(file.portrait.target);
    expect(again.sheets.journal).toEqual({ x: 16, y: 40, w: 300, h: 420 });
    expect(resolveHudBox('target', again.portrait.target, 'portrait', 390, 844)).toEqual(resized);
    expect(again.locked).toBe(false);
  });

  it('drops sheet sizes that are not numbers and unknown windows', () => {
    const parsed = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: true,
        portrait: {},
        wide: {},
        sheets: { pack: { w: 320, h: 480 }, journal: { w: 'wide', h: 200 }, nope: { w: 10, h: 10 } },
      }),
    );
    expect(parsed.sheets).toEqual({ pack: { w: 320, h: 480 } });
  });

  it('reset clears positions and sizes and keeps the lock', () => {
    const parsed = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: false,
        portrait: { log: { x: 12, y: 40, w: 200, h: 80 } },
        wide: { pad: { x: 4, y: 9, w: 100, h: 100 } },
        sheets: { book: { w: 280, h: 360, x: 20, y: 30 } },
      }),
    );
    const cleared = resetHudLayout(parsed);
    expect(cleared.locked).toBe(false);
    expect(cleared.portrait).toEqual({});
    expect(cleared.wide).toEqual({});
    expect(cleared.sheets).toEqual({});
    expect(cleared.v).toBe(1);
    expect(resolveHudBox('vitals', cleared.portrait.vitals, 'portrait', 390, 844)).toEqual(defaultHudBox('vitals', 'portrait', 390, 844));
    expect(resolveHudBox('pad', cleared.wide.pad, 'wide', 1440, 900)).toEqual(defaultHudBox('pad', 'wide', 1440, 900));
  });

  it('stops a corner drag at the screen edge and at the limits', () => {
    const start = { x: 40, y: 80, w: 200, h: 112 };
    expect(resizeHudBox(start, 30, 16, HUD_LIMITS.target, 390, 844)).toEqual({ x: 40, y: 80, w: 230, h: 128 });
    const edge = resizeHudBox({ x: 300, y: 760, w: 80, h: 70 }, 400, 400, HUD_LIMITS.target, 390, 844);
    expect(edge.x).toBe(300);
    expect(edge.y).toBe(760);
    expect(edge.x + edge.w).toBeLessThanOrEqual(390);
    expect(edge.y + edge.h).toBeLessThanOrEqual(844);
    expect(edge.h).toBeLessThanOrEqual(HUD_LIMITS.target.maxH);
    const shrunk = resizeHudBox(start, -500, -500, HUD_LIMITS.target, 390, 844);
    expect(shrunk.w).toBe(HUD_LIMITS.target.minW);
    expect(shrunk.h).toBe(HUD_LIMITS.target.minH);
    expect(shrunk.x).toBe(40);
    expect(shrunk.y).toBe(80);
  });

  it('keeps the movement pad square while it is resized', () => {
    const next = resizeHudBox({ x: 8, y: 700, w: 118, h: 118 }, 24, 6, HUD_LIMITS.pad, 390, 844);
    expect(next.w).toBe(next.h);
    expect(next.w).toBe(142);
    expect(next.x).toBe(8);
    expect(next.y).toBe(700);
  });

  it('clamps a saved window back onto a smaller screen', () => {
    const saved = { x: 250, y: 620, w: 236, h: 140 };
    const phone = resolveHudBox('vitals', saved, 'portrait', 375, 667);
    expect(phone.x).toBeGreaterThanOrEqual(0);
    expect(phone.y).toBeGreaterThanOrEqual(0);
    expect(phone.x + phone.w).toBeLessThanOrEqual(375);
    expect(phone.y + phone.h).toBeLessThanOrEqual(667);
    expect(phone.w).toBeLessThanOrEqual(HUD_LIMITS.vitals.maxW);
    expect(phone.h).toBeLessThanOrEqual(HUD_LIMITS.vitals.maxH);

    const inset = { top: 44, right: 0, bottom: 20, left: 0 };
    const notched = clampHudBox({ x: -20, y: -10, w: 400, h: 300 }, HUD_LIMITS.target, 390, 844, inset);
    expect(notched.y).toBeGreaterThanOrEqual(48);
    expect(notched.x).toBe(0);
    expect(notched.x + notched.w).toBeLessThanOrEqual(390);
    expect(notched.y + notched.h).toBeLessThanOrEqual(844);
  });

  it('lets every window sit flush on all four edges', () => {
    const inset = { top: 59, right: 21, bottom: 34, left: 21 };
    for (const id of HUD_IDS) {
      const w = HUD_LIMITS[id].minW;
      const h = HUD_LIMITS[id].square ? w : HUD_LIMITS[id].minH;
      const topLeft = resolveHudBox(id, { x: -80, y: -80, w, h }, 'portrait', 390, 844, inset);
      expect(topLeft.x, id).toBe(0);
      expect(topLeft.y, id).toBe(0);
      const bottomRight = resolveHudBox(id, { x: 9000, y: 9000, w, h }, 'portrait', 1366, 1024, inset);
      expect(bottomRight.x + bottomRight.w, id).toBe(1366);
      expect(bottomRight.y + bottomRight.h, id).toBe(1024);
    }
    const grown = resizeHudBox({ x: 300, y: 780, w: 88, h: 20 }, 200, 200, HUD_LIMITS.log, 390, 844, inset);
    expect(grown.x).toBe(300);
    expect(grown.y).toBe(780);
    expect(grown.x + grown.w).toBe(390);
    expect(grown.y + grown.h).toBe(844);
  });

  it('picks the thumb arc on phones and the stone bar on larger screens', () => {
    expect(defaultHotbarStyle(375, 667)).toBe('arc');
    expect(defaultHotbarStyle(390, 844)).toBe('arc');
    expect(defaultHotbarStyle(844, 390)).toBe('arc');
    expect(defaultHotbarStyle(430, 932)).toBe('arc');
    expect(defaultHotbarStyle(320, 700)).toBe('arc');
    expect(defaultHotbarStyle(480, 720)).toBe('arc');
    expect(defaultHotbarStyle(540, 810)).toBe('arc');
    expect(defaultHotbarStyle(600, 900)).toBe('arc');
    expect(defaultHotbarStyle(768, 840)).toBe('bar');
    expect(defaultHotbarStyle(1024, 1366)).toBe('bar');
    expect(defaultHotbarStyle(1366, 1024)).toBe('bar');
    expect(defaultHotbarStyle(1280, 800)).toBe('bar');
    expect(defaultHotbarStyle(1440, 900)).toBe('bar');
    expect(resolveHotbarStyle(390, 844, null)).toBe('arc');
    expect(resolveHotbarStyle(390, 844, 'bar')).toBe('bar');
    expect(resolveHotbarStyle(1440, 900, null)).toBe('bar');
    expect(resolveHotbarStyle(1440, 900, 'arc')).toBe('arc');
  });

  it('places every default window on its edge without overlap', () => {
    const screens: Array<[number, number, HudMode]> = [
      [320, 700, 'portrait'],
      [340, 760, 'portrait'],
      [375, 667, 'portrait'],
      [390, 844, 'portrait'],
      [430, 932, 'portrait'],
      [480, 720, 'portrait'],
      [540, 810, 'portrait'],
      [600, 900, 'portrait'],
      [667, 375, 'wide'],
      [844, 390, 'wide'],
      [932, 430, 'wide'],
      [1024, 1366, 'portrait'],
      [1366, 1024, 'wide'],
      [1280, 800, 'wide'],
      [1440, 900, 'wide'],
    ];
    const modes: Array<'bar' | 'arc' | undefined> = [undefined, 'bar', 'arc'];
    for (const [width, height, mode] of screens) {
      for (const chosen of modes) {
        const hotbar = chosen ?? defaultHotbarStyle(width, height);
        const fit: HudFit = { hotbar };
        const boxes = Object.fromEntries(HUD_IDS.map((id) => [id, defaultHudBox(id, mode, width, height, undefined, fit)])) as Record<HudId, HudBoxOf>;
        for (const id of HUD_IDS) {
          const box = boxes[id];
          expect(box.x, `${width}x${height} ${id} x`).toBeGreaterThanOrEqual(0);
          expect(box.y, `${width}x${height} ${id} y`).toBeGreaterThanOrEqual(0);
          expect(box.x + box.w, `${width}x${height} ${id} right`).toBeLessThanOrEqual(width);
          expect(box.y + box.h, `${width}x${height} ${id} bottom`).toBeLessThanOrEqual(height);
          expect(box.w, `${width}x${height} ${id} w`).toBeGreaterThanOrEqual(Math.min(HUD_LIMITS[id].minW, width - 16));
          expect(box.h, `${width}x${height} ${id} h`).toBeGreaterThanOrEqual(Math.min(HUD_LIMITS[id].minH, height - 16));
        }
        expectEdges(width, height, boxes, hotbar);
        const hidden: HudId = hotbar === 'arc' ? 'hotbar-a' : 'hotbar-b';
        const visible = HUD_IDS.filter((id) => id !== hidden);
        for (let i = 0; i < visible.length; i += 1) {
          for (let j = i + 1; j < visible.length; j += 1) {
            const a = visible[i];
            const b = visible[j];
            // The pet panel and the damage meter start hidden. The tracker uses that gap until they appear.
            if ((a === 'tracker' || b === 'tracker') && (a === 'pet' || b === 'pet' || a === 'dps' || b === 'dps' || a === 'help' || b === 'help')) continue;
            if (a === 'help' || b === 'help') continue;
            expect(windowsOverlap(boxes[a], boxes[b]), `${width}x${height} ${mode} ${hotbar} ${a} overlaps ${b}`).toBe(false);
          }
        }
        if (mode === 'portrait' && width <= 390) {
          const log = boxes.log;
          const play = { x: width * 0.34, y: height * 0.34, w: width * 0.32, h: height * 0.32 };
          expect(log.y + log.h / 2, `${width}x${height} ${hotbar} log stays in the lower half`).toBeGreaterThan(height * 0.5);
          expect(log.h, `${width}x${height} log height`).toBeGreaterThanOrEqual(56);
          expect(log.w, `${width}x${height} log width`).toBeGreaterThan(80);
        }
      }
    }
  }, 15000);

  it('shrinks every window to its new minimum with the contents still fitting', () => {
    expect(HUD_LIMITS.vitals.minW).toBeLessThan(148);
    expect(HUD_LIMITS.target.minW).toBeLessThan(168);
    expect(HUD_LIMITS.pet.minW).toBeLessThan(156);
    expect(HUD_LIMITS['hotbar-a'].minW).toBeLessThan(188);
    expect(HUD_LIMITS['hotbar-b'].minW).toBeLessThan(140);
    expect(HUD_LIMITS['hotbar-b'].minH).toBeLessThan(140);
    expect(HUD_LIMITS.pad.minW).toBeLessThan(88);
    expect(HUD_LIMITS.menu.minW).toBeGreaterThanOrEqual(44);
    expect(HUD_LIMITS.menu.minH).toBeGreaterThanOrEqual(44);
    expect(HUD_LIMITS.log.minH).toBeGreaterThanOrEqual(56);
    for (const id of HUD_IDS) {
      const start = defaultHudBox(id, 'portrait', 390, 844);
      const shrunk = resizeHudBox(start, -4000, -4000, HUD_LIMITS[id], 390, 844);
      expect(shrunk.w, id).toBe(HUD_LIMITS[id].minW);
      expect(shrunk.h, id).toBe(HUD_LIMITS[id].square ? HUD_LIMITS[id].minW : HUD_LIMITS[id].minH);
      const design = HUD_DESIGN[id];
      const scale = hudContentScale(id, shrunk.w, shrunk.h);
      expect(scale, id).toBeGreaterThan(0);
      expect(design.w * scale, id).toBeLessThanOrEqual(shrunk.w + 0.01);
      expect(design.h * scale, id).toBeLessThanOrEqual(shrunk.h + 0.01);
      const grown = resizeHudBox(start, 4000, 4000, HUD_LIMITS[id], 1440, 900);
      const grownScale = hudContentScale(id, grown.w, grown.h);
      expect(HUD_DESIGN[id].w * grownScale, id).toBeLessThanOrEqual(grown.w + 0.01);
      expect(HUD_DESIGN[id].h * grownScale, id).toBeLessThanOrEqual(grown.h + 0.01);
    }
    const arc = resizeHudBox({ x: 40, y: 400, w: 220, h: 240 }, -800, -800, HUD_LIMITS['hotbar-b'], 390, 844);
    expect(arc.w).toBe(HUD_LIMITS['hotbar-b'].minW);
    expect(arc.h).toBe(HUD_LIMITS['hotbar-b'].minH);
    expect(hudContentScale('hotbar-b', arc.w, arc.h)).toBeGreaterThan(0.2);
  });

  it('wraps pet and action buttons to the window width without dropping under 44px', () => {
    const petButtons = 8;
    expect(actionWrapRows(844, petButtons)).toBe(1);
    expect(actionWrapRows(390, petButtons)).toBeLessThanOrEqual(2);
    expect(actionWrapRows(96, petButtons)).toBeGreaterThan(2);
    expect(actionWrapRows(44 + 16, 4)).toBe(4);
    const wide = actionWrapRows(1024, 5);
    const narrow = actionWrapRows(120, 5);
    expect(wide).toBe(1);
    expect(narrow).toBeGreaterThan(wide);
    expect(defaultHudBox('util', 'wide', 1280, 800).w).toBeGreaterThanOrEqual(420);
    expect(defaultHudBox('util', 'wide', 1024, 768).w).toBeGreaterThanOrEqual(420);
    expect(defaultHudBox('util', 'wide', 844, 390).w).toBeGreaterThanOrEqual(236);
  });

  it('gives the DPS meter a window and still loads a layout saved before it existed', () => {
    const old = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: true,
        portrait: { vitals: { x: 12, y: 40, w: 180, h: 70 }, log: { x: 8, y: 4, w: 180, h: 28 } },
        wide: { pad: { x: 4, y: 9 } },
      }),
    );
    expect(old.portrait.dps).toBeUndefined();
    expect(old.portrait.vitals).toEqual({ x: 12, y: 40, w: 180, h: 70 });
    const box = resolveHudBox('dps', old.portrait.dps, 'portrait', 390, 844);
    const fresh = defaultHudBox('dps', 'portrait', 390, 844);
    expect(box).toEqual(fresh);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(390);
    expect(box.y + box.h).toBeLessThanOrEqual(844);
    const resized = resizeHudBox(box, 36, 18, HUD_LIMITS.dps, 390, 844);
    expect(resized.w).toBeGreaterThanOrEqual(box.w);
    expect(resized.h).toBeGreaterThanOrEqual(box.h);
    expect(resized.x + resized.w).toBeLessThanOrEqual(390);
    expect(resized.y + resized.h).toBeLessThanOrEqual(844);
    const scale = hudContentScale('dps', resized.w, resized.h);
    expect(HUD_DESIGN.dps.w * scale).toBeLessThanOrEqual(resized.w + 0.01);
    expect(HUD_DESIGN.dps.h * scale).toBeLessThanOrEqual(resized.h + 0.01);
    const withMeter = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: false,
        portrait: { dps: { x: resized.x, y: resized.y, w: resized.w, h: resized.h } },
        wide: {},
      }),
    );
    expect(resolveHudBox('dps', withMeter.portrait.dps, 'portrait', 390, 844)).toEqual(resized);
  });

  it('keeps an old saved layout and snaps reset back to the new defaults', () => {
    const old = parseHudLayout(
      JSON.stringify({
        v: 1,
        locked: true,
        portrait: { log: { x: 8, y: 286, w: 250, h: 48 }, vitals: { x: 20, y: 180 } },
        wide: { pad: { x: 4, y: 9, w: 100, h: 100 } },
      }),
    );
    expect(resolveHudBox('log', old.portrait.log, 'portrait', 390, 844)).toEqual({ x: 8, y: 286, w: 250, h: 56 });
    expect(resolveHudBox('vitals', old.portrait.vitals, 'portrait', 390, 844).x).toBe(20);
    expect(resolveHudBox('pad', old.wide.pad, 'wide', 1366, 1024)).toEqual({ x: 4, y: 9, w: 100, h: 100 });
    const cleared = resetHudLayout(old);
    expect(cleared.locked).toBe(true);
    expect(cleared.portrait).toEqual({});
    expect(resolveHudBox('log', cleared.portrait.log, 'portrait', 320, 700)).toEqual(defaultHudBox('log', 'portrait', 320, 700));
    const fresh = defaultHudBox('log', 'portrait', 320, 700);
    expect(fresh.h).toBeGreaterThanOrEqual(56);
    expect(fresh.y).toBeGreaterThanOrEqual(0);
  });

  it('reads a safe-area inset from env() when the custom property does not resolve', () => {
    expect(resolveSafeInset('env(safe-area-inset-top, 0px)', 59)).toBe(59);
    expect(resolveSafeInset('', 47)).toBe(47);
    expect(resolveSafeInset('0px', 59)).toBe(59);
    expect(resolveSafeInset('47px', 0)).toBe(47);
    expect(resolveSafeInset('54px', 47)).toBe(54);
    expect(resolveSafeInset('not a length', Number.NaN)).toBe(0);
  });

  it('keeps the safe area clear and still hugs the corners', () => {
    const inset: HudInset = { top: 47, right: 20, bottom: 34, left: 16 };
    const screens: Array<[number, number, HudMode]> = [
      [390, 844, 'portrait'],
      [844, 390, 'wide'],
      [1440, 900, 'wide'],
      [832, 1036, 'portrait'],
      [900, 1100, 'portrait'],
      [669, 902, 'portrait'],
      [1024, 768, 'wide'],
      [820, 1180, 'portrait'],
    ];
    for (const [width, height, mode] of screens) {
      const hotbar = defaultHotbarStyle(width, height);
      const boxes = Object.fromEntries(
        HUD_IDS.map((id) => [id, defaultHudBox(id, mode, width, height, inset, { hotbar })]),
      ) as Record<HudId, HudBoxOf>;
      for (const id of HUD_IDS) {
        const box = boxes[id];
        expect(box.x, `${width} ${id}`).toBeGreaterThanOrEqual(inset.left);
        expect(box.y, `${width} ${id}`).toBeGreaterThanOrEqual(inset.top);
        expect(box.x + box.w, `${width} ${id}`).toBeLessThanOrEqual(width - inset.right);
        expect(box.y + box.h, `${width} ${id}`).toBeLessThanOrEqual(height - inset.bottom);
      }
      expectEdges(width, height, boxes, hotbar, inset);
      const hidden: HudId = hotbar === 'arc' ? 'hotbar-a' : 'hotbar-b';
      const visible = HUD_IDS.filter((id) => id !== hidden);
      for (let i = 0; i < visible.length; i += 1) {
        for (let j = i + 1; j < visible.length; j += 1) {
          const a = visible[i];
          const b = visible[j];
          if ((a === 'tracker' || b === 'tracker') && (a === 'pet' || b === 'pet' || a === 'dps' || b === 'dps')) continue;
          if (a === 'help' || b === 'help') continue;
          expect(windowsOverlap(boxes[a], boxes[b]), `${width}x${height} inset ${a} ${b}`).toBe(false);
        }
      }
    }
  });

  it('keeps the menu button clear of the map buttons on short portrait screens', () => {
    const phone: HudInset = { top: 47, right: 0, bottom: 34, left: 0 };
    const land: HudInset = { top: 0, right: 47, bottom: 21, left: 47 };
    const none: HudInset = { top: 0, right: 0, bottom: 0, left: 0 };
    const screens: Array<[number, number, HudInset]> = [
      [320, 390, none],
      [340, 390, none],
      [360, 580, none],
      [360, 580, phone],
      [382, 580, none],
      [382, 580, phone],
      [382, 618, none],
      [382, 618, phone],
      [594, 368, none],
      [594, 368, land],
      [594, 406, none],
      [669, 867, none],
      [669, 867, phone],
      [669, 902, none],
      [669, 951, none],
      [951, 585, none],
      [951, 620, none],
      [951, 669, none],
      [320, 700, none],
      [340, 760, none],
      [375, 667, phone],
      [390, 844, phone],
      [844, 390, land],
      [820, 1180, none],
      [1024, 768, none],
    ];
    for (const [width, height, inset] of screens) {
      const mode: HudMode = width / height > 0.92 ? 'wide' : 'portrait';
      const hotbar = defaultHotbarStyle(width, height);
      const boxes = Object.fromEntries(
        HUD_IDS.map((id) => [id, defaultHudBox(id, mode, width, height, inset, { hotbar })]),
      ) as Record<HudId, HudBoxOf>;
      const hidden: HudId = hotbar === 'arc' ? 'hotbar-a' : 'hotbar-b';
      const visible = HUD_IDS.filter((id) => id !== hidden && id !== 'pet' && id !== 'dps' && id !== 'help');
      for (let i = 0; i < visible.length; i += 1) {
        for (let j = i + 1; j < visible.length; j += 1) {
          expect(
            windowsOverlap(boxes[visible[i]], boxes[visible[j]]),
            `${width}x${height} inset ${inset.top} ${visible[i]} overlaps ${visible[j]}`,
          ).toBe(false);
        }
      }
      const menu = boxes.menu;
      const lock = { x: width - inset.right - 120 - 8 - 44, y: inset.top + 8, w: 44, h: 44 };
      const help = { x: lock.x, y: lock.y + 52, w: 44, h: 44 };
      expect(windowsOverlap(menu, lock), `${width}x${height} menu under the lock`).toBe(false);
      expect(windowsOverlap(menu, help), `${width}x${height} menu under help`).toBe(false);
      const cx = menu.x + menu.w / 2;
      const cy = menu.y + menu.h / 2;
      for (const id of visible) {
        if (id === 'menu') continue;
        const box = boxes[id];
        const inside = cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h;
        expect(inside, `${width}x${height} menu center is inside ${id}`).toBe(false);
      }
    }
  });

  it('uses compact windows on phones and comfortable ones on larger screens', () => {
    const phoneVitals = defaultHudBox('vitals', 'portrait', 375, 667);
    const phoneTarget = defaultHudBox('target', 'portrait', 390, 844);
    const landPad = defaultHudBox('pad', 'wide', 844, 390);
    const ipadVitals = defaultHudBox('vitals', 'portrait', 1024, 1366);
    const ipadTarget = defaultHudBox('target', 'portrait', 1024, 1366);
    const ipadPad = defaultHudBox('pad', 'wide', 1366, 1024);
    const deskVitals = defaultHudBox('vitals', 'wide', 1440, 900);
    const deskHot = defaultHudBox('hotbar-a', 'wide', 1440, 900);
    const phoneArc = defaultHudBox('hotbar-b', 'portrait', 390, 844);
    const deskArc = defaultHudBox('hotbar-b', 'wide', 1440, 900);
    expect(phoneVitals.w).toBeLessThan(ipadVitals.w);
    expect(phoneVitals.h).toBeLessThan(ipadVitals.h);
    expect(phoneVitals.w).toBeLessThan(deskVitals.w);
    expect(phoneVitals.h).toBeLessThan(deskVitals.h);
    expect(phoneTarget.h).toBeLessThan(ipadTarget.h);
    expect(landPad.w).toBeLessThan(ipadPad.w);
    expect(phoneArc.w).toBeLessThan(deskHot.w);
    expect(phoneArc.h).toBeLessThan(deskArc.h);

    const phoneSheet = defaultSheetBox('journal', 375, 667);
    const landSheet = defaultSheetBox('journal', 844, 390);
    const ipadSheet = defaultSheetBox('journal', 1024, 1366);
    const deskSheet = defaultSheetBox('journal', 1440, 900);
    const packSheet = defaultSheetBox('pack', 390, 844);
    for (const [box, width, height] of [
      [phoneSheet, 375, 667],
      [landSheet, 844, 390],
      [ipadSheet, 1024, 1366],
      [deskSheet, 1440, 900],
      [packSheet, 390, 844],
    ] as const) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.w).toBeLessThanOrEqual(width);
      expect(box.y + box.h).toBeLessThanOrEqual(height);
    }
    expect(phoneSheet.w).toBeLessThan(deskSheet.w);
    expect(phoneSheet.h).toBeLessThan(deskSheet.h);
    expect(phoneSheet.w).toBeLessThan(ipadSheet.w);
    expect(landSheet.h).toBeLessThan(ipadSheet.h);
    expect(landSheet.h).toBeLessThan(deskSheet.h);
    const landSettings = defaultSheetBox('settings', 844, 390);
    expect(landSettings.h).toBeGreaterThan(300);
    expect(landSettings.y + landSettings.h).toBeLessThanOrEqual(390);
    expect(packSheet.w).toBeLessThan(defaultSheetBox('pack', 1440, 900).w);
    expect(packSheet.h).toBeLessThan(defaultSheetBox('pack', 1024, 1366).h);
  });

  it('keeps open inventory windows and the bag page on this device without touching an old layout', () => {
    const old = parseHudLayout(JSON.stringify({ v: 1, locked: true, portrait: { vitals: { x: 4, y: 8 } }, wide: {}, sheets: { pack: { w: 300, h: 400 } } }));
    expect(old.windows).toEqual([]);
    expect(old.bagPage).toBe(0);
    expect(old.sheets.pack).toEqual({ w: 300, h: 400 });
    const next = parseHudLayout(JSON.stringify({ ...old, windows: ['bags', 'character', 'bags', 'nope'], bagPage: 2.9 }));
    expect(next.windows).toEqual(['bags', 'character']);
    expect(next.bagPage).toBe(2);
    expect(defaultSheetBox('character', 390, 844).h).toBeGreaterThan(180);
    expect(defaultSheetBox('character', 390, 844).h).toBeLessThan(400);
    expect(defaultSheetBox('character', 390, 844).y).toBeLessThan(defaultSheetBox('bags', 390, 844).y);
    expect(defaultSheetBox('character', 844, 390).x).toBeLessThan(defaultSheetBox('bags', 844, 390).x);
    expect(resetHudLayout(next).windows).toEqual([]);
    expect(resetHudLayout(next).bagPage).toBe(0);
    expect(resetHudLayout(next).v).toBe(1);
  });

  it('keeps the menu, map buttons, and inventory windows apart', () => {
    const none: HudInset = { top: 0, right: 0, bottom: 0, left: 0 };
    const phone: HudInset = { top: 47, right: 0, bottom: 34, left: 0 };
    const duo: HudInset = { top: 59, right: 0, bottom: 34, left: 0 };
    const screens: Array<[number, number, HudInset]> = [
      [320, 700, none],
      [382, 580, none],
      [382, 580, phone],
      [390, 844, none],
      [390, 844, phone],
      [669, 867, none],
      [669, 867, phone],
      [669, 902, none],
      [669, 902, duo],
      [844, 390, none],
      [1024, 768, none],
      [1440, 900, none],
    ];
    for (const [width, height, inset] of screens) {
      const mode: HudMode = width / height > 0.92 ? 'wide' : 'portrait';
      const menu = defaultHudBox('menu', mode, width, height, inset);
      const maps = defaultHudBox('maps', mode, width, height, inset);
      const gear = placedGearLayout(width, height, inset);
      const label = `${width}x${height} top ${inset.top}`;
      expect(windowsOverlap(menu, gear.character), `${label} menu/character`).toBe(false);
      expect(windowsOverlap(menu, gear.bags), `${label} menu/bags`).toBe(false);
      expect(windowsOverlap(maps, gear.character), `${label} maps/character`).toBe(false);
      expect(windowsOverlap(maps, gear.bags), `${label} maps/bags`).toBe(false);
      expect(windowsOverlap(gear.character, gear.bags), `${label} character/bags`).toBe(false);
      if (!gear.stacked) {
        expect(gear.bags.x, `${label} gap`).toBeGreaterThanOrEqual(gear.character.x + gear.character.w + 8);
        const inner = gear.character.w - 12;
        expect(inner, `${label} stats`).toBeGreaterThanOrEqual(gear.slot * 2 + gear.stat);
      }
      expect(gear.cell, label).toBeGreaterThanOrEqual(44);
      expect(gear.slot, label).toBeGreaterThanOrEqual(44);
    }
  });

  it('keeps every window close mark and header control out of the top-right exclusion zone', () => {
    expect(TOP_RIGHT_EXCLUSION_WIDTH).toBe(120);
    expect(TOP_RIGHT_EXCLUSION_MIN_HEIGHT).toBe(48);
    const none: HudInset = { top: 0, right: 0, bottom: 0, left: 0 };
    const phone: HudInset = { top: 47, right: 0, bottom: 34, left: 0 };
    const duo: HudInset = { top: 59, right: 0, bottom: 34, left: 0 };
    const ipad: HudInset = { top: 24, right: 0, bottom: 20, left: 0 };
    const screens: Array<[number, number, HudInset]> = [
      [669, 902, none],
      [669, 902, duo],
      [669, 867, duo],
      [390, 844, none],
      [390, 844, phone],
      [844, 390, none],
      [844, 390, phone],
      [1024, 1366, none],
      [1024, 1366, ipad],
      [1024, 768, none],
    ];
    const bare = topRightExclusionZone(669, 902, none);
    expect(bare).toEqual({ x: 669 - 120, y: 0, w: 120, h: 48 });
    expect(topRightExclusionZone(669, 902, duo).h).toBe(59);
    for (const [width, height, inset] of screens) {
      const zone = topRightExclusionZone(width, height, inset);
      const label = `${width}x${height} top ${inset.top}`;
      expect(zone.w, label).toBe(Math.min(TOP_RIGHT_EXCLUSION_WIDTH, width));
      expect(zone.h, label).toBe(Math.max(inset.top, TOP_RIGHT_EXCLUSION_MIN_HEIGHT));
      expect(zone.x + zone.w, label).toBe(width);
      expect(zone.y, label).toBe(0);
      for (const kind of SHEET_IDS) {
        const box = defaultSheetBox(kind, width, height, inset);
        if (kind !== 'character' && kind !== 'bags') {
          expect(box.y, `${label} ${kind} starts below the dead corner`).toBeGreaterThanOrEqual(zone.y + zone.h);
        }
        expect(box.y + box.h, `${label} ${kind} bottom`).toBeLessThanOrEqual(height);
        expect(box.x, `${label} ${kind} left`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w, `${label} ${kind} right`).toBeLessThanOrEqual(width);
        assertHeaderClear(kind, box, zone, `${label} ${kind}`);
        const parked = resolveSheetBox(kind, { x: width - 180, y: 0, w: 200, h: Math.min(420, height) }, width, height, inset);
        assertHeaderClear(kind, parked, zone, `${label} ${kind} parked`);
        expect(parked.y + parked.h, `${label} ${kind} parked bottom`).toBeLessThanOrEqual(height);
        const bleed = resolveSheetBox(kind, { x: 0, y: 0, w: width, h: height }, width, height, inset);
        assertHeaderClear(kind, bleed, zone, `${label} ${kind} full bleed`);
        expect(bleed.y + bleed.h, `${label} ${kind} bleed bottom`).toBeLessThanOrEqual(height);
      }
    }
    const journal = defaultSheetBox('journal', 390, 844);
    const nudged = seatSheet({ ...journal, y: journal.y + 24 }, 'journal', 390, 844, none);
    expect(nudged.w).toBe(journal.w);
    expect(nudged.h).toBe(journal.h);
    for (const kind of ['character', 'bags'] as const) {
      const gear = defaultSheetBox(kind, 669, 902, duo);
      const dragged = clampSheetMove(kind, { ...gear, x: 669 - gear.w, y: 0 }, 669, 902, duo);
      assertHeaderClear(kind, dragged, topRightExclusionZone(669, 902, duo), `dragged ${kind}`);
      expect(dragged.w, `dragged ${kind} width`).toBe(gear.w);
      expect(dragged.h, `dragged ${kind} height`).toBe(gear.h);
      const reset = resolveSheetBox(kind, undefined, 669, 902, duo);
      expect(reset.x, `reset ${kind}`).toBe(gear.x);
      expect(reset.y, `reset ${kind}`).toBe(gear.y);
    }
    const old = parseHudLayout(JSON.stringify({ v: 1, locked: true, portrait: {}, wide: {}, sheets: { settings: { x: 400, y: 0, w: 280, h: 640 } } }));
    expect(old.v).toBe(1);
    expect(old.sheets.settings).toEqual({ x: 400, y: 0, w: 280, h: 640 });
    const rescued = resolveSheetBox('settings', old.sheets.settings, 669, 902, duo);
    assertHeaderClear('settings', rescued, topRightExclusionZone(669, 902, duo), 'old settings save');
  });
});

function assertHeaderClear(kind: SheetId, box: { x: number; y: number; w: number; h: number }, zone: { x: number; y: number; w: number; h: number }, label: string): void {
  for (const control of sheetHeaderControls(kind, box)) {
    expect(windowsOverlap(control, zone), `${label} header`).toBe(false);
  }
}

function expectEdges(
  width: number,
  height: number,
  boxes: Record<HudId, HudBoxOf>,
  hotbar: 'bar' | 'arc',
  inset: HudInset = { top: 0, right: 0, bottom: 0, left: 0 },
): void {
  const label = `${width}x${height} ${hotbar}`;
  const vitals = boxes.vitals;
  const target = boxes.target;
  const pet = boxes.pet;
  const pad = boxes.pad;
  const bar = boxes[hotbar === 'arc' ? 'hotbar-b' : 'hotbar-a'];
  const other = boxes[hotbar === 'arc' ? 'hotbar-a' : 'hotbar-b'];
  expect(vitals.x, label).toBeGreaterThanOrEqual(inset.left);
  expect(vitals.x, label).toBeLessThanOrEqual(inset.left + 16);
  expect(vitals.y, label).toBeGreaterThanOrEqual(inset.top);
  expect(vitals.y, label).toBeLessThanOrEqual(inset.top + 16);
  expect(vitals.x + vitals.w / 2, label).toBeLessThan(width / 2);
  expect(target.y, label).toBeGreaterThanOrEqual(vitals.y + vitals.h);
  expect(target.y, label).toBeLessThanOrEqual(vitals.y + vitals.h + 16);
  expect(Math.abs(target.x - vitals.x), label).toBeLessThanOrEqual(4);
  const below = pet.y >= target.y + target.h && pet.x <= target.x + 8;
  const beside = pet.x >= target.x + target.w && pet.y <= target.y + 8;
  expect(below || beside, `${label} pet`).toBe(true);
  expect(pad.x, label).toBeLessThanOrEqual(inset.left + 16);
  expect(pad.y + pad.h, label).toBeGreaterThanOrEqual(height - inset.bottom - 16);
  expect(pad.x + pad.w / 2, label).toBeLessThan(width * 0.45);
  for (const hot of [bar, other]) {
    expect(hot.x + hot.w, label).toBeGreaterThanOrEqual(width - inset.right - 16);
    expect(hot.y + hot.h, label).toBeGreaterThanOrEqual(height - inset.bottom - 16);
    expect(hot.x + hot.w / 2, label).toBeGreaterThan(width * 0.5);
  }
}

type HudBoxOf = { x: number; y: number; w: number; h: number };

describe('layout buckets and snapping', () => {
  it('keeps an old portrait and wide file and prefers a bucket once one is saved', () => {
    const old = parseHudLayout(JSON.stringify({ v: 1, locked: true, portrait: { vitals: { x: 12, y: 40 } }, wide: { pad: { x: 4, y: 9 } }, sheets: {} }));
    expect(old.portrait.vitals).toEqual({ x: 12, y: 40 });
    expect(layoutBucket(390, 844)).toBe('phone-portrait');
    expect(layoutBucket(844, 390)).toBe('phone-landscape');
    expect(layoutBucket(1024, 1366)).toBe('tablet-portrait');
    expect(layoutBucket(1366, 1024)).toBe('tablet-landscape');
    expect(layoutBucket(1440, 900)).toBe('desktop');
    expect(hudSpotFor(old, 'vitals', 390, 844)).toEqual({ x: 12, y: 40 });
    expect(hudSpotFor(old, 'pad', 844, 390)).toEqual({ x: 4, y: 9 });
    expect(hudSpotFor(old, 'pad', 1440, 900)).toBeUndefined();
    expect(hudSpotFor(old, 'vitals', 1024, 1366)).toBeUndefined();
    old.buckets = { 'phone-portrait': { vitals: { x: 30, y: 50 } } };
    expect(hudSpotFor(old, 'vitals', 390, 844)).toEqual({ x: 30, y: 50 });
    expect(hudSpotFor(old, 'vitals', 1024, 1366)).toBeUndefined();
  });

  it('snaps a window flush to a neighbor and leaves a far window alone', () => {
    const neighbor = { x: 100, y: 80, w: 120, h: 60 };
    const close = snapHudBox({ x: 100 + 120 + 6, y: 80, w: 80, h: 40 }, [neighbor], 800, 600);
    expect(close.x).toBe(220);
    expect(close.y).toBe(80);
    const far = snapHudBox({ x: 400, y: 300, w: 80, h: 40 }, [neighbor], 800, 600);
    expect(far.x).toBe(400);
    expect(far.y).toBe(300);
    expect(SNAP_PX).toBeGreaterThan(6);
  });

  it('keeps phone defaults on the rim across the recent smartphone matrix', () => {
    const screens: Array<[number, number]> = [
      [320, 740],
      [360, 780],
      [375, 667],
      [375, 812],
      [390, 844],
      [393, 852],
      [402, 874],
      [430, 932],
      [440, 956],
      [667, 375],
      [844, 390],
      [852, 393],
      [932, 430],
      [712, 780],
      [768, 840],
      [840, 768],
      [900, 800],
      [1280, 800],
    ];
    for (const [width, height] of screens) {
      const mode: HudMode = width / height > 0.92 ? 'wide' : 'portrait';
      const hotbar = defaultHotbarStyle(width, height);
      const hidden: HudId = hotbar === 'arc' ? 'hotbar-a' : 'hotbar-b';
      const boxes = Object.fromEntries(HUD_IDS.map((id) => [id, defaultHudBox(id, mode, width, height, undefined, { hotbar })])) as Record<HudId, HudBoxOf>;
      const visible = HUD_IDS.filter((id) => id !== hidden && id !== 'pet' && id !== 'dps' && id !== 'help');
      for (const id of visible) {
        const box = boxes[id];
        expect(box.x, `${width}x${height} ${id} x`).toBeGreaterThanOrEqual(0);
        expect(box.y, `${width}x${height} ${id} y`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w, `${width}x${height} ${id} right`).toBeLessThanOrEqual(width);
        expect(box.y + box.h, `${width}x${height} ${id} bottom`).toBeLessThanOrEqual(height);
      }
      for (let i = 0; i < visible.length; i += 1) {
        for (let j = i + 1; j < visible.length; j += 1) {
          expect(windowsOverlap(boxes[visible[i]], boxes[visible[j]]), `${width}x${height} ${visible[i]} overlaps ${visible[j]}`).toBe(false);
        }
      }
      const play = { x: width * 0.36, y: height * 0.36, w: width * 0.28, h: height * 0.28 };
      for (const id of ['menu', 'maps', 'sit', 'util', 'log'] as const) {
        const box = boxes[id];
        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const centerInside = cx >= play.x && cx <= play.x + play.w && cy >= play.y && cy <= play.y + play.h;
        expect(centerInside, `${width}x${height} ${id} center sits in the playfield`).toBe(false);
      }
    }
  });

  it('scales a customized phone layout when the same orientation changes size', () => {
    const file = defaultHudLayout();
    file.buckets = { 'phone-portrait': { menu: { x: 280, y: 120, w: 88, h: 52 } } };
    file.bucketViews = { 'phone-portrait': { w: 390, h: 844 } };
    const scaled = hudSpotFor(file, 'menu', 360, 780);
    expect(scaled?.x).toBe(Math.round(280 * (360 / 390)));
    expect(scaled?.y).toBe(Math.round(120 * (780 / 844)));
    expect(hudSpotFor(file, 'menu', 844, 390)).toBeUndefined();
  });

  it('stretches a phone layout saved on a narrower screen onto the live right edge', () => {
    const file = defaultHudLayout();
    file.portrait = {
      menu: { x: 236, y: 104, w: 88, h: 52 },
      maps: { x: 330, y: 105, w: 52, h: 148 },
      'hotbar-b': { x: 172, y: 652, w: 210, h: 184 },
    };
    const inferred = inferSavedView(file.portrait);
    expect(inferred?.w).toBe(390);
    const maps = hudSpotFor(file, 'maps', 500, 750);
    const hot = hudSpotFor(file, 'hotbar-b', 500, 900);
    expect(maps).toBeTruthy();
    expect((maps!.x + (maps!.w ?? 52))).toBeGreaterThanOrEqual(500 - 16);
    expect(hot).toBeTruthy();
    expect(hot!.x + (hot!.w ?? 210)).toBeGreaterThanOrEqual(500 - 16);
    expect(layoutBucket(540, 810)).toBe('phone-portrait');
    expect(layoutBucket(640, 960)).toBe('phone-portrait');
    expect(layoutBucket(650, 980)).toBe('tablet-portrait');
    const wideMaps = hudSpotFor(file, 'maps', 540, 810);
    expect(wideMaps).toBeTruthy();
    expect(wideMaps!.x + (wideMaps!.w ?? 52)).toBeGreaterThanOrEqual(540 - 16);
  });

  it('keeps the default quest tracker off the lock and help column on phones', () => {
    for (const [width, height] of [
      [320, 700],
      [340, 760],
      [375, 667],
      [844, 390],
    ] as const) {
      const mode = width > height ? 'wide' : 'portrait';
      const tracker = defaultHudBox('tracker', mode, width, height);
      const chrome = hudChromeBox(width, height);
      const menu = defaultHudBox('menu', mode, width, height);
      const list = { x: tracker.x, y: tracker.y + tracker.h + 4, w: tracker.w, h: 76 };
      expect(windowsOverlap(tracker, chrome), `${width}x${height} bar`).toBe(false);
      expect(windowsOverlap(list, chrome), `${width}x${height} list`).toBe(false);
      expect(windowsOverlap(tracker, menu), `${width}x${height} bar menu`).toBe(false);
      expect(windowsOverlap(list, menu), `${width}x${height} list menu`).toBe(false);
      expect(tracker.w, `${width}x${height}`).toBeGreaterThanOrEqual(120);
      expect(tracker.h, `${width}x${height}`).toBe(44);
      expect(tracker.y + tracker.h, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
  });
});
