import { expect } from 'vitest';

export interface ViewDump {
  zoom: number;
  chosen: number | null;
  scrollX: number;
  scrollY: number;
  camW: number;
  camH: number;
  scaleW: number;
  scaleH: number;
  heroX: number;
  heroY: number;
  heroScreenX: number;
  heroScreenY: number;
  mapW: number;
  mapH: number;
  zoneId: string;
  place?: string;
}

function screenOf(world: number, scroll: number, cam: number, zoom: number): number {
  const display = cam / zoom;
  const origin = scroll + cam / 2 - display / 2;
  return (world - origin) * zoom;
}

export function expectFramed(view: ViewDump, label: string): void {
  expect(view.camW, `${label} camW`).toBe(view.scaleW);
  expect(view.camH, `${label} camH`).toBe(view.scaleH);
  const left = screenOf(0, view.scrollX, view.camW, view.zoom);
  const right = screenOf(view.mapW, view.scrollX, view.camW, view.zoom);
  const top = screenOf(0, view.scrollY, view.camH, view.zoom);
  const bottom = screenOf(view.mapH, view.scrollY, view.camH, view.zoom);
  const displayW = view.camW / view.zoom;
  const displayH = view.camH / view.zoom;
  const axis = (start: number, end: number, cam: number, map: number, display: number, axisLabel: string) => {
    if (map <= display + 0.5) {
      expect(start, `${label} ${axisLabel} fitted`).toBeGreaterThan(-3);
      expect(end, `${label} ${axisLabel} fitted`).toBeLessThan(cam + 3);
      expect(Math.abs((start + end) / 2 - cam / 2), `${label} ${axisLabel} room center`).toBeLessThan(8);
      expect(Math.abs(start - (cam - end)), `${label} ${axisLabel} even void`).toBeLessThan(8);
    } else {
      expect(start, `${label} ${axisLabel} covers`).toBeLessThanOrEqual(4);
      expect(end, `${label} ${axisLabel} covers`).toBeGreaterThanOrEqual(cam - 4);
    }
  };
  axis(left, right, view.camW, view.mapW, displayW, 'x');
  axis(top, bottom, view.camH, view.mapH, displayH, 'y');
  expect(view.heroScreenX, `${label} hero x`).toBeGreaterThan(-12);
  expect(view.heroScreenY, `${label} hero y`).toBeGreaterThan(-12);
  expect(view.heroScreenX, `${label} hero x`).toBeLessThan(view.camW + 12);
  expect(view.heroScreenY, `${label} hero y`).toBeLessThan(view.camH + 12);
}

export function expectHeroCentered(view: ViewDump, label: string): void {
  const displayW = view.camW / view.zoom;
  const displayH = view.camH / view.zoom;
  if (view.mapW > displayW + 0.5) {
    const pad = Math.min(view.heroX, view.mapW - view.heroX) * view.zoom;
    if (pad > view.camW / 2 + 4) expect(Math.abs(view.heroScreenX - view.camW / 2), `${label} hero center x`).toBeLessThan(10);
  }
  if (view.mapH > displayH + 0.5) {
    const pad = Math.min(view.heroY, view.mapH - view.heroY) * view.zoom;
    if (pad > view.camH / 2 + 4) expect(Math.abs(view.heroScreenY - view.camH / 2), `${label} hero center y`).toBeLessThan(10);
  }
}
