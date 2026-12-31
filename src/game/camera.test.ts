import { describe, expect, it } from 'vitest';
import { clampZoomForView, clearRect, defaultZoom, followScroll, interiorFrame, interiorZoom, isTightRoom, preferStoredZoom, screenOf, viewRect, zoomBand, zoomForPlace, type Rect } from './camera';
import { parseZoomRecord, readCameraZoom, serializeZoomRecord, writeCameraZoom, type ZoomStore } from './zoomStore';

/** HUD stacks used at the four sizes the owner plays. Portrait windows overlay the map. */
function hudBlocks(viewW: number, viewH: number): Rect[] {
  const wide = viewW / viewH > 0.92 && viewW > viewH;
  if (wide) return [];
  const compact = viewH <= 760 || viewW <= 384;
  const roomy = viewW >= 414 && viewH >= 900;
  if (roomy) {
    return [
      { x: 64, y: 48, w: 280, h: 120 },
      { x: 8, y: 176, w: 280, h: 96 },
      { x: 8, y: 278, w: 300, h: 36 },
      { x: 352, y: 48, w: 220, h: 76 },
      { x: 8, y: viewH - 140, w: 128, h: 128 },
      { x: 152, y: viewH - 104, w: viewW - 168, h: 96 },
    ];
  }
  if (compact) {
    return [
      { x: 56, y: 44, w: Math.min(210, viewW - 64), h: 112 },
      { x: 8, y: 162, w: Math.min(210, viewW - 16), h: 92 },
      { x: 8, y: 258, w: Math.min(210, viewW - 16), h: 48 },
      { x: 8, y: viewH - 118, w: 100, h: 100 },
      { x: 120, y: viewH - 92, w: viewW - 136, h: 84 },
    ];
  }
  return [
    { x: 58, y: 50, w: 236, h: 112 },
    { x: 8, y: 174, w: 236, h: 89 },
    { x: 8, y: 286, w: Math.min(250, viewW - 16), h: 48 },
    { x: 8, y: viewH - 132, w: 118, h: 118 },
    { x: 140, y: viewH - 98, w: viewW - 156, h: 90 },
  ];
}

const FRAME_VIEWS = [
  { name: 'narrow phone', w: 320, h: 700 },
  { name: 'phone portrait', w: 390, h: 844 },
  { name: 'phone landscape', w: 844, h: 390 },
  { name: 'ipad portrait', w: 1024, h: 1366 },
  { name: 'ipad landscape', w: 1366, h: 1024 },
  { name: 'desktop', w: 1280, h: 800 },
] as const;

function frameOf(mapW: number, mapH: number, viewW: number, viewH: number, zoom: number, heroX: number, heroY: number) {
  const clear = viewRect(viewW, viewH);
  const scroll = followScroll({ heroX, heroY, mapW, mapH, viewW, viewH, zoom, clear });
  return {
    scroll,
    left: screenOf(0, scroll.scrollX, viewW, zoom),
    right: screenOf(mapW, scroll.scrollX, viewW, zoom),
    top: screenOf(0, scroll.scrollY, viewH, zoom),
    bottom: screenOf(mapH, scroll.scrollY, viewH, zoom),
    heroX: screenOf(heroX, scroll.scrollX, viewW, zoom),
    heroY: screenOf(heroY, scroll.scrollY, viewH, zoom),
    midX: screenOf(mapW / 2, scroll.scrollX, viewW, zoom),
    midY: screenOf(mapH / 2, scroll.scrollY, viewH, zoom),
  };
}

function expectNoVoidClip(label: string, start: number, end: number, view: number, map: number, display: number) {
  if (map <= display + 0.5) {
    expect(start, `${label} fitted start`).toBeGreaterThan(-2);
    expect(end, `${label} fitted end`).toBeLessThan(view + 2);
    expect(Math.abs((start + end) / 2 - view / 2), `${label} fitted center`).toBeLessThan(3);
    return;
  }
  expect(start, `${label} covers start`).toBeLessThanOrEqual(3);
  expect(end, `${label} covers end`).toBeGreaterThanOrEqual(view - 3);
}

describe('interior camera', () => {
  const roomW = 224;
  const roomH = 192;
  const houseH = 176;
  const corners = [
    [32, 32],
    [roomW - 32, 32],
    [32, roomH - 32],
    [roomW - 32, roomH - 32],
  ];

  it('centers a tight room in the view at every play size', () => {
    for (const view of FRAME_VIEWS) {
      const zoom = interiorZoom(roomW, roomH, viewRect(view.w, view.h));
      for (const [heroX, heroY] of corners) {
        const frame = frameOf(roomW, roomH, view.w, view.h, zoom, heroX, heroY);
        expect(frame.heroX, `${view.name} hero x`).toBeGreaterThan(-2);
        expect(frame.heroY, `${view.name} hero y`).toBeGreaterThan(-2);
        expect(frame.heroX, `${view.name} hero x`).toBeLessThan(view.w + 2);
        expect(frame.heroY, `${view.name} hero y`).toBeLessThan(view.h + 2);
      }
      const frame = frameOf(roomW, roomH, view.w, view.h, zoom, 120, 158);
      expect(Math.abs(frame.midX - view.w / 2), view.name).toBeLessThan(3);
      expect(Math.abs(frame.midY - view.h / 2), view.name).toBeLessThan(3);
      expect(Math.abs(frame.left - (view.w - frame.right)), `${view.name} side void`).toBeLessThan(3);
    }
  });

  it('follows the hero inside a map larger than the view', () => {
    const zoom = 4;
    const clear = viewRect(390, 512);
    const scroll = followScroll({ heroX: 200, heroY: 240, mapW: 4000, mapH: 4000, viewW: 390, viewH: 512, zoom, clear });
    const left = screenOf(0, scroll.scrollX, 390, zoom);
    const heroX = screenOf(200, scroll.scrollX, 390, zoom);
    const heroY = screenOf(240, scroll.scrollY, 512, zoom);
    expect(left).toBeLessThanOrEqual(1);
    expect(heroX).toBeGreaterThan(0);
    expect(heroX).toBeLessThan(390);
    expect(heroY).toBeGreaterThan(0);
    expect(heroY).toBeLessThan(512);
    expect(Math.abs(heroX - 195), 'hero stays centered outdoors').toBeLessThan(3);
    expect(Math.abs(heroY - 256), 'hero stays centered outdoors').toBeLessThan(3);
    expect(isTightRoom(4000, 4000)).toBe(false);
    expect(isTightRoom(224, 176)).toBe(true);
  });

  it('follows and clamps The Needle Shop on each axis that overflows the view', () => {
    const spots = [
      [120, 158],
      [32, 32],
      [192, 32],
      [32, 160],
      [192, 160],
    ] as const;
    for (const view of FRAME_VIEWS) {
      for (const zoom of [defaultZoom(view.w, view.h), 5, 1.75, zoomForPlace(null, { mapW: roomW, mapH: roomH, viewW: view.w, viewH: view.h, clear: viewRect(view.w, view.h) })]) {
        for (const [heroX, heroY] of spots) {
          const frame = frameOf(roomW, roomH, view.w, view.h, zoom, heroX, heroY);
          const displayW = view.w / zoom;
          const displayH = view.h / zoom;
          const label = `${view.name} z${zoom} ${heroX},${heroY}`;
          expectNoVoidClip(`${label} x`, frame.left, frame.right, view.w, roomW, displayW);
          expectNoVoidClip(`${label} y`, frame.top, frame.bottom, view.h, roomH, displayH);
          expect(frame.heroX, `${label} hero on screen`).toBeGreaterThan(-8);
          expect(frame.heroY, `${label} hero on screen`).toBeGreaterThan(-8);
          expect(frame.heroX, `${label} hero on screen`).toBeLessThan(view.w + 8);
          expect(frame.heroY, `${label} hero on screen`).toBeLessThan(view.h + 8);
          if (roomW > displayW + 0.5) {
            const roomPad = Math.min(heroX, roomW - heroX) * zoom;
            if (roomPad > view.w / 2 + 2) expect(Math.abs(frame.heroX - view.w / 2), `${label} follow x`).toBeLessThan(3);
          } else {
            expect(Math.abs(frame.midX - view.w / 2), `${label} room x`).toBeLessThan(3);
          }
          if (roomH > displayH + 0.5) {
            const roomPad = Math.min(heroY, roomH - heroY) * zoom;
            if (roomPad > view.h / 2 + 2) expect(Math.abs(frame.heroY - view.h / 2), `${label} follow y`).toBeLessThan(3);
          } else {
            expect(Math.abs(frame.midY - view.h / 2), `${label} room y`).toBeLessThan(3);
          }
        }
      }
    }
  });

  it('snaps a zone change to the new map instead of keeping the old scroll', () => {
    const viewW = 390;
    const viewH = 844;
    const zoom = 3.5;
    const outdoor = followScroll({ heroX: 1592, heroY: 2190, mapW: 4096, mapH: 4096, viewW, viewH, zoom, clear: viewRect(viewW, viewH) });
    const indoor = followScroll({ heroX: 120, heroY: 158, mapW: roomW, mapH: roomH, viewW, viewH, zoom, clear: viewRect(viewW, viewH) });
    expect(outdoor.scrollX).toBeGreaterThan(1000);
    expect(indoor.scrollX).toBeLessThan(0);
    const again = followScroll({ heroX: 120, heroY: 158, mapW: roomW, mapH: roomH, viewW, viewH, zoom, clear: viewRect(viewW, viewH) });
    expect(again).toEqual(indoor);
    const house = frameOf(224, houseH, viewW, viewH, zoom, 120, 126);
    expectNoVoidClip('house x', house.left, house.right, viewW, 224, viewW / zoom);
    expectNoVoidClip('house y', house.top, house.bottom, viewH, houseH, viewH / zoom);
  });

  it('starts halfway between the minimum and maximum zoom', () => {
    for (const [w, h] of [
      [390, 844],
      [375, 667],
      [844, 390],
      [1024, 1366],
      [1440, 900],
    ] as const) {
      const band = zoomBand(w, h);
      const mid = Math.round(((band.min + band.max) / 2) * 4) / 4;
      expect(defaultZoom(w, h)).toBe(Math.min(band.max, Math.max(band.min, mid)));
    }
  });

  it('puts the open area below a top-left window stack', () => {
    const blocks = [{ x: 0, y: 0, w: 300, h: 280 }];
    const clear = clearRect(1024, 1366, blocks);
    expect(clear.y).toBeGreaterThan(200);
    expect(clear.w).toBeGreaterThan(700);
  });
});

function memoryStore(): ZoomStore {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('camera zoom persistence', () => {
  const phone = { viewW: 390, viewH: 844 };
  const room = { mapW: 224, mapH: 176 };
  const town = { mapW: 4800, mapH: 4800 };
  const wilds = { mapW: 3600, mapH: 3200 };

  it('keeps a chosen zoom across a zone, an interior, and a reload', () => {
    const chosen = 4.25;
    const clear = clearRect(phone.viewW, phone.viewH, hudBlocks(phone.viewW, phone.viewH));
    const at = (mapW: number, mapH: number) => zoomForPlace(chosen, { ...phone, mapW, mapH, clear });
    expect(at(town.mapW, town.mapH)).toBe(chosen);
    expect(at(wilds.mapW, wilds.mapH)).toBe(chosen);
    expect(at(room.mapW, room.mapH)).toBe(chosen);
    expect(isTightRoom(room.mapW, room.mapH)).toBe(true);
    expect(isTightRoom(wilds.mapW, wilds.mapH)).toBe(false);

    const slot = 'hero-1';
    const stored = serializeZoomRecord(chosen, slot);
    const record = parseZoomRecord(stored);
    expect(record).toEqual({ zoom: chosen, slotId: slot });
    const reloaded = preferStoredZoom({
      characterZoom: 3,
      deviceZoom: record?.zoom ?? null,
      deviceSlotId: record?.slotId ?? null,
      activeSlotId: slot,
    });
    expect(reloaded).toBe(chosen);
    expect(zoomForPlace(reloaded, { ...phone, ...room, clear })).toBe(chosen);
    expect(zoomForPlace(reloaded, { ...phone, ...town, clear })).toBe(chosen);

    expect(
      preferStoredZoom({
        characterZoom: 2.5,
        deviceZoom: chosen,
        deviceSlotId: slot,
        activeSlotId: 'hero-2',
      }),
    ).toBe(2.5);
    expect(
      preferStoredZoom({
        characterZoom: null,
        deviceZoom: chosen,
        deviceSlotId: slot,
        activeSlotId: 'hero-2',
      }),
    ).toBe(chosen);

    const disk = memoryStore();
    writeCameraZoom(chosen, slot, disk);
    expect(readCameraZoom(disk)).toEqual({ zoom: chosen, slotId: slot });
    expect(readCameraZoom(memoryStore())).toBeNull();
  });

  it('clamps a zoom saved on one screen so it stays valid on another', () => {
    const saved = 5;
    const views = [
      [320, 700],
      [340, 760],
      [375, 667],
      [390, 844],
      [844, 390],
      [1024, 1366],
      [1440, 900],
    ];
    for (const [viewW, viewH] of views) {
      expect(clampZoomForView(saved, viewW, viewH), `${viewW}x${viewH}`).toBe(5);
      expect(clampZoomForView(1.75, viewW, viewH), `${viewW}x${viewH}`).toBe(1.75);
      expect(clampZoomForView(9, viewW, viewH), `${viewW}x${viewH}`).toBe(5);
      expect(clampZoomForView(0.2, viewW, viewH), `${viewW}x${viewH}`).toBe(1.75);
    }
    expect(clampZoomForView(saved, 160, 400)).toBe(2.5);
    expect(clampZoomForView(saved, 150, 400)).toBe(2.25);
    expect(parseZoomRecord('9')).toEqual({ zoom: 5, slotId: null });
    expect(parseZoomRecord('0.1')).toEqual({ zoom: 1.75, slotId: null });
    expect(parseZoomRecord(null)).toBeNull();
    expect(parseZoomRecord('')).toBeNull();
    expect(parseZoomRecord('nope')).toBeNull();
    expect(parseZoomRecord('{"zoom":null}')).toBeNull();
    expect(parseZoomRecord('{"zoom":4.2,"slotId":"c1"}')).toEqual({ zoom: 4.25, slotId: 'c1' });
  });

  it('centers the room or the hero in an interior at a zoom saved on a wider screen', () => {
    const savedOnDesktop = 5;
    const views = [
      [320, 700],
      [340, 760],
      [375, 667],
      [390, 844],
      [844, 390],
      [1024, 1366],
      [1366, 1024],
      [1280, 800],
      [1440, 900],
    ];
    const heroX = 40;
    const heroY = 130;
    for (const [viewW, viewH] of views) {
      const clear = viewRect(viewW, viewH);
      const zoom = zoomForPlace(savedOnDesktop, { mapW: room.mapW, mapH: room.mapH, viewW, viewH, clear });
      const frame = frameOf(room.mapW, room.mapH, viewW, viewH, zoom, heroX, heroY);
      const displayW = viewW / zoom;
      const displayH = viewH / zoom;
      const label = `${viewW}x${viewH}`;
      expectNoVoidClip(`${label} x`, frame.left, frame.right, viewW, room.mapW, displayW);
      expectNoVoidClip(`${label} y`, frame.top, frame.bottom, viewH, room.mapH, displayH);
      expect(frame.heroX, label).toBeGreaterThan(-8);
      expect(frame.heroY, label).toBeGreaterThan(-8);
      expect(frame.heroX, label).toBeLessThan(viewW + 8);
      expect(frame.heroY, label).toBeLessThan(viewH + 8);
    }
  });

  it('keeps the outdoor hero in the middle of every play size', () => {
    for (const view of FRAME_VIEWS) {
      const zoom = defaultZoom(view.w, view.h);
      const frame = frameOf(4096, 4096, view.w, view.h, zoom, 1592, 2190);
      expect(Math.abs(frame.heroX - view.w / 2), `${view.name} outdoor x`).toBeLessThan(3);
      expect(Math.abs(frame.heroY - view.h / 2), `${view.name} outdoor y`).toBeLessThan(3);
    }
  });

  it('uses the room fit and the outdoor default until the player chooses a zoom', () => {
    const clear = clearRect(phone.viewW, phone.viewH, hudBlocks(phone.viewW, phone.viewH));
    expect(zoomForPlace(null, { ...phone, ...room, clear })).toBe(interiorZoom(room.mapW, room.mapH, interiorFrame(phone.viewW, phone.viewH)));
    expect(zoomForPlace(null, { viewW: 375, viewH: 667, ...room, clear })).toBe(interiorZoom(room.mapW, room.mapH, interiorFrame(375, 667), 1));
    expect(interiorFrame(844, 390).h).toBeLessThan(390);
    expect(interiorFrame(768, 840).w).toBeLessThan(768);
    expect(interiorFrame(390, 844)).toEqual(viewRect(390, 844));
    expect(interiorFrame(375, 667).y).toBeGreaterThan(200);
    expect(zoomForPlace(null, { ...phone, ...town, clear })).toBe(defaultZoom(phone.viewW, phone.viewH));
  });
});
