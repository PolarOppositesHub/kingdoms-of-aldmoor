/**
 * Maps sheet: Zone View, World Map, and the discovered-place switcher.
 * View, zoom, and folds stay in this session and are not saved.
 */

import type { GameApi } from '../game/api';
import { EASY_MODE_KEY, readPlayToggle, reduceMotion } from '../game/playSettings';
import { tileColor } from '../sim/mapColors';
import { tileOf } from '../sim/map';
import { guideMarks } from '../sim/prologue';
import { isSeaDoor } from '../sim/sea';
import { tileClear } from '../sim/fog';
import {
  chartBox,
  chartedOnly,
  chartsInZone,
  discoveredIds,
  isInteriorZone,
  liveHeader,
  parentBreadcrumb,
  parentChartId,
  placeIdAt,
  placeZoneLabel,
  recordVisit,
  worldMarkerPlace,
} from '../sim/discovery';
import { formatPlace, regionName } from '../sim/places';
import {
  debugWorldMap,
  discoveredZones,
  nodeLook,
  selectorCharts,
  visibleLandLinks,
  visibleSeaLinks,
  WORLD_CONTINENTS,
  WORLD_MAP_GROUPS,
  WORLD_MAP_SIZE,
  WORLD_REGIONS,
  worldNode,
  worldNodes,
} from '../sim/worldMap';
import type { GameState, MapData } from '../sim/types';

export interface MapsSession {
  view: 'zone' | 'world';
  zoneId: string;
  chartId: string | null;
  fromWorld: boolean;
  zoom: number;
  panX: number;
  panY: number;
  worldZoom: number;
  worldPanX: number;
  worldPanY: number;
  selectorOpen: boolean;
  search: string;
  folds: Record<string, boolean>;
  chooser: string[] | null;
  opened: boolean;
}

const HIT = 44;

let session: MapsSession = freshSession();
let boundHost: HTMLElement | null = null;
let drag: { x: number; y: number; panX: number; panY: number; moved: boolean } | null = null;
let pinch: { dist: number; zoom: number } | null = null;
let lastTap = 0;

function freshSession(): MapsSession {
  return {
    view: 'zone',
    zoneId: '',
    chartId: null,
    fromWorld: false,
    zoom: 1,
    panX: 0,
    panY: 0,
    worldZoom: 1,
    worldPanX: 0,
    worldPanY: 0,
    selectorOpen: false,
    search: '',
    folds: {},
    chooser: null,
    opened: false,
  };
}

export function mapsSession(): MapsSession {
  return session;
}

export function mapsSessionStamp(): string {
  return `${session.view}|${session.zoneId}|${session.chartId ?? ''}|${session.fromWorld ? 1 : 0}|${session.zoom.toFixed(2)}|${Math.round(session.panX)}|${Math.round(session.panY)}|${session.worldZoom.toFixed(2)}|${Math.round(session.worldPanX)}|${Math.round(session.worldPanY)}|${session.selectorOpen ? 1 : 0}|${session.search}|${session.chooser?.join(',') ?? ''}|${readPlayToggle(EASY_MODE_KEY) ? 1 : 0}`;
}

export function resetMapsSession(state: GameState, api: GameApi): void {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const map = api.zones[state.zoneId] ?? api.map;
  const tx = player ? Math.floor(player.x / map.tileWidth) : 0;
  const ty = player ? Math.floor(player.y / map.tileWidth) : 0;
  session = freshSession();
  session.opened = true;
  session.zoneId = state.zoneId;
  session.chartId = placeIdAt(state.zoneId, tx, ty);
  session.view = 'zone';
  session.zoom = 4;
  session.worldZoom = 1;
  const region = regionName(state.zoneId);
  session.folds[region] = true;
}

export function noteMapsClosed(): void {
  session.opened = false;
}

function currentMap(state: GameState, api: GameApi): MapData {
  return api.zones[session.zoneId] ?? api.zones[state.zoneId] ?? api.map;
}

function headerFor(state: GameState, api: GameApi): { title: string; sub: string } {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const live = api.zones[state.zoneId] ?? api.map;
  if (session.view === 'world') return { title: 'World Map', sub: 'Aldmoor' };
  if (session.zoneId === state.zoneId && player) {
    return liveHeader(state.zoneId, Math.floor(player.x / live.tileWidth), Math.floor(player.y / live.tileWidth), live.width, live.height);
  }
  if (session.chartId) {
    const box = chartBox(session.chartId);
    return { title: placeZoneLabel(session.chartId), sub: box ? regionName(box.zone) : 'Aldmoor' };
  }
  const map = currentMap(state, api);
  return { title: formatPlace(map.townName, regionName(map.zoneId)), sub: regionName(map.zoneId) };
}

function pinBar(): string {
  const zoneOn = session.view === 'zone';
  const worldOn = session.view === 'world';
  const back = session.view === 'zone' && session.fromWorld
    ? '<button type="button" class="maps-chip" data-maps="world">‹ World</button>'
    : '';
  return `<div class="maps-pin">
    <button type="button" class="maps-chip" data-maps="here">Here</button>
    ${back}
    <div class="maps-toggle" role="tablist" aria-label="Map view">
      <button type="button" class="maps-seg${zoneOn ? ' is-on' : ''}" data-maps="zone" aria-pressed="${zoneOn ? 'true' : 'false'}">Zone</button>
      <button type="button" class="maps-seg${worldOn ? ' is-on' : ''}" data-maps="world" aria-pressed="${worldOn ? 'true' : 'false'}">World</button>
    </div>
    <button type="button" class="maps-chip maps-list-btn" data-maps="list" aria-expanded="${session.selectorOpen ? 'true' : 'false'}">Maps</button>
  </div>`;
}

function selectorHtml(state: GameState): string {
  const discovered = discoveredIds(state);
  const current = currentPlaceId(state);
  const query = session.search.trim().toLowerCase();
  const wide = typeof window !== 'undefined' && window.innerWidth >= 900;
  const search = `<label class="maps-search${wide ? '' : ' is-phone'}"><span>Find a place</span><input type="search" data-maps-search value="${escapeAttr(session.search)}" placeholder="Place or zone" /></label>`;
  const folds = WORLD_MAP_GROUPS.map((continent) => {
    const regions = continent.regions.map((region) => {
      const rows = region.charts.filter((id) => discovered.has(id)).filter((id) => !query || placeZoneLabel(id).toLowerCase().includes(query));
      if (!rows.length) return '';
      const open = session.folds[region.region] ?? region.region === regionName(state.zoneId);
      const body = rows.map((id) => {
        const you = id === current ? '<span class="maps-you">You</span>' : '';
        const scroll = chartedOnly(state, id) ? '<span class="maps-scroll" title="Charted">▣</span>' : '';
        return `<button type="button" class="maps-row" data-maps-place="${id}">${escapeHtml(placeZoneLabel(id))}${you}${scroll}</button>`;
      }).join('');
      return `<section class="maps-fold">
        <button type="button" class="maps-fold-toggle" data-maps-fold="${escapeAttr(region.region)}" aria-expanded="${open ? 'true' : 'false'}">${escapeHtml(region.region)}</button>
        <div class="maps-fold-body"${open ? '' : ' hidden'}>${body}</div>
      </section>`;
    }).join('');
    if (!regions.trim()) return '';
    return `<section class="maps-continent"><h3>${escapeHtml(continent.continent)}</h3>${regions}</section>`;
  }).join('');
  const close = '<button type="button" class="maps-chip maps-selector-close" data-maps="list-close">Close</button>';
  return `<aside class="maps-selector${session.selectorOpen ? ' is-open' : ''}" data-maps-selector>
    <div class="maps-selector-bar">${close}<strong>Discovered places</strong></div>
    ${search}
    <div class="maps-selector-list">${folds || '<p class="empty">No discovered places match.</p>'}</div>
  </aside>`;
}

function currentPlaceId(state: GameState): string | null {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return worldMarkerPlace(state.zoneId, 0, 0);
  return worldMarkerPlace(state.zoneId, Math.floor(player.x / 16), Math.floor(player.y / 16));
}

function currentZoneId(state: GameState): string | null {
  const chart = currentPlaceId(state);
  return chart ? chartBox(chart)?.zone ?? null : null;
}

export function mapsHtml(state: GameState, api: GameApi): string {
  if (!session.opened || !session.zoneId) resetMapsSession(state, api);
  recordVisit(state, api.zones[state.zoneId] ?? api.map, api.zones);
  const head = headerFor(state, api);
  const crumb = session.view === 'zone' ? parentBreadcrumb(session.zoneId, api.zones) : null;
  const crumbBtn = crumb
    ? `<button type="button" class="maps-crumb" data-maps="parent">${escapeHtml(crumb)}</button>`
    : '';
  const zoom = `<div class="maps-zoom">
        <button type="button" class="maps-chip" data-maps="zoom-out" aria-label="Zoom out">−</button>
        <button type="button" class="maps-chip" data-maps="zoom-in" aria-label="Zoom in">+</button>
      </div>`;
  const zero = !state.charts.length && !(state.gm?.on && state.gm.reveal)
    ? '<p class="maps-foot">Sefa Chart, Nils Reed, and Kara Holm sell charts. None of them sells every map.</p>'
    : '';
  const chooser = session.chooser?.length
    ? `<div class="maps-chooser">${session.chooser.map((id) => `<button type="button" class="maps-row" data-maps-place="${id}">${escapeHtml(placeZoneLabel(id))}</button>`).join('')}<button type="button" class="maps-chip" data-maps="chooser-close">Close</button></div>`
    : '';
  const body = `<div class="maps-shell">
    ${selectorHtml(state)}
    <div class="maps-stage">
      ${crumbBtn}
      <div class="maps-canvas-wrap">
        <canvas class="maps-canvas" data-maps-canvas width="320" height="240" aria-label="${escapeAttr(head.title)}"></canvas>
        <div class="maps-nodes" data-maps-nodes></div>
        ${zoom}
      </div>
      ${chooser}
      ${zero}
    </div>
  </div>`;
  return windowShell(head.title, head.sub, pinBar(), body);
}

function windowShell(title: string, sub: string, pin: string, body: string): string {
  return `<div class="sheet has-pin maps-sheet" data-sheet="maps">
    <header class="sheet-bar">
      <div class="sheet-titles"><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>
      <button type="button" class="sheet-x" data-action="close" aria-label="Close"><span aria-hidden="true">×</span></button>
    </header>
    <div class="sheet-pin">${pin}</div>
    <div class="sheet-body">${body}</div>
  </div>`;
}

export function paintMaps(panel: HTMLElement, state: GameState, api: GameApi): void {
  const canvas = panel.querySelector<HTMLCanvasElement>('[data-maps-canvas]');
  if (!canvas) return;
  if (session.view === 'world') paintWorld(canvas, panel, state, api);
  else paintZone(canvas, state, api);
  bindMaps(panel, state, api);
  requestAnimationFrame(() => {
    const live = panel.querySelector<HTMLCanvasElement>('[data-maps-canvas]');
    if (!live) return;
    if (session.view === 'world') paintWorld(live, panel, state, api);
    else paintZone(live, state, api);
  });
}

function paintZone(canvas: HTMLCanvasElement, state: GameState, api: GameApi): void {
  const map = currentMap(state, api);
  const wrap = canvas.parentElement;
  const cssW = Math.max(160, wrap?.clientWidth || 320);
  const cssH = Math.max(140, wrap?.clientHeight || 240);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#d7c49a';
  ctx.fillRect(0, 0, cssW, cssH);
  const fit = Math.min(cssW / Math.max(1, map.width), cssH / Math.max(1, map.height)) * 0.98;
  const scale = fit * session.zoom;
  const mapW = map.width * scale;
  const mapH = map.height * scale;
  let ox = (cssW - mapW) / 2 + session.panX;
  let oy = (cssH - mapH) / 2 + session.panY;
  const viewer = state.actors.find((actor) => actor.id === state.playerId);
  if (viewer && state.zoneId === map.zoneId && session.panX === 0 && session.panY === 0 && session.zoom > 1) {
    const here = tileOf(map, viewer.x, viewer.y);
    ox = cssW / 2 - here.tx * scale;
    oy = cssH / 2 - here.ty * scale;
  }
  if (session.chartId && session.fromWorld) {
    const box = chartBox(session.chartId);
    if (box && box.zone === map.zoneId && session.zoom === 1 && session.panX === 0 && session.panY === 0) {
      const cx = (box.x + box.w / 2) * scale;
      const cy = (box.y + box.h / 2) * scale;
      ox = cssW / 2 - cx;
      oy = cssH / 2 - cy;
    }
  }
  for (let ty = 0; ty < map.height; ty++) {
    for (let tx = 0; tx < map.width; tx++) {
      ctx.fillStyle = tileClear(state, map, tx, ty) ? tileColor(map.ground[ty * map.width + tx] ?? 0) : '#cbb892';
      ctx.fillRect(ox + tx * scale, oy + ty * scale, Math.ceil(scale), Math.ceil(scale));
    }
  }
  const revealed = state.gm?.on === true && state.gm.reveal;
  for (const id of revealed ? Object.keys(api.content.maps) : state.charts) {
    const box = chartBox(id);
    if (!box || box.zone !== map.zoneId) continue;
    ctx.strokeStyle = 'rgba(92, 58, 32, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox + box.x * scale, oy + box.y * scale, box.w * scale, box.h * scale);
  }
  const discovered = discoveredIds(state);
  for (const spawn of map.spawns) {
    const tx = spawn.x / map.tileWidth;
    const ty = spawn.y / map.tileWidth;
    if (!tileClear(state, map, Math.floor(tx), Math.floor(ty))) continue;
    const x = ox + tx * scale;
    const y = oy + ty * scale;
    if (spawn.kind === 'door' && spawn.toZone) {
      const destMap = api.zones[spawn.toZone];
      const interior = destMap ? destMap.width < 48 || isInteriorZone(spawn.toZone) : isInteriorZone(spawn.toZone);
      if (interior && !isSeaDoor(map.zoneId, spawn)) {
        ctx.fillStyle = '#5c3a26';
        ctx.fillRect(x - 3, y - 5, 6, 8);
        continue;
      }
      ctx.fillStyle = '#1c1418';
      ctx.beginPath();
      ctx.moveTo(x, y - 7);
      ctx.lineTo(x + 6, y + 4);
      ctx.lineTo(x - 6, y + 4);
      ctx.closePath();
      ctx.fill();
      const destChart = destMap && spawn.toX != null && spawn.toY != null
        ? placeIdAt(spawn.toZone, Math.floor(spawn.toX / destMap.tileWidth), Math.floor(spawn.toY / destMap.tileWidth))
        : placeIdAt(spawn.toZone, 0, 0);
      const known = destChart ? discovered.has(destChart) : false;
      const label = known && destChart ? placeZoneLabel(destChart) : 'Unexplored';
      ctx.font = '11px Tinos, serif';
      ctx.fillStyle = '#1c1418';
      ctx.fillText(label, x + 8, y + 4);
    } else if (spawn.kind === 'bind') {
      ctx.fillStyle = '#6b4e3a';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (spawn.kind === 'sign' && /dock|ferry|gate|bay|harbor|pier|quay/i.test(spawn.name)) {
      ctx.fillStyle = '#1a4d66';
      ctx.fillRect(x - 3, y - 3, 6, 6);
    }
  }
  if (readPlayToggle(EASY_MODE_KEY)) {
    for (const goal of guideMarks(state, api.map, api.zones, api.content)) {
      if (goal.zoneId !== map.zoneId) continue;
      const mark = tileOf(map, goal.x, goal.y);
      ctx.fillStyle = '#f0c56a';
      ctx.beginPath();
      ctx.arc(ox + mark.tx * scale + scale / 2, oy + mark.ty * scale + scale / 2, Math.max(3, scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (player && state.zoneId === map.zoneId) {
    const here = tileOf(map, player.x, player.y);
    const px = ox + here.tx * scale + scale / 2;
    const py = oy + here.ty * scale + scale / 2;
    const arm = Math.max(4, scale + 1);
    ctx.fillStyle = '#1c1418';
    ctx.fillRect(px - 1, py - arm - 1, 3, arm * 2 + 3);
    ctx.fillRect(px - arm - 1, py - 1, arm * 2 + 3, 3);
    ctx.fillStyle = '#ff3355';
    ctx.fillRect(px, py - arm, 1, arm * 2 + 1);
    ctx.fillRect(px - arm, py, arm * 2 + 1, 1);
  }
  canvas.dataset.ox = String(ox);
  canvas.dataset.oy = String(oy);
  canvas.dataset.scale = String(scale);
}

function worldTransform(cssW: number, cssH: number): { fit: number; ox: number; oy: number } {
  const fit = Math.min(cssW / WORLD_MAP_SIZE.width, cssH / WORLD_MAP_SIZE.height) * session.worldZoom;
  let ox = (cssW - WORLD_MAP_SIZE.width * fit) / 2 + session.worldPanX;
  let oy = (cssH - WORLD_MAP_SIZE.height * fit) / 2 + session.worldPanY;
  return { fit, ox, oy };
}

function drawCoast(ctx: CanvasRenderingContext2D, points: number[][], ox: number, oy: number, fit: number): void {
  if (points.length < 3) return;
  const pt = (i: number) => {
    const point = points[(i + points.length) % points.length];
    return { x: ox + point[0] * fit, y: oy + point[1] * fit };
  };
  ctx.beginPath();
  const start = pt(0);
  ctx.moveTo(start.x, start.y);
  for (let i = 0; i < points.length; i++) {
    const prev = pt(i - 1);
    const current = pt(i);
    const next = pt(i + 1);
    const after = pt(i + 2);
    ctx.bezierCurveTo(
      current.x + (next.x - prev.x) / 6,
      current.y + (next.y - prev.y) / 6,
      next.x - (after.x - current.x) / 6,
      next.y - (after.y - current.y) / 6,
      next.x,
      next.y,
    );
  }
  ctx.closePath();
}

function drawOcean(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
  ctx.fillStyle = '#3d5d70';
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.strokeStyle = 'rgba(214, 230, 236, 0.16)';
  ctx.lineWidth = 1;
  for (let y = 18; y < cssH; y += 28) {
    ctx.beginPath();
    for (let x = 0; x <= cssW; x += 16) {
      const wave = Math.sin((x + y) * 0.045) * 3;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();
  }
}

function drawCompass(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = '#e6c15a';
  ctx.fillStyle = '#f3eee4';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#8a4e28';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(4, 0);
  ctx.lineTo(0, 13);
  ctx.lineTo(-4, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a1c14';
  ctx.font = '10px Tinos, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -18);
  ctx.restore();
}

function drawLegend(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.font = '11px Tinos, serif';
  ctx.fillStyle = '#f3eee4';
  ctx.fillRect(x, y, 118, 52);
  ctx.strokeStyle = '#c4a574';
  ctx.strokeRect(x, y, 118, 52);
  ctx.strokeStyle = '#8a4e28';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 14);
  ctx.lineTo(x + 36, y + 14);
  ctx.stroke();
  ctx.fillStyle = '#2a1c14';
  ctx.textAlign = 'start';
  ctx.fillText('Road', x + 42, y + 18);
  ctx.strokeStyle = '#d4b15a';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(x + 8, y + 34);
  ctx.lineTo(x + 36, y + 34);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#2a1c14';
  ctx.fillText('Sea', x + 42, y + 38);
  ctx.restore();
}

function paintWorld(canvas: HTMLCanvasElement, panel: HTMLElement, state: GameState, _api: GameApi): void {
  const wrap = canvas.parentElement;
  const cssW = Math.max(160, wrap?.clientWidth || 320);
  const cssH = Math.max(140, wrap?.clientHeight || 240);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawOcean(ctx, cssW, cssH);

  let { fit, ox, oy } = worldTransform(cssW, cssH);
  const focus = currentZoneId(state);
  const focusNode = focus ? worldNode(focus) : null;
  if (focusNode && session.worldPanX === 0 && session.worldPanY === 0 && session.worldZoom > 1) {
    ox = cssW / 2 - focusNode.x * fit;
    oy = cssH / 2 - focusNode.y * fit;
  }
  const discovered = discoveredIds(state);
  const easy = readPlayToggle(EASY_MODE_KEY);
  const current = currentZoneId(state);
  const debug = debugWorldMap();
  const openZones = discoveredZones(discovered);
  if (current) openZones.add(current);

  for (const continent of WORLD_CONTINENTS) {
    drawCoast(ctx, continent.points, ox, oy, fit);
    ctx.fillStyle = continent.fill;
    ctx.fill();
    ctx.strokeStyle = '#6b4e32';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (!easy && !debug) {
    for (const continent of WORLD_CONTINENTS) {
      ctx.save();
      drawCoast(ctx, continent.points, ox, oy, fit);
      ctx.clip();
      ctx.fillStyle = 'rgba(226, 214, 188, 0.82)';
      ctx.fillRect(0, 0, cssW, cssH);
      ctx.fillStyle = 'rgba(243, 236, 220, 0.34)';
      for (let i = 0; i < 10; i++) {
        const cx = ((i * 97) % cssW) + 20;
        const cy = ((i * 53) % cssH) + 16;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 70, 28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const zoneId of openZones) {
      const node = worldNode(zoneId);
      if (!node) continue;
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ox + node.x * fit, oy + node.y * fit, 92 * fit, 70 * fit, 0, 0, Math.PI * 2);
      ctx.clip();
      drawOcean(ctx, cssW, cssH);
      for (const continent of WORLD_CONTINENTS) {
        drawCoast(ctx, continent.points, ox, oy, fit);
        ctx.fillStyle = continent.fill;
        ctx.fill();
        ctx.strokeStyle = '#6b4e32';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  const revealedRegions = new Set<string>();
  for (const node of worldNodes()) {
    if (debug || openZones.has(node.id) || (easy && nodeLook(node.id, discovered, current, easy) !== 'regular-hidden')) {
      if (debug || openZones.has(node.id)) revealedRegions.add(node.region);
    }
  }
  ctx.font = `${Math.max(11, Math.round(13 * Math.min(1.2, fit * 1.4)))}px Tinos, serif`;
  ctx.fillStyle = 'rgba(70, 52, 36, 0.55)';
  ctx.textAlign = 'center';
  for (const region of WORLD_REGIONS) {
    if (!debug && !revealedRegions.has(region.name)) continue;
    if (cssW < 520) continue;
    ctx.fillText(region.name, ox + region.x * fit, oy + region.y * fit);
  }
  ctx.textAlign = 'start';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [a, b] of debug ? landLinksForDebug() : visibleLandLinks(discovered)) {
    const na = worldNode(a);
    const nb = worldNode(b);
    if (!na || !nb) continue;
    ctx.setLineDash([]);
    ctx.strokeStyle = '#3d2918';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ox + na.x * fit, oy + na.y * fit);
    ctx.lineTo(ox + nb.x * fit, oy + nb.y * fit);
    ctx.stroke();
    ctx.strokeStyle = '#c4843a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ox + na.x * fit, oy + na.y * fit);
    ctx.lineTo(ox + nb.x * fit, oy + nb.y * fit);
    ctx.stroke();
  }
  for (const link of debug ? seaLinksForDebug() : visibleSeaLinks(discovered)) {
    const na = worldNode(link.a);
    const nb = worldNode(link.b);
    if (!na || !nb) continue;
    const x1 = ox + na.x * fit;
    const y1 = oy + na.y * fit;
    const x2 = ox + nb.x * fit;
    const y2 = oy + nb.y * fit;
    ctx.strokeStyle = link.kind === 'ferry' ? '#f0d78a' : '#8ec4d8';
    ctx.lineWidth = 2.5;
    ctx.setLineDash(link.kind === 'ferry' ? [9, 5] : [3, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    ctx.fillStyle = link.kind === 'ferry' ? '#f0d78a' : '#8ec4d8';
    ctx.beginPath();
    ctx.moveTo(mx - 6, my + 1);
    ctx.lineTo(mx + 6, my + 1);
    ctx.lineTo(mx + 3, my + 5);
    ctx.lineTo(mx - 3, my + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(mx - 0.5, my - 6, 1, 7);
  }
  ctx.setLineDash([]);
  drawCompass(ctx, cssW - 36, 36);
  drawLegend(ctx, 10, cssH - 64);

  const host = panel.querySelector<HTMLElement>('[data-maps-nodes]');
  if (host) {
    const bits: string[] = [];
    for (const node of worldNodes()) {
      const look = nodeLook(node.id, discovered, current, easy);
      const x = ox + node.x * fit;
      const y = oy + node.y * fit;
      if (debug) {
        bits.push(`<button type="button" class="maps-node is-debug" data-maps-zone="${node.id}" style="left:${x - 22}px;top:${y - 22}px" title="${escapeAttr(node.id)}">${escapeHtml(node.name)}</button>`);
        continue;
      }
      if (look === 'regular-hidden') continue;
      if (look === 'easy-undiscovered') {
        bits.push(`<button type="button" class="maps-node is-easy" data-maps-zone="${node.id}" data-unexplored="1" style="left:${x - 22}px;top:${y - 22}px" aria-label="Unexplored"></button>`);
        continue;
      }
      const you = look === 'current' ? '<span class="maps-you-pin">You</span>' : '';
      const port = node.port ? '<span class="maps-port" aria-hidden="true">⚓</span>' : '';
      const pulse = look === 'current' && !reduceMotion() ? ' is-here' : look === 'current' ? ' is-here-still' : '';
      bits.push(`<button type="button" class="maps-node${pulse}" data-maps-zone="${node.id}" style="left:${x - 22}px;top:${y - 22}px" aria-label="${escapeAttr(node.name)}"><span class="maps-node-dot"></span><span class="maps-node-label">${escapeHtml(node.name)}</span>${you}${port}</button>`);
    }
    host.innerHTML = bits.join('');
    host.style.width = `${cssW}px`;
    host.style.height = `${cssH}px`;
    placeWorldLabels(host);
  }
}

function placeWorldLabels(host: HTMLElement): void {
  const wrap = host.getBoundingClientRect();
  const labels = [...host.querySelectorAll<HTMLElement>('.maps-node-label')];
  const placed: DOMRect[] = [...host.querySelectorAll<HTMLElement>('.maps-node-dot, .maps-node.is-easy')].map((el) => el.getBoundingClientRect());
  const slots = [
    { top: '30px', left: '50%', right: 'auto', transform: 'translateX(-50%)' },
    { top: '-18px', left: '50%', right: 'auto', transform: 'translateX(-50%)' },
    { top: '12px', left: '46px', right: 'auto', transform: 'none' },
    { top: '12px', left: 'auto', right: '46px', transform: 'none' },
    { top: '46px', left: '50%', right: 'auto', transform: 'translateX(-50%)' },
    { top: '-34px', left: '50%', right: 'auto', transform: 'translateX(-50%)' },
    { top: '30px', left: '46px', right: 'auto', transform: 'none' },
    { top: '30px', left: 'auto', right: '46px', transform: 'none' },
    { top: '-18px', left: '46px', right: 'auto', transform: 'none' },
    { top: '-18px', left: 'auto', right: '46px', transform: 'none' },
  ];
  const overlapArea = (a: DOMRect, b: DOMRect) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  };
  for (const label of labels) {
    let best = slots[0];
    let bestScore = Number.POSITIVE_INFINITY;
    for (const slot of slots) {
      label.style.top = slot.top;
      label.style.left = slot.left;
      label.style.right = slot.right;
      label.style.transform = slot.transform;
      const box = label.getBoundingClientRect();
      const overflow = Math.max(0, wrap.left + 2 - box.left) + Math.max(0, box.right - (wrap.right - 2))
        + Math.max(0, wrap.top + 2 - box.top) + Math.max(0, box.bottom - (wrap.bottom - 2));
      const hit = placed.reduce((sum, other) => sum + overlapArea(box, other), 0);
      const score = hit * 8 + overflow * 20;
      if (score < bestScore) {
        bestScore = score;
        best = slot;
      }
      if (score === 0) break;
    }
    label.style.top = best.top;
    label.style.left = best.left;
    label.style.right = best.right;
    label.style.transform = best.transform;
    const box = label.getBoundingClientRect();
    let dx = 0;
    if (box.left < wrap.left + 2) dx = wrap.left + 2 - box.left;
    if (box.right + dx > wrap.right - 2) dx -= box.right + dx - (wrap.right - 2);
    if (dx) label.style.transform = `${best.transform === 'none' ? '' : best.transform} translateX(${dx}px)`.trim();
    placed.push(label.getBoundingClientRect());
  }
}

function landLinksForDebug(): Array<[string, string]> {
  return visibleLandLinks(new Set(worldNodes().flatMap((node) => chartsInZone(node.id))));
}

function seaLinksForDebug(): Array<{ a: string; b: string; kind: 'ferry' | 'charter' }> {
  return visibleSeaLinks(new Set(worldNodes().flatMap((node) => chartsInZone(node.id))));
}

function bindMaps(panel: HTMLElement, state: GameState, api: GameApi): void {
  if (boundHost === panel) return;
  boundHost = panel;
  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest('[data-sheet="maps"]')) return;
    const action = target.closest<HTMLElement>('[data-maps]')?.dataset.maps;
    if (action === 'here') {
      resetMapsSession(state, api);
      bump(panel);
      return;
    }
    if (action === 'zone') {
      session.view = 'zone';
      session.zoneId = state.zoneId;
      session.fromWorld = false;
      session.zoom = 1;
      session.panX = 0;
      session.panY = 0;
      bump(panel);
      return;
    }
    if (action === 'world') {
      session.view = 'world';
      session.selectorOpen = false;
      bump(panel);
      return;
    }
    if (action === 'list' || action === 'list-close') {
      session.selectorOpen = action === 'list' ? !session.selectorOpen : false;
      bump(panel);
      return;
    }
    if (action === 'zoom-in') {
      if (session.view === 'world') session.worldZoom = Math.min(3, session.worldZoom + 0.25);
      else session.zoom = Math.min(4, session.zoom + 0.5);
      paintMaps(panel, state, api);
      return;
    }
    if (action === 'zoom-out') {
      if (session.view === 'world') {
        session.worldZoom = Math.max(1, session.worldZoom - 0.25);
        paintMaps(panel, state, api);
        return;
      }
      if (session.zoom <= 1) {
        session.view = 'world';
        bump(panel);
        return;
      }
      session.zoom = Math.max(1, session.zoom - 0.5);
      paintMaps(panel, state, api);
      return;
    }
    if (action === 'parent') {
      const parent = parentChartId(session.zoneId);
      const box = parent ? chartBox(parent) : null;
      if (box) openZone(box.zone, parent, false);
      bump(panel);
      return;
    }
    if (action === 'chooser-close') {
      session.chooser = null;
      bump(panel);
      return;
    }
    const fold = target.closest<HTMLElement>('[data-maps-fold]')?.dataset.mapsFold;
    if (fold) {
      session.folds[fold] = !(session.folds[fold] ?? true);
      bump(panel);
      return;
    }
    const place = target.closest<HTMLElement>('[data-maps-place]')?.dataset.mapsPlace;
    if (place) {
      openPlace(place);
      bump(panel);
      return;
    }
    const nodeBtn = target.closest<HTMLElement>('[data-maps-zone]');
    if (nodeBtn) {
      if (nodeBtn.dataset.unexplored === '1') {
        showToast('Unexplored');
        return;
      }
      const id = nodeBtn.dataset.mapsZone ?? '';
      const discovered = discoveredIds(state);
      const open = discoveredZones(discovered);
      const here = currentZoneId(state);
      if (!debugWorldMap() && !open.has(id) && here !== id) return;
      openZone(id, null, true);
      bump(panel);
    }
  });
  panel.addEventListener('input', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.dataset.mapsSearch == null) return;
    session.search = input.value;
    const list = panel.querySelector('[data-maps-selector] .maps-selector-list');
    if (list) {
      const tmp = document.createElement('div');
      tmp.innerHTML = selectorHtml(state);
      const next = tmp.querySelector('.maps-selector-list');
      if (next) list.replaceWith(next);
    }
  });
  const canvas = () => panel.querySelector<HTMLCanvasElement>('[data-maps-canvas]');
  panel.addEventListener('wheel', (event) => {
    if (!(event.target as HTMLElement).closest('[data-maps-canvas], [data-maps-nodes]')) return;
    event.preventDefault();
    if (session.view === 'zone') {
      session.zoom = Math.min(4, Math.max(1, session.zoom + (event.deltaY < 0 ? 0.25 : -0.25)));
      if (session.zoom <= 1 && event.deltaY > 0) session.view = 'world';
      bump(panel);
    } else {
      session.worldZoom = Math.min(3, Math.max(1, session.worldZoom + (event.deltaY < 0 ? 0.25 : -0.25)));
      paintMaps(panel, state, api);
    }
  }, { passive: false });
  panel.addEventListener('pointerdown', (event) => {
    const wrap = (event.target as HTMLElement).closest('[data-maps-canvas], .maps-canvas-wrap');
    if (!wrap) return;
    drag = {
      x: event.clientX,
      y: event.clientY,
      panX: session.view === 'world' ? session.worldPanX : session.panX,
      panY: session.view === 'world' ? session.worldPanY : session.panY,
      moved: false,
    };
  });
  panel.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    const live = canvas();
    if (session.view === 'world') {
      session.worldPanX = drag.panX + dx;
      session.worldPanY = drag.panY + dy;
      if (live) paintWorld(live, panel, state, api);
      return;
    }
    session.panX = drag.panX + dx;
    session.panY = drag.panY + dy;
    if (live) paintZone(live, state, api);
  });
  panel.addEventListener('pointerup', () => {
    drag = null;
  });
  panel.addEventListener('dblclick', (event) => {
    const nodeBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-maps-zone]');
    if (!nodeBtn || nodeBtn.dataset.unexplored === '1') return;
    openZone(nodeBtn.dataset.mapsZone ?? '', null, true);
    bump(panel);
  });
  panel.addEventListener('touchstart', (event) => {
    if (event.touches.length === 2) {
      pinch = { dist: touchDist(event), zoom: session.zoom };
    }
  }, { passive: true });
  panel.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2) return;
    const next = pinch.zoom * (touchDist(event) / Math.max(12, pinch.dist));
    if (session.view === 'zone') {
      if (next < 0.92) {
        session.view = 'world';
        pinch = null;
        bump(panel);
        return;
      }
      session.zoom = Math.min(4, Math.max(1, next));
      const live = canvas();
      if (live) paintZone(live, state, api);
    } else {
      session.worldZoom = Math.min(3, Math.max(1, next));
      const live = canvas();
      if (live) paintWorld(live, panel, state, api);
    }
  }, { passive: true });
  panel.addEventListener('touchend', () => {
    pinch = null;
    const now = Date.now();
    if (now - lastTap < 280 && session.view === 'world') {
      /* double-tap handled by click/dblclick on nodes */
    }
    lastTap = now;
  });
}

function openPlace(id: string): void {
  const box = chartBox(id);
  if (!box) return;
  openZone(box.zone, id, true);
}

function openZone(zoneId: string, chartId: string | null, fromWorld: boolean): void {
  session.view = 'zone';
  session.zoneId = zoneId;
  session.chartId = chartId;
  session.fromWorld = fromWorld;
  session.zoom = 1;
  session.panX = 0;
  session.panY = 0;
  session.selectorOpen = false;
  session.chooser = null;
}

function bump(panel: HTMLElement): void {
  panel.dispatchEvent(new CustomEvent('aldmoor-maps-refresh', { bubbles: true }));
}

function showToast(text: string): void {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = text;
  toast.hidden = false;
  window.setTimeout(() => {
    if (toast.textContent === text) toast.hidden = true;
  }, 2400);
}

function touchDist(event: TouchEvent): number {
  const a = event.touches[0];
  const b = event.touches[1];
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value);
}

export function openMapsFromWorldNode(id: string): void {
  openPlace(id);
}
