import { describe, expect, it } from 'vitest';
import { clampZoomForView, clearRect, defaultZoom, followScroll, interiorZoom, isTightRoom, preferStoredZoom, screenOf, zoomBand, zoomForPlace, type Rect } from './camera';
import { parseZoomRecord, readCameraZoom, serializeZoomRecord, writeCameraZoom, type ZoomStore } from './zoomStore';

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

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

describe('interior camera', () => {
  const roomW = 224;
  const roomH = 176;
  const corners = [
    [32, 32],
    [roomW - 32, 32],
    [32, roomH - 32],
    [roomW - 32, roomH - 32],
  ];
  const views = [
    { name: 'ipad portrait', w: 1024, h: 1366 },
    { name: 'ipad landscape map', w: 926, h: 1024 },
    { name: 'phone', w: 390, h: 844 },
    { name: 'small phone', w: 375, h: 667 },
  ];

  it('centers a tight room in the open play area at every owner size', () => {
    for (const view of views) {
      const blocks = hudBlocks(view.w, view.h);
      const clear = clearRect(view.w, view.h, blocks);
      const zoom = interiorZoom(roomW, roomH, clear);
      for (const [heroX, heroY] of corners) {
        const scroll = followScroll({
          heroX,
          heroY,
          mapW: roomW,
          mapH: roomH,
          viewW: view.w,
          viewH: view.h,
          zoom,
          clear,
        });
        const hero = {
          x: screenOf(heroX, scroll.scrollX, view.w, zoom) - 14,
          y: screenOf(heroY, scroll.scrollY, view.h, zoom) - 42,
          w: 28,
          h: 44,
        };
        for (const block of blocks) {
          expect(overlaps(hero, block), `${view.name} hero under hud at ${heroX},${heroY}`).toBe(false);
        }
        expect(hero.x).toBeGreaterThan(-2);
        expect(hero.y).toBeGreaterThan(-2);
        expect(hero.x + hero.w).toBeLessThan(view.w + 2);
        expect(hero.y + hero.h).toBeLessThan(view.h + 2);
      }
      const scroll = followScroll({
        heroX: 40,
        heroY: 40,
        mapW: roomW,
        mapH: roomH,
        viewW: view.w,
        viewH: view.h,
        zoom,
        clear,
      });
      const midX = screenOf(roomW / 2, scroll.scrollX, view.w, zoom);
      const midY = screenOf(roomH / 2, scroll.scrollY, view.h, zoom);
      expect(Math.abs(midX - (clear.x + clear.w / 2)), view.name).toBeLessThan(10);
      expect(Math.abs(midY - (clear.y + clear.h / 2)), view.name).toBeLessThan(10);
    }
  });

  it('follows the hero inside a map larger than the view', () => {
    const zoom = 4;
    const clear = { x: 0, y: 80, w: 390, h: 360 };
    const scroll = followScroll({ heroX: 200, heroY: 240, mapW: 4000, mapH: 4000, viewW: 390, viewH: 512, zoom, clear });
    const left = screenOf(0, scroll.scrollX, 390, zoom);
    const heroX = screenOf(200, scroll.scrollX, 390, zoom);
    const heroY = screenOf(240, scroll.scrollY, 512, zoom);
    expect(left).toBeLessThanOrEqual(1);
    expect(heroX).toBeGreaterThan(0);
    expect(heroX).toBeLessThan(390);
    expect(heroY).toBeGreaterThan(0);
    expect(heroY).toBeLessThan(512);
    expect(isTightRoom(4000, 4000)).toBe(false);
    expect(isTightRoom(224, 176)).toBe(true);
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

  it('centers the hero in an interior at a zoom saved on a wider screen', () => {
    const savedOnDesktop = 5;
    const views = [
      [320, 700],
      [340, 760],
      [375, 667],
      [390, 844],
      [844, 390],
      [1024, 1366],
      [1366, 1024],
      [1440, 900],
    ];
    const heroX = 40;
    const heroY = 130;
    for (const [viewW, viewH] of views) {
      const clear = clearRect(viewW, viewH, hudBlocks(viewW, viewH));
      const zoom = zoomForPlace(savedOnDesktop, { mapW: room.mapW, mapH: room.mapH, viewW, viewH, clear });
      const scroll = followScroll({
        heroX,
        heroY,
        mapW: room.mapW,
        mapH: room.mapH,
        viewW,
        viewH,
        zoom,
        clear,
      });
      const sx = screenOf(heroX, scroll.scrollX, viewW, zoom);
      const sy = screenOf(heroY, scroll.scrollY, viewH, zoom);
      const displayW = viewW / zoom;
      const displayH = viewH / zoom;
      const fits = room.mapW <= displayW + 0.5 && room.mapH <= displayH + 0.5;
      const label = `${viewW}x${viewH}`;
      if (!fits) {
        expect(Math.abs(sx - (clear.x + clear.w / 2)), label).toBeLessThan(12);
        expect(Math.abs(sy - (clear.y + clear.h / 2)), label).toBeLessThan(12);
      } else {
        const midX = screenOf(room.mapW / 2, scroll.scrollX, viewW, zoom);
        const midY = screenOf(room.mapH / 2, scroll.scrollY, viewH, zoom);
        expect(Math.abs(midX - (clear.x + clear.w / 2)), label).toBeLessThan(12);
        expect(Math.abs(midY - (clear.y + clear.h / 2)), label).toBeLessThan(12);
      }
      expect(sx, label).toBeGreaterThan(-8);
      expect(sy, label).toBeGreaterThan(-8);
      expect(sx, label).toBeLessThan(viewW + 8);
      expect(sy, label).toBeLessThan(viewH + 8);
    }
  });

  it('uses the room fit and the outdoor default until the player chooses a zoom', () => {
    const clear = clearRect(phone.viewW, phone.viewH, hudBlocks(phone.viewW, phone.viewH));
    expect(zoomForPlace(null, { ...phone, ...room, clear })).toBe(interiorZoom(room.mapW, room.mapH, clear));
    expect(zoomForPlace(null, { ...phone, ...town, clear })).toBe(defaultZoom(phone.viewW, phone.viewH));
  });
});
