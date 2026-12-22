/**
 * Zone-map fog. Walking reveals only the chunk under the hero.
 * An owned chart clears every tile inside that chart's bounds.
 */

import { chartBox } from './discovery';
import type { GameState, MapData } from './types';

export const FOG_CHUNK = 16;

export type WalkedFog = Record<string, string>;

function chunkCols(width: number): number {
  return Math.max(1, Math.ceil(width / FOG_CHUNK));
}

function chunkRows(height: number): number {
  return Math.max(1, Math.ceil(height / FOG_CHUNK));
}

function bitCount(width: number, height: number): number {
  return chunkCols(width) * chunkRows(height);
}

function chunkId(tx: number, ty: number, width: number): number {
  const cx = Math.max(0, Math.floor(tx / FOG_CHUNK));
  const cy = Math.max(0, Math.floor(ty / FOG_CHUNK));
  return cy * chunkCols(width) + cx;
}

function decode(mask: string, bits: number): Uint8Array {
  const out = new Uint8Array(bits);
  if (!mask) return out;
  try {
    const raw = typeof atob === 'function' ? atob(mask) : Buffer.from(mask, 'base64').toString('binary');
    for (let i = 0; i < bits; i++) {
      const byte = raw.charCodeAt(Math.floor(i / 8)) || 0;
      out[i] = (byte >> (i % 8)) & 1;
    }
  } catch {
    /* bad masks stay empty */
  }
  return out;
}

function encode(bits: Uint8Array): string {
  let raw = '';
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) if (bits[i + b]) byte |= 1 << b;
    raw += String.fromCharCode(byte);
  }
  return typeof btoa === 'function' ? btoa(raw) : Buffer.from(raw, 'binary').toString('base64');
}

export function readWalked(raw: unknown): WalkedFog {
  const walked: WalkedFog = {};
  if (!raw || typeof raw !== 'object') return walked;
  for (const [zoneId, mask] of Object.entries(raw as Record<string, unknown>)) {
    if (!zoneId || typeof mask !== 'string' || !mask) continue;
    walked[zoneId] = mask;
  }
  return walked;
}

export function revealChunk(state: GameState, zoneId: string, tx: number, ty: number, width: number, height: number): boolean {
  if (!state.walked) state.walked = {};
  const bits = bitCount(width, height);
  const mask = decode(state.walked[zoneId] ?? '', bits);
  const id = chunkId(tx, ty, width);
  if (id < 0 || id >= bits || mask[id]) return false;
  mask[id] = 1;
  state.walked[zoneId] = encode(mask);
  return true;
}

export function revealAround(state: GameState, zoneId: string, x: number, y: number, width = 256, height = 256, tileWidth = 16): boolean {
  return revealChunk(state, zoneId, Math.floor(x / tileWidth), Math.floor(y / tileWidth), width, height);
}

export function recordWalk(state: GameState, map: MapData): boolean {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return false;
  return revealAround(state, map.zoneId, player.x, player.y, map.width, map.height, map.tileWidth);
}

export function chunkWalked(state: GameState, zoneId: string, tx: number, ty: number, width: number, height: number): boolean {
  const mask = state.walked?.[zoneId];
  if (!mask) return false;
  const bits = decode(mask, bitCount(width, height));
  return bits[chunkId(tx, ty, width)] === 1;
}

export function tileCharted(state: GameState, zoneId: string, tx: number, ty: number): boolean {
  if (state.gm?.on && state.gm.reveal) return true;
  for (const id of state.charts) {
    const box = chartBox(id);
    if (!box || box.zone !== zoneId) continue;
    if (tx >= box.x && ty >= box.y && tx < box.x + box.w && ty < box.y + box.h) return true;
  }
  return false;
}

export function tileClear(state: GameState, map: MapData, tx: number, ty: number): boolean {
  if (state.gm?.on && state.gm.reveal) return true;
  if (tileCharted(state, map.zoneId, tx, ty)) return true;
  return chunkWalked(state, map.zoneId, tx, ty, map.width, map.height);
}

export function hydrateWalked(input: {
  zoneId: string;
  x: number;
  y: number;
  bindZone?: string;
  bindX?: number;
  bindY?: number;
  walked?: WalkedFog;
}, map?: MapData): WalkedFog {
  const state = { walked: input.walked ? readWalked(input.walked) : {} } as GameState;
  const width = map?.width ?? 256;
  const height = map?.height ?? 256;
  const tileWidth = map?.tileWidth ?? 16;
  if (!input.walked) {
    revealAround(state, input.zoneId, input.x, input.y, width, height, tileWidth);
    const bindZone = input.bindZone || 'hoffender';
    if (typeof input.bindX === 'number' && typeof input.bindY === 'number') {
      revealAround(state, bindZone, input.bindX, input.bindY, 256, 256, 16);
    }
  } else {
    revealAround(state, input.zoneId, input.x, input.y, width, height, tileWidth);
  }
  return state.walked ?? {};
}
