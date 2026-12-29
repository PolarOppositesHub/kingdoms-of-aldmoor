/**
 * Round live minimap. Drawn from walked tiles around the hero.
 * Breach markers show while a siege is open.
 */

import { tileColor } from '../sim/mapColors';
import { tileClear } from '../sim/fog';
import { tileOf } from '../sim/map';
import type { GameState, MapData } from '../sim/types';

export function paintMinimap(canvas: HTMLCanvasElement, state: GameState, map: MapData): void {
  const size = Math.max(64, Math.round(canvas.clientWidth || 72));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#1a140e';
  ctx.fillRect(0, 0, size, size);
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) {
    ctx.restore();
    return;
  }
  const here = tileOf(map, player.x, player.y);
  const radius = 14;
  const scale = size / (radius * 2);
  for (let ty = here.ty - radius; ty <= here.ty + radius; ty++) {
    for (let tx = here.tx - radius; tx <= here.tx + radius; tx++) {
      const x = size / 2 + (tx - here.tx) * scale;
      const y = size / 2 + (ty - here.ty) * scale;
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
        ctx.fillStyle = '#2a2118';
      } else if (!tileClear(state, map, tx, ty) && !(state.gm?.on && state.gm.reveal)) {
        ctx.fillStyle = '#3a2e22';
      } else {
        ctx.fillStyle = tileColor(map.ground[ty * map.width + tx] ?? 0);
      }
      ctx.fillRect(x, y, Math.ceil(scale), Math.ceil(scale));
    }
  }
  if (state.siege?.active && state.siege.zoneId === map.zoneId) {
    const mark = tileOf(map, state.siege.breachX, state.siege.breachY);
    const bx = size / 2 + (mark.tx - here.tx) * scale;
    const by = size / 2 + (mark.ty - here.ty) * scale;
    ctx.fillStyle = '#e24a32';
    ctx.beginPath();
    ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ff3355';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#c4923a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  ctx.stroke();
}
