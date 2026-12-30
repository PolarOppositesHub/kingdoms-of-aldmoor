import Phaser from 'phaser';
import { clampZoomForView, clearRect, followScroll, screenOf, zoomForPlace, type Rect } from './camera';
import { currentZoomSlot, readCameraZoom, writeCameraZoom } from './zoomStore';
import atlasJson from '../assets/atlas.json';
import actorsUrl from '../assets/actors.png?url';
import actorsSwimUrl from '../assets/actors-swim.png?url';
import heroUrl from '../assets/hero.png?url';
import peopleUrl from '../assets/people.png?url';
import propsUrl from '../assets/props.png?url';
import tilesUrl from '../assets/tiles.png?url';
import mapUrl from '../assets/hoffender.tmj?url';
import mapRaw from '../assets/hoffender.tmj?raw';

const zoneUrlLoaders = import.meta.glob('../assets/zones/*.tmj', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

function zoneIdFromPath(path: string): string {
  return path.split('/').pop()?.replace(/\.tmj$/, '') ?? path;
}
import { controls } from './controls';
import { AUTO_MOVE_KEY, TAP_MOVE_KEY, readPlayToggle, reduceMotion } from './playSettings';
import type { GameApi } from './api';
import { createAudio } from './audio';
import { loadContent } from '../sim/content';
import { applyIntent } from '../sim/intents';
import { settleCrossings } from '../sim/crossings';
import { alignNamedBuildingExits } from '../sim/buildingExits';
import { openBorderRoads } from '../sim/edges';
import { isSafe, isSwimming, parseTiledMap, type TiledJson } from '../sim/map';
import { zoneLineTiles } from '../sim/gm';
import { applyTownFringe } from '../sim/townFringe';
import { lightRadius } from '../sim/lootPass';
import { pushCityMobs } from '../sim/cityMobs';
import { playerCombatShake } from './combatShake';
import { atmosphereFor } from './ambience';
import { regionFor, type RegionId } from './regions';
import { coastDistance } from '../sim/swim';
import { commitZone, createWorld } from '../sim/state';
import { step } from '../sim/step';
import { TICK_MS, type Actor, type Dir, type GameState, type MapData, type SimEvent } from '../sim/types';
import { playerVisuals } from '../sim/appearance';
import { registerSeaZones } from '../sim/sea';
import { paintAutotiledGround, wallLook } from './autotile';
import { applyHourQuery, lightingAt, worldHour } from '../sim/worldClock';
import { applySiegeQuery } from '../sim/siege';
import { drawBreachOverlay } from './breachArt';
import { prepareCityGates } from '../sim/cityGates';
import { zoneTorchPosts } from '../sim/zoneLights';
import { syncCityNight } from '../sim/cityGates';
import { elevatedAt } from '../sim/ramparts';
import { actorHigh } from '../sim/underpass';
import { eaveCoversTile } from './eaves';

interface Atlas {
  actors: {
    frameW: number;
    frameH: number;
    dirs: string[];
    framesPerDir: number;
    rows: Record<string, number>;
  };
  props: Record<string, { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number }>;
  hero?: {
    frameW: number;
    frameH: number;
    dirs: string[];
    poses?: string[];
    framesPerDir: number;
    rows: Record<string, number>;
  };
  people?: {
    frameW: number;
    frameH: number;
    dirs: string[];
    framesPerDir: number;
    rows: Record<string, number>;
  };
}

const atlas = atlasJson as Atlas;

/** Ids written by tools/frostmere-map.mjs. Trunks and rocks are 1–9. */
const SCENERY_FRAMES = [
  '',
  'pine_snow',
  'pine_snow_b',
  'pine_dark',
  'pine_dark_b',
  'tree_green',
  'tree_green_b',
  'rock',
  'rock_small',
  'rock_coast',
  'bush',
  'bush_green',
  'bush_dark',
];

const SCENERY_CELL = 8;

interface ActorView {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  label: Phaser.GameObjects.Text;
  prevX: number;
  prevY: number;
  flash: number;
  lunge: number;
  knockX: number;
  knockY: number;
  layers: Phaser.GameObjects.Sprite[];
  sitAt: number;
  standAt: number;
  dieAt: number;
  wasDown: boolean;
  wasDead: boolean;
}

interface Floater {
  text: Phaser.GameObjects.Text;
  life: number;
  vy: number;
}

let ready: ((api: GameApi) => void) | null = null;

export function onGameReady(handler: (api: GameApi) => void): void {
  ready = handler;
}

export class WorldScene extends Phaser.Scene {
  private state!: GameState;
  private content!: ReturnType<typeof loadContent>;
  private mapData!: MapData;
  private zones: Record<string, MapData> = {};
  private api!: GameApi;
  private tiled?: Phaser.Tilemaps.Tilemap;
  private groundLayer?: Phaser.Tilemaps.TilemapLayer;
  private groundCanvas?: HTMLCanvasElement;
  private groundImage?: Phaser.GameObjects.Image;
  private groundTextureKey = 'autotile-ground';
  private groundView = '';
  private swap: { zoneId: string; x: number; y: number; facing?: Dir; at: number; committed: boolean } | null = null;
  private crossing: { until: number; skip: boolean } | null = null;
  private voyageEl: HTMLElement | null = null;
  private fade!: HTMLElement;
  private running = false;
  private acc = 0;
  private views = new Map<string, ActorView>();
  private groundViews = new Map<string, Phaser.GameObjects.Sprite>();
  private propSprites: Phaser.GameObjects.Sprite[] = [];
  private sceneryCells = new Map<number, { x: number; y: number; frame: string }[]>();
  private scenerySprites: Phaser.GameObjects.Sprite[] = [];
  private sceneryStamp = '';
  private sceneryLive = 0;
  private placeLabels: Phaser.GameObjects.Text[] = [];
  private zoom = 3;
  private zoomPersistAt = 0;
  private pinch: { dist: number; zoom: number } | null = null;
  private bolts: { dot: Phaser.GameObjects.Arc; x: number; y: number; tx: number; ty: number; t: number; speed: number }[] = [];
  private fields: { g: Phaser.GameObjects.Graphics; life: number }[] = [];
  private floaters: Floater[] = [];
  private coins: { sprite: Phaser.GameObjects.Sprite; life: number }[] = [];
  private beams: { g: Phaser.GameObjects.Graphics; id: string }[] = [];
  private shakeMs = 0;
  private bracket!: Phaser.GameObjects.Graphics;
  private bracketBack!: Phaser.GameObjects.Graphics;
  private breachArt!: Phaser.GameObjects.Graphics;
  private snow!: Phaser.GameObjects.Graphics;
  private flakes: { x: number; y: number; s: number; v: number }[] = [];
  private water: Phaser.Tilemaps.Tile[] = [];
  private waterFrame = 0;
  private cam!: Phaser.Cameras.Scene2D.Camera;
  private audio = createAudio();
  private stepX = 0;
  private stepY = 0;
  private stepCarry = 0;
  private stepAt = 0;
  private stepFlip = false;
  private footZone = '';
  private region: RegionId | null = null;
  private shore: Int16Array | null = null;
  private shoreZone = '';
  private firePoints: { x: number; y: number }[] = [];
  private debugGraphics?: Phaser.GameObjects.Graphics;
  private zoneInk?: Phaser.GameObjects.Graphics;
  private zoneInkKey = '';
  private zonesReady: Promise<void> = Promise.resolve();
  private nightWash?: Phaser.GameObjects.Graphics;
  private nightLights?: Phaser.GameObjects.Graphics;
  private nightGates?: Phaser.GameObjects.Graphics;
  private lampPoints: { x: number; y: number; r: number }[] = [];
  private lampSprites: Phaser.GameObjects.Image[] = [];
  private torchMarks: { x: number; y: number }[] = [];
  private eaveCanvas?: HTMLCanvasElement;
  private eaveImage?: Phaser.GameObjects.Image;
  private walkCanvas?: HTMLCanvasElement;
  private walkImage?: Phaser.GameObjects.Image;
  private walkStamp = '';

  constructor() {
    super('world');
  }

  preload(): void {
    this.load.image('tiles', tilesUrl);
    this.load.tilemapTiledJSON('hoffender', mapUrl);
    this.load.spritesheet('actors', actorsUrl, {
      frameWidth: atlas.actors.frameW,
      frameHeight: atlas.actors.frameH,
    });
    this.load.spritesheet('actors-swim', actorsSwimUrl, {
      frameWidth: atlas.actors.frameW,
      frameHeight: atlas.actors.frameH,
    });
    if (atlas.hero) {
      this.load.spritesheet('hero', heroUrl, {
        frameWidth: atlas.hero.frameW,
        frameHeight: atlas.hero.frameH,
      });
    }
    if (atlas.people) {
      this.load.spritesheet('people', peopleUrl, {
        frameWidth: atlas.people.frameW,
        frameHeight: atlas.people.frameH,
      });
    }
    this.load.image('props', propsUrl);
  }

  create(): void {
    void this.bootWorld();
  }

  private rememberTilemap(id: string, data: TiledJson): void {
    if (this.cache.tilemap.exists(id)) return;
    this.cache.tilemap.add(id, { format: Phaser.Tilemaps.Formats.TILED_JSON, data });
  }

  private async loadWorldZones(): Promise<void> {
    const zoneEntries = await Promise.all(
      Object.entries(zoneUrlLoaders).map(async ([path, load]) => {
        const url = await load();
        const response = await fetch(url);
        if (!response.ok) throw new Error(`zone map failed to load: ${zoneIdFromPath(path)}`);
        return [zoneIdFromPath(path), (await response.json()) as TiledJson] as const;
      }),
    );
    for (const [id, json] of zoneEntries) {
      this.zones[id] = parseTiledMap(json);
      this.rememberTilemap(id, json);
    }
    settleCrossings(this.zones);
    openBorderRoads(this.zones);
    alignNamedBuildingExits(this.zones);
    for (const map of Object.values(this.zones)) {
      applyTownFringe(map, this.content);
      pushCityMobs(map, this.content);
    }
    registerSeaZones(Object.values(this.zones));
  }

  private async bootWorld(): Promise<void> {
    this.content = loadContent();
    const home = JSON.parse(mapRaw) as TiledJson;
    this.zones = { hoffender: parseTiledMap(home) };
    this.rememberTilemap('hoffender', home);
    applyTownFringe(this.zones.hoffender, this.content);
    pushCityMobs(this.zones.hoffender, this.content);
    this.mapData = this.zones.hoffender;
    this.zonesReady = this.loadWorldZones().catch((error) => {
      console.error(error);
      throw error;
    });
    const debug = new URLSearchParams(window.location.search).has('debug');
    this.state = createWorld(this.content, this.mapData, (Date.now() ^ 0xa1d300) >>> 0 || 1, debug);
    applyHourQuery(this.state, window.location.search);
    applySiegeQuery(this.state, window.location.search);
    this.state.tapToMove = readPlayToggle(TAP_MOVE_KEY);
    this.state.autoMoveTarget = readPlayToggle(AUTO_MOVE_KEY);
    const remembered = readCameraZoom();
    if (remembered) this.state.cameraZoom = remembered.zoom;
    this.fade = document.createElement('div');
    this.fade.id = 'zone-fade';
    document.body.appendChild(this.fade);
    this.mountVoyage();

    const tex = this.textures.get('props');
    for (const [name, frame] of Object.entries(atlas.props)) {
      tex.add(name, 0, frame.x, frame.y, frame.w, frame.h);
    }

    this.cam = this.cameras.main;
    this.cam.roundPixels = true;
    this.applyZoom();
    const player = this.state.actors[0];
    this.followHero(player.x, player.y);
    this.mountMap('hoffender');

    this.bracketBack = this.add.graphics().setDepth(1);
    this.bracket = this.add.graphics().setDepth(4000);
    this.breachArt = this.add.graphics().setDepth(40);
    this.ensureGlowTexture();
    this.nightWash = this.add.graphics().setDepth(4600);
    this.nightLights = this.add.graphics().setDepth(4610);
    this.nightGates = this.add.graphics().setDepth(4620);
    this.snow = this.add.graphics().setDepth(5000);
    for (let i = 0; i < 18; i++) {
      this.flakes.push({
        x: this.state.actors[0].x + Math.random() * 200,
        y: this.state.actors[0].y + Math.random() * 200,
        s: 0.6 + Math.random(),
        v: 8 + Math.random() * 10,
      });
    }
    this.scale.on('resize', () => {
      this.followHero(this.state.actors[0]?.x ?? 0, this.state.actors[0]?.y ?? 0);
    });

    if (debug && this.mapData.width * this.mapData.height < 20000) {
      this.debugGraphics = this.add.graphics().setDepth(1500).setAlpha(0.35);
      this.drawCollision();
    }

    this.input.addPointer(2);
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.bothPointers()) {
        this.dragging = false;
        this.pinch = { dist: Math.max(12, this.pointerSpan()), zoom: this.zoom };
        return;
      }
      this.onPointer(pointer, true);
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.pinch && this.bothPointers()) {
        const span = this.pointerSpan();
        this.chooseZoom(this.pinch.zoom * (span / this.pinch.dist));
        return;
      }
      if (pointer.isDown && this.dragging) this.onPointer(pointer, false);
    });
    this.input.on('pointerup', () => {
      const pinched = this.pinch != null;
      this.pinch = null;
      this.dragging = false;
      if (pinched && this.state.cameraZoom != null) writeCameraZoom(this.state.cameraZoom, currentZoomSlot());
    });
    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
      this.chooseZoom(this.zoom * (dy > 0 ? 0.9 : 1.12), true);
    });

    const api: GameApi = {
      getState: () => this.state,
      content: this.content,
      map: this.mapData,
      zones: this.zones,
      whenZonesReady: () => this.zonesReady,
      push: (intent) => controls.queue.push(intent),
      setRunning: (running) => {
        this.running = running;
      },
      audio: this.audio,
    };
    if (debug) {
      const hook = window as unknown as { __ALDMOOR__?: GameApi; __ZOOM__?: () => number };
      hook.__ALDMOOR__ = api;
      hook.__ZOOM__ = () => this.zoom;
      (hook as { __VIEW__?: () => unknown }).__VIEW__ = () => {
        const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
        const heroX = player?.x ?? 0;
        const heroY = player?.y ?? 0;
        return {
          zoom: this.zoom,
          chosen: this.state.cameraZoom,
          scrollX: this.cam.scrollX,
          scrollY: this.cam.scrollY,
          camW: this.cam.width,
          camH: this.cam.height,
          scaleW: this.scale.width,
          scaleH: this.scale.height,
          heroX,
          heroY,
          heroScreenX: screenOf(heroX, this.cam.scrollX, this.cam.width, this.zoom || 1),
          heroScreenY: screenOf(heroY, this.cam.scrollY, this.cam.height, this.zoom || 1),
          mapW: this.mapData.width * this.mapData.tileWidth,
          mapH: this.mapData.height * this.mapData.tileWidth,
          zoneId: this.mapData.zoneId,
          place: this.mapData.townName,
        };
      };
      (hook as { __SET_ZOOM__?: (zoom: number) => void }).__SET_ZOOM__ = (zoom: number) => {
        this.chooseZoom(zoom, true);
      };
      (hook as { __SCENERY__?: () => number }).__SCENERY__ = () => this.sceneryLive;
    }
    this.api = api;
    ready?.(api);
    this.syncActors(1);
  }

  private indexScenery(): void {
    this.sceneryCells.clear();
    this.sceneryStamp = '';
    for (const sprite of this.scenerySprites) sprite.setVisible(false);
    const data = this.mapData.scenery;
    if (!data) return;
    const tw = this.mapData.tileWidth;
    for (let ty = 0; ty < this.mapData.height; ty++) {
      const row = ty * this.mapData.width;
      const cy = Math.floor(ty / SCENERY_CELL);
      for (let tx = 0; tx < this.mapData.width; tx++) {
        const kind = data[row + tx];
        if (!kind) continue;
        const frame = SCENERY_FRAMES[kind];
        if (!frame || !atlas.props[frame]) continue;
        const key = cy * 64 + Math.floor(tx / SCENERY_CELL);
        let list = this.sceneryCells.get(key);
        if (!list) {
          list = [];
          this.sceneryCells.set(key, list);
        }
        const foot = ty * tw + 14;
        list.push({ x: tx * tw + 8, y: foot, frame });
      }
    }
  }

  /** Show standing trees, rocks, and bushes only in the cells around the camera. */
  private syncScenery(): void {
    if (!this.sceneryCells.size) {
      for (const sprite of this.scenerySprites) sprite.setVisible(false);
      this.sceneryLive = 0;
      return;
    }
    const view = this.cam.worldView;
    const pad = 64;
    const cellPx = SCENERY_CELL * this.mapData.tileWidth;
    const x0 = Math.floor((view.x - pad) / cellPx);
    const y0 = Math.floor((view.y - pad) / cellPx);
    const x1 = Math.floor((view.right + pad) / cellPx);
    const y1 = Math.floor((view.bottom + pad) / cellPx);
    const stamp = `${this.mapData.zoneId}:${x0},${y0},${x1},${y1}`;
    if (stamp === this.sceneryStamp) return;
    this.sceneryStamp = stamp;
    const items: { x: number; y: number; frame: string }[] = [];
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = this.sceneryCells.get(cy * 64 + cx);
        if (list) items.push(...list);
      }
    }
    while (this.scenerySprites.length < items.length) {
      const sprite = this.add.sprite(0, 0, 'props', 'pine_snow');
      sprite.setVisible(false);
      this.scenerySprites.push(sprite);
    }
    for (let i = 0; i < this.scenerySprites.length; i++) {
      const sprite = this.scenerySprites[i];
      const item = items[i];
      if (!item) {
        sprite.setVisible(false);
        continue;
      }
      const frame = atlas.props[item.frame];
      sprite.setFrame(item.frame);
      sprite.setOrigin(frame.anchorX / frame.w, frame.anchorY / frame.h);
      sprite.setPosition(item.x, item.y);
      sprite.setDepth(item.y);
      sprite.setVisible(true);
    }
    this.sceneryLive = items.length;
  }

  private mountMap(key: string): void {
    this.groundLayer?.destroy();
    this.groundImage?.destroy();
    this.groundImage = undefined;
    this.tiled?.destroy();
    for (const sprite of this.propSprites) sprite.destroy();
    this.propSprites = [];
    for (const label of this.placeLabels) label.destroy();
    this.placeLabels = [];
    this.water = [];
    const tiled = this.make.tilemap({ key });
    this.tiled = tiled;
    const tiles = tiled.addTilesetImage('hoffender', 'tiles', 16, 16, 1, 2);
    if (!tiles) throw new Error('tileset failed to load');
    const ground = tiled.createLayer('ground', tiles, 0, 0);
    if (!ground) throw new Error('ground layer failed to load');
    ground.setCullPadding(2, 2);
    this.groundLayer = ground;
    this.bakeGround();
    this.cam.useBounds = false;
    for (const spawn of this.mapData.spawns) {
      if (spawn.kind !== 'prop' && spawn.kind !== 'sign' && spawn.kind !== 'node') continue;
      const frame = atlas.props[spawn.sprite];
      if (!frame) continue;
      const sprite = this.add.sprite(spawn.x, spawn.y, 'props', spawn.sprite);
      sprite.setOrigin(frame.anchorX / frame.w, frame.anchorY / frame.h);
      sprite.setDepth(spawn.y);
      this.propSprites.push(sprite);
    }
    for (const spawn of this.mapData.spawns) {
      if (spawn.kind !== 'label') continue;
      const text = this.add.text(spawn.x, spawn.y - 10, spawn.name, {
        fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        fontSize: '20px',
        color: '#e6c15a',
        stroke: '#1c1418',
        strokeThickness: 4,
        resolution: 2,
      });
      text.setOrigin(0.5, 1);
      text.setDepth(5500);
      text.setScale(1 / (this.cam.zoom || 1));
      this.placeLabels.push(text);
    }
    this.indexScenery();
    this.collectLamps();
    const view = this.cam.worldView;
    for (const flake of this.flakes) {
      flake.x = view.x + Math.random() * Math.max(32, view.width);
      flake.y = view.y + Math.random() * Math.max(32, view.height);
    }
  }

  private dragging = false;

  private bothPointers(): boolean {
    return this.input.pointer1.isDown && this.input.pointer2.isDown;
  }

  private pointerSpan(): number {
    return Phaser.Math.Distance.Between(this.input.pointer1.x, this.input.pointer1.y, this.input.pointer2.x, this.input.pointer2.y);
  }

  private applyZoom(): void {
    this.cam.setZoom(this.zoom);
    const inv = 1 / (this.zoom || 1);
    for (const label of this.placeLabels) label.setScale(inv);
    for (const floater of this.floaters) floater.text.setScale(inv);
  }

  /** Remember a pinch or wheel zoom and keep it inside this screen's band. */
  private chooseZoom(zoom: number, flush = false): void {
    const legal = clampZoomForView(zoom, this.scale.width, this.scale.height);
    this.state.cameraZoom = legal;
    this.zoom = legal;
    const now = this.time.now;
    if (flush || now - this.zoomPersistAt > 160) {
      this.zoomPersistAt = now;
      writeCameraZoom(legal, currentZoomSlot());
    }
    this.applyZoom();
  }

  /** HUD windows that cover the map canvas, in camera pixels. Side columns sit outside the canvas. */
  private hudBlocks(): Rect[] {
    const canvas = this.game.canvas?.getBoundingClientRect();
    if (!canvas || canvas.width < 2 || canvas.height < 2) return [];
    const sx = this.scale.width / canvas.width;
    const sy = this.scale.height / canvas.height;
    const blocks: Rect[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-hud]')) {
      if (el.hidden) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;
      const x = (rect.left - canvas.left) * sx;
      const y = (rect.top - canvas.top) * sy;
      const w = rect.width * sx;
      const h = rect.height * sy;
      if (x + w < 0 || y + h < 0 || x > this.scale.width || y > this.scale.height) continue;
      blocks.push({ x, y, w, h });
    }
    return blocks;
  }

  private drawCollision(): void {
    const g = this.debugGraphics;
    if (!g) return;
    g.clear();
    g.fillStyle(0xc44840, 1);
    const tw = this.mapData.tileWidth;
    for (let y = 0; y < this.mapData.height; y++) {
      for (let x = 0; x < this.mapData.width; x++) {
        if (this.mapData.collision[y * this.mapData.width + x]) g.fillRect(x * tw, y * tw, tw, tw);
      }
    }
  }

  private onPointer(pointer: Phaser.Input.Pointer, first: boolean): void {
    if (!this.running || this.state.ui.panel !== 'none' || this.state.dead) return;
    const world = this.cam.getWorldPoint(pointer.x, pointer.y);
    if (first) {
      const hit = this.pickActor(world.x, world.y);
      if (hit?.kind === 'mob' && hit.alive) {
        this.dragging = false;
        if (hit.ally && !hit.pet && hit.defId === 'town_guard') controls.queue.push({ type: 'talkTo', id: hit.id });
        else controls.queue.push({ type: 'target', id: hit.id });
        return;
      }
      if (hit?.kind === 'npc') {
        this.dragging = false;
        controls.queue.push({ type: 'talkTo', id: hit.id });
        return;
      }
      const self = this.pickSelf(world.x, world.y);
      if (self) {
        this.dragging = false;
        controls.queue.push({ type: 'target', id: self.id });
        return;
      }
      if (!this.state.tapToMove) {
        this.dragging = false;
        return;
      }
      this.dragging = true;
    }
    if (!this.state.tapToMove) return;
    controls.dest = { x: world.x, y: world.y };
  }

  private pickSelf(x: number, y: number): Actor | null {
    const player = this.state.actors.find((actor) => actor.id === this.state.playerId && actor.alive);
    if (!player) return null;
    const scale = player.scale || 1;
    const top = 40 * scale;
    if (x < player.x - 14 || x > player.x + 14 || y > player.y + 6 || y < player.y - top) return null;
    return player;
  }

  private pickActor(x: number, y: number): Actor | null {
    let best: Actor | null = null;
    let bestDist = 24;
    for (const actor of this.state.actors) {
      if (actor.kind === 'player' || !actor.alive) continue;
      const wolf = actor.kind === 'mob';
      const top = wolf ? 16 : 22;
      if (x < actor.x - 12 || x > actor.x + 12 || y > actor.y + 4 || y < actor.y - top) continue;
      const gap = Math.hypot(actor.x - x, actor.y - 8 - y);
      if (gap < bestDist) {
        best = actor;
        bestDist = gap;
      }
    }
    return best;
  }

  update(_time: number, delta: number): void {
    if (!this.state || !this.mapData || !this.cam || !this.api) return;
    if (!this.swap && this.mapData.zoneId !== this.state.zoneId) {
      const map = this.zones[this.state.zoneId];
      if (map) {
        this.mapData = map;
        this.api.map = map;
        this.mountMap(map.zoneId);
      }
    }
    if (this.swap) {
      const elapsed = this.time.now - this.swap.at;
      if (!this.swap.committed && elapsed > 240) {
        const map = this.zones[this.swap.zoneId];
        if (map) {
          commitZone(this.state, this.content, map, this.swap.x, this.swap.y, this.swap.facing);
          this.mapData = map;
          this.api.map = map;
          this.mountMap(map.zoneId);
          const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
          if (player) this.followHero(player.x, player.y);
        }
        this.swap.committed = true;
        this.swap.at = this.time.now;
        this.fade.classList.remove('on');
      } else if (this.swap.committed && elapsed > 200) {
        this.swap = null;
      }
    }
    const events: SimEvent[] = [];
    if (this.crossing) {
      const done = this.crossing.skip || this.time.now >= this.crossing.until;
      if (done) this.endCrossing();
    }
    if (this.running && !this.swap && !this.crossing) {
      events.push(...applyIntent(this.state, { type: 'move', x: controls.moveX, y: controls.moveY }, this.content, this.mapData));
      if (controls.dest && this.state.ui.panel === 'none' && !this.state.dead) {
        events.push(...applyIntent(this.state, { type: 'moveTo', x: controls.dest.x, y: controls.dest.y }, this.content, this.mapData));
        controls.dest = null;
      }
      while (controls.queue.length) {
        const intent = controls.queue.shift();
        if (intent) events.push(...applyIntent(this.state, intent, this.content, this.mapData));
      }
      this.acc += Math.min(delta, 80);
      let steps = 0;
      while (this.acc >= TICK_MS && steps < 4) {
        for (const actor of this.state.actors) {
          const view = this.views.get(actor.id);
          if (!view) continue;
          view.prevX = actor.x;
          view.prevY = actor.y;
        }
        events.push(...step(this.state, this.content, this.mapData));
        this.acc -= TICK_MS;
        steps += 1;
      }
    }
    if (events.length) this.playEvents(events);
    const alpha = this.running ? this.acc / TICK_MS : 1;
    this.syncActors(alpha);
    this.syncGround();
    this.animateWater(delta);
    this.animateSnow(delta);
    this.animateFloaters(delta);
    this.animateBolts(delta);
    if (this.running) {
      this.syncFootsteps();
      this.syncSound();
    }
    this.syncZoneLines();
    this.syncNightLook();
  }

  /** Translucent purple on every tile that changes zones. Only while game master tools are on. */
  private syncZoneLines(): void {
    const on = this.state.gm?.on === true;
    const key = on ? this.mapData.zoneId : '';
    if (key === this.zoneInkKey && this.zoneInk) return;
    this.zoneInkKey = key;
    this.zoneInk?.destroy();
    this.zoneInk = undefined;
    if (!on) return;
    const g = this.add.graphics().setDepth(20);
    g.fillStyle(0x9b59ff, 0.45);
    const tw = this.mapData.tileWidth;
    for (const tile of zoneLineTiles(this.mapData)) g.fillRect(tile.tx * tw, tile.ty * tw, tw, tw);
    this.zoneInk = g;
  }

  private syncFootsteps(): void {
    const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
    if (!player || !player.alive || this.state.dead || this.state.sitting) {
      this.stepCarry = 0;
      if (player) {
        this.stepX = player.x;
        this.stepY = player.y;
      }
      return;
    }
    if (this.footZone !== this.state.zoneId) {
      this.footZone = this.state.zoneId;
      this.stepX = player.x;
      this.stepY = player.y;
      this.stepCarry = 0;
      return;
    }
    const dist = Math.hypot(player.x - this.stepX, player.y - this.stepY);
    this.stepX = player.x;
    this.stepY = player.y;
    if (dist > 40) {
      this.stepCarry = 0;
      return;
    }
    this.stepCarry += dist;
    const now = this.time.now;
    if (this.stepCarry < 18 || now - this.stepAt < 280) return;
    this.stepCarry = 0;
    this.stepAt = now;
    this.stepFlip = !this.stepFlip;
    this.audio.play(this.stepFlip ? 'step' : 'step2');
  }

  private syncSound(): void {
    const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
    const safe = player ? isSafe(this.mapData, player.x, player.y) : true;
    const region = regionFor(this.mapData.zoneId, safe);
    if (this.shoreZone !== this.mapData.zoneId) {
      this.shoreZone = this.mapData.zoneId;
      this.shore = coastDistance(this.mapData);
      this.firePoints = this.mapData.spawns
        .filter((spawn) => spawn.sprite === 'firepit' || spawn.sprite === 'forge')
        .map((spawn) => ({ x: spawn.x, y: spawn.y }));
    }
    const px = player?.x ?? this.mapData.bind.x;
    const py = player?.y ?? this.mapData.bind.y;
    let shoreTiles = 32767;
    if (this.shore) {
      const tx = Math.max(0, Math.min(this.mapData.width - 1, Math.floor(px / this.mapData.tileWidth)));
      const ty = Math.max(0, Math.min(this.mapData.height - 1, Math.floor(py / this.mapData.tileWidth)));
      shoreTiles = this.shore[ty * this.mapData.width + tx] ?? 32767;
    }
    let firePx: number | null = null;
    for (const fire of this.firePoints) {
      const distance = Math.hypot(fire.x - px, fire.y - py);
      if (firePx == null || distance < firePx) firePx = distance;
    }
    const outdoor = this.mapData.width >= 48 && this.mapData.height >= 48 && !this.mapData.zoneId.startsWith('room_');
    this.audio.setAtmosphere(atmosphereFor({ region, zoneId: this.mapData.zoneId, outdoor, shoreTiles, firePx }));
    this.region = region;
    this.audio.setPlace(region, this.mapData.zoneId);
    const fighting =
      !!player?.alive &&
      !this.state.dead &&
      this.state.actors.some((actor) => actor.kind === 'mob' && actor.alive && actor.hate.some((hate) => hate.id === player.id && hate.amount > 0));
    this.audio.setCombat(fighting);
  }

  private mountVoyage(): void {
    document.getElementById('voyage')?.remove();
    const root = document.createElement('div');
    root.id = 'voyage';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'voyage-title');
    root.innerHTML = `
      <div class="voyage-sky" aria-hidden="true"></div>
      <div class="voyage-chart" aria-hidden="true">
        <div class="land land-w"></div>
        <div class="land land-e"></div>
        <div class="route-dash"></div>
      </div>
      <div class="voyage-sea" aria-hidden="true">
        <div class="ship">
          <div class="sail"></div>
          <div class="mast"></div>
          <div class="hull"></div>
          <div class="wake"></div>
        </div>
      </div>
      <div class="voyage-card">
        <p id="voyage-title"></p>
        <p id="voyage-detail"></p>
        <button type="button" id="voyage-skip">Tap to come ashore</button>
      </div>`;
    const skip = (event: Event) => {
      event.preventDefault();
      if (this.crossing) this.crossing.skip = true;
    };
    root.addEventListener('pointerdown', skip);
    root.querySelector('#voyage-skip')?.addEventListener('click', skip);
    window.addEventListener('keydown', (event) => {
      if (!this.crossing || root.hidden) return;
      if (event.key === 'Escape' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        this.crossing.skip = true;
      }
    });
    document.body.appendChild(root);
    this.voyageEl = root;
  }

  private startCrossing(event: Extract<SimEvent, { type: 'voyage' }>): void {
    const root = this.voyageEl;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = reduce ? Math.min(event.ms, 700) : event.ms;
    root.style.setProperty('--voyage-ms', `${ms}ms`);
    const title = root.querySelector('#voyage-title');
    const detail = root.querySelector('#voyage-detail');
    if (title) title.textContent = event.title;
    if (detail) detail.textContent = event.detail;
    root.classList.remove('is-on');
    root.hidden = false;
    void root.offsetWidth;
    root.classList.add('is-on');
    this.crossing = { until: this.time.now + ms, skip: false };
    const map = this.zones[event.zoneId];
    if (map) {
      commitZone(this.state, this.content, map, event.x, event.y);
      this.mapData = map;
      this.api.map = map;
      this.mountMap(map.zoneId);
      const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
      if (player) this.followHero(player.x, player.y);
    }
    root.querySelector<HTMLButtonElement>('#voyage-skip')?.focus();
  }

  private endCrossing(): void {
    this.crossing = null;
    if (this.voyageEl) {
      this.voyageEl.classList.remove('is-on');
      this.voyageEl.hidden = true;
    }
  }

  private playEvents(events: SimEvent[]): void {
    const playerId = this.state.playerId;
    const died = events.some((event) => event.type === 'playerDeath');
    for (const event of events) {
      if (event.type === 'damage') {
        this.audio.play(event.targetId === playerId ? 'hurt' : 'hit');
        const view = this.views.get(event.targetId);
        const source = this.state.actors.find((actor) => actor.id === event.sourceId);
        const target = this.state.actors.find((actor) => actor.id === event.targetId);
        if (view) {
          view.flash = event.crit ? 1 : 0.7;
          if (source && target && !reduceMotion()) {
            const dx = target.x - source.x;
            const dy = target.y - source.y;
            const len = Math.hypot(dx, dy) || 1;
            const kick = event.crit ? 10 : 5;
            view.knockX = (dx / len) * kick;
            view.knockY = (dy / len) * kick;
          }
        }
        const critColor = '#f0c56a';
        const plain = event.targetId === playerId ? '#e15d4c' : '#f4f0e6';
        this.float(`${event.crit ? '' : ''}${event.amount}`, event.targetId, event.crit ? critColor : plain, event.crit ? 14 : 8);
        if (playerCombatShake(event, playerId) && !reduceMotion()) this.shakeMs = 160;
      } else if (event.type === 'miss') {
        this.audio.play('miss');
        this.float('miss', event.targetId, '#9aa3ad');
      } else if (event.type === 'heal') {
        this.float(`+${event.amount}`, event.targetId, '#7dcea0');
      } else if (event.type === 'coin') {
        this.audio.play('coin');
        if (event.x !== undefined && event.y !== undefined) this.flyCoin(event.x, event.y);
      } else if (event.type === 'drop') {
        this.audio.play(event.rarity === 'blue' || event.rarity === 'purple' || event.rarity === 'orange' ? 'chime' : 'loot');
        if (event.rarity === 'blue' || event.rarity === 'purple' || event.rarity === 'orange') this.rareBanner(event.name ?? 'A rare find', event.rarity);
      } else if (event.type === 'death') {
        this.audio.play('burst');
        const fallen = this.state.actors.find((actor) => actor.id === event.actorId);
        if (fallen && fallen.kind !== 'player') this.deathBurst(fallen.x, fallen.y);
      } else if (event.type === 'flourish') {
        this.flourish(event.style, event.x, event.y, event.x2, event.y2);
      } else if (event.type === 'level') {
        this.audio.play('level');
      } else if (event.type === 'aggro') {
        this.audio.play('aggro');
      } else if (event.type === 'playerDeath') {
        this.audio.play('death');
      } else if (event.type === 'bolt' || event.type === 'shot') {
        this.audio.play(event.type === 'shot' ? 'hit' : 'cast');
        const shot = event.type === 'shot';
        const dot = this.add.circle(event.fromX, event.fromY, shot ? 3 : 3, shot ? 0xe6c15a : 0xb7e3ff).setDepth(5000);
        this.bolts.push({ dot, x: event.fromX, y: event.fromY, tx: event.toX, ty: event.toY, t: 0, speed: shot ? 260 : 180 });
        if (shot) {
          const trail = this.add.graphics().setDepth(4990);
          trail.lineStyle(2, 0xe6c15a, 0.9);
          trail.lineBetween(event.fromX, event.fromY, event.toX, event.toY);
          this.fields.push({ g: trail, life: 360 });
        }
      } else if (event.type === 'field') {
        this.audio.play('snare');
        const g = this.add.graphics().setDepth(4500);
        g.lineStyle(2, 0xb7e3ff, 0.9);
        g.strokeCircle(event.x, event.y, event.radius);
        this.fields.push({ g, life: 520 });
      } else if (event.type === 'zone') {
        if (!died) this.audio.play('door');
        if (!this.swap && !this.crossing) {
          this.swap = { zoneId: event.zoneId, x: event.x, y: event.y, facing: event.facing, at: this.time.now, committed: false };
          this.fade.classList.add('on');
        }
      } else if (event.type === 'voyage') {
        this.startCrossing(event);
      } else if (event.type === 'seam') {
        if (!died) this.audio.play('door');
        this.fade.classList.add('on');
        this.time.delayedCall(200, () => this.fade.classList.remove('on'));
      } else if (event.type === 'bark') {
        this.bubble(event.text, event.actorId);
        if (event.text === 'Hold the gate!' || event.text === 'Hold the breach!') this.gateToast(event.text);
      } else if (event.type === 'siege') {
        this.siegeBanner(event.text, event.tone);
      } else if (event.type === 'swing') {
        const view = this.views.get(event.actorId);
        if (view) view.lunge = 1;
      }
    }
  }

  private gateToast(text = 'Hold the gate!'): void {
    const banner = document.getElementById('siege-banner');
    if (banner && !banner.hidden && /siege breach|breach is held|seals the breach/i.test(banner.textContent ?? '')) return;
    this.siegeBanner(text, 'alert');
  }

  private siegeBanner(text: string, tone: 'alert' | 'reward' = 'alert'): void {
    let banner = document.getElementById('siege-banner');
    if (!banner) {
      banner = document.createElement('p');
      banner.id = 'siege-banner';
      banner.className = 'siege-banner';
      document.getElementById('app')?.appendChild(banner);
    }
    banner.dataset.tone = tone;
    banner.textContent = text;
    banner.hidden = false;
    window.setTimeout(() => {
      if (banner && banner.textContent === text) banner.hidden = true;
    }, 4200);
  }

  private bubble(text: string, actorId: string): void {
    const actor = this.state.actors.find((entry) => entry.id === actorId);
    if (!actor || this.floaters.length > 8) return;
    const live = this.floaters.filter((floater) => floater.vy === 0);
    if (live.length >= 2) return;
    const nearby = live.some((floater) => Math.hypot(floater.text.x - actor.x, floater.text.y - (actor.y - 54)) < 46);
    if (nearby && live.length >= 1) return;
    const lift = live.length * 22;
    const shift = live.length === 0 ? 0 : actor.x >= (live[0]?.text.x ?? actor.x) ? 28 : -28;
    const zoom = this.cam.zoom || 1;
    const label = this.add.text(actor.x + shift, actor.y - 54 - lift, text, {
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      fontSize: '11px',
      color: '#1c1418',
      backgroundColor: '#f4f0e6',
      padding: { x: 4, y: 3 },
      wordWrap: { width: Math.round(140 * zoom) },
      align: 'center',
    });
    label.setOrigin(0.5, 1);
    label.setScale(1 / zoom);
    label.setDepth(6100);
    this.floaters.push({ text: label, life: 2600, vy: 0 });
  }

  private syncBreachArt(): void {
    this.breachArt.clear();
    const siege = this.state.siege;
    if (!siege?.active || siege.zoneId !== this.mapData.zoneId) return;
    const tw = this.mapData.tileWidth;
    const flicker = Math.floor(this.time.now / 140) % 2 === 0;
    siege.tiles.forEach((tile, index) => {
      const x = tile.tx * tw;
      const y = tile.ty * tw;
      this.breachArt.fillStyle(flicker ? 0xffe08a : 0xe8a24a, 0.9);
      this.breachArt.fillRect(x + 6 + (index % 2), y + 3, 2, 2);
      this.breachArt.fillStyle(0xfff4c8, flicker ? 0.7 : 0.35);
      this.breachArt.fillRect(x + 10, y + 1, 1, 1);
    });
  }

  private strokeRingArc(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    rx: number,
    ry: number,
    start: number,
    end: number,
    color: number,
    alpha: number,
    width: number,
  ): void {
    g.lineStyle(width, color, alpha);
    g.beginPath();
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = start + ((end - start) * i) / steps;
      const px = x + Math.cos(t) * rx;
      const py = y + Math.sin(t) * ry;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokePath();
  }

  private float(text: string, actorId: string, color: string, size = 8): void {
    const actor = this.state.actors.find((entry) => entry.id === actorId);
    if (!actor || this.floaters.length > 24) return;
    const label = this.add.text(actor.x, actor.y - 28, text, {
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
      fontSize: `${size}px`,
      color,
      stroke: '#1c1418',
      strokeThickness: size > 10 ? 4 : 2,
      resolution: 2,
    });
    label.setOrigin(0.5, 1);
    label.setScale(1 / (this.cam.zoom || 1));
    label.setDepth(6000);
    this.floaters.push({ text: label, life: 700, vy: -18 });
  }

  private animateBolts(delta: number): void {
    for (const bolt of this.bolts) {
      bolt.t += delta / bolt.speed;
      const k = Math.min(1, bolt.t);
      bolt.dot.setPosition(bolt.x + (bolt.tx - bolt.x) * k, bolt.y + (bolt.ty - bolt.y) * k);
    }
    this.bolts = this.bolts.filter((bolt) => {
      if (bolt.t < 1) return true;
      bolt.dot.destroy();
      return false;
    });
    for (const field of this.fields) {
      field.life -= delta;
      field.g.setAlpha(Math.max(0, field.life / 520));
    }
    this.fields = this.fields.filter((field) => {
      if (field.life > 0) return true;
      field.g.destroy();
      return false;
    });
  }

  private animateFloaters(delta: number): void {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const floater = this.floaters[i];
      floater.life -= delta;
      floater.text.y += (floater.vy * delta) / 1000;
      floater.text.setScale(1 / (this.cam.zoom || 1));
      if (floater.vy === 0) {
        const zoom = this.cam.zoom || 1;
        const minScreenY = 248;
        const screenY = (floater.text.y - this.cam.worldView.y) * zoom;
        if (screenY < minScreenY) floater.text.y = this.cam.worldView.y + minScreenY / zoom;
      }
      floater.text.setAlpha(Math.max(0, floater.life / 700));
      if (floater.life <= 0) {
        floater.text.destroy();
        this.floaters.splice(i, 1);
      }
    }
    const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      coin.life += delta;
      const t = Math.min(1, coin.life / 420);
      if (player) {
        coin.sprite.x += (player.x - coin.sprite.x) * Math.min(1, delta / 180);
        coin.sprite.y += (player.y - 16 - coin.sprite.y) * Math.min(1, delta / 180);
      }
      coin.sprite.setAlpha(1 - t);
      if (t >= 1) {
        coin.sprite.destroy();
        this.coins.splice(i, 1);
      }
    }
  }

  /** Ground-level heroes slip behind roof eaves and house fronts; rooftop walks stay clear. */
  private syncEaves(): void {
    const player = this.state.actors.find((actor) => actor.id === this.state.playerId);
    if (!player || elevatedAt(this.mapData, player.x, player.y, actorHigh(this.mapData, player))) {
      this.eaveImage?.setVisible(false);
      return;
    }
    const tiles = this.textures.get('tiles').getSourceImage() as CanvasImageSource;
    const canvas = this.eaveCanvas ?? document.createElement('canvas');
    const view = this.cam.worldView;
    const pad = 48;
    const mapW = this.mapData.width * this.mapData.tileWidth;
    const mapH = this.mapData.height * this.mapData.tileWidth;
    const vx = Math.max(0, Math.floor(view.x - pad));
    const vy = Math.max(0, Math.floor(view.y - pad));
    const vw = Math.min(mapW - vx, Math.ceil(view.width + pad * 2));
    const vh = Math.min(mapH - vy, Math.ceil(view.height + pad * 2));
    canvas.width = Math.max(2, vw);
    canvas.height = Math.max(2, vh);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const tw = this.mapData.tileWidth;
    const tx0 = Math.max(0, Math.floor(vx / tw) - 1);
    const ty0 = Math.max(0, Math.floor(vy / tw) - 1);
    const tx1 = Math.min(this.mapData.width - 1, Math.ceil((vx + vw) / tw) + 1);
    const ty1 = Math.min(this.mapData.height - 1, Math.ceil((vy + vh) / tw) + 1);
    const cols = 8;
    const margin = 1;
    const spacing = 2;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (!eaveCoversTile(this.mapData, tx, ty, player.x, player.y)) continue;
        const id = this.mapData.ground[ty * this.mapData.width + tx] ?? 0;
        const index = Math.max(0, id - 1);
        const sx = margin + (index % cols) * (tw + spacing);
        const sy = margin + Math.floor(index / cols) * (tw + spacing);
        ctx.drawImage(tiles, sx, sy, tw, tw, tx * tw - vx, ty * tw - vy, tw, tw);
      }
    }
    this.eaveCanvas = canvas;
    if (this.textures.exists('eave-overlay')) this.textures.remove('eave-overlay');
    this.textures.addCanvas('eave-overlay', canvas);
    this.eaveImage?.destroy();
    this.eaveImage = this.add.image(vx, vy, 'eave-overlay').setOrigin(0, 0).setDepth(player.y + 6);
    this.eaveImage.setVisible(true);
  }

  /** Street-level actors pass under the deck; elevated actors stay above it. */
  private syncWalkways(): void {
    const under = this.mapData.under;
    const groundActors = this.state.actors.filter((actor) => actor.alive && !actor.dormant && !actorHigh(this.mapData, actor));
    const nearWalk = groundActors.some((actor) => {
      const tx = Math.floor(actor.x / this.mapData.tileWidth);
      const ty = Math.floor(actor.y / this.mapData.tileWidth);
      for (let oy = -2; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (under?.[(ty + oy) * this.mapData.width + (tx + ox)]) return true;
        }
      }
      return false;
    });
    if (!under || !nearWalk) {
      this.walkImage?.setVisible(false);
      this.walkStamp = '';
      return;
    }
    const view = this.cam.worldView;
    const pad = 48;
    const mapW = this.mapData.width * this.mapData.tileWidth;
    const mapH = this.mapData.height * this.mapData.tileWidth;
    const vx = Math.max(0, Math.floor(view.x - pad));
    const vy = Math.max(0, Math.floor(view.y - pad));
    const vw = Math.max(2, Math.min(mapW - vx, Math.ceil(view.width + pad * 2)));
    const vh = Math.max(2, Math.min(mapH - vy, Math.ceil(view.height + pad * 2)));
    const tw = this.mapData.tileWidth;
    let coverY = 0;
    const nearKeys: string[] = [];
    for (const actor of groundActors) {
      const atx = Math.floor(actor.x / tw);
      const aty = Math.floor(actor.y / tw);
      let hit = false;
      for (let oy = -2; oy <= 1 && !hit; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const tx = atx + ox;
          const ty = aty + oy;
          if (tx < 0 || ty < 0 || tx >= this.mapData.width || ty >= this.mapData.height) continue;
          if (under[ty * this.mapData.width + tx]) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) continue;
      coverY = Math.max(coverY, actor.y);
      nearKeys.push(`${actor.id}:${Math.round(actor.x)}:${Math.round(actor.y)}`);
    }
    const stamp = `${this.mapData.zoneId}:${vx},${vy},${vw}x${vh}:${nearKeys.join('|')}`;
    if (stamp === this.walkStamp && this.walkImage) {
      this.walkImage.setVisible(true);
      this.walkImage.setDepth(coverY + 6);
      return;
    }
    const canvas = this.walkCanvas ?? document.createElement('canvas');
    const resized = canvas.width !== vw || canvas.height !== vh;
    if (resized) {
      canvas.width = vw;
      canvas.height = vh;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const actor of groundActors) {
      const atx = Math.floor(actor.x / tw);
      const aty = Math.floor(actor.y / tw);
      for (let ty = aty - 2; ty <= aty + 1; ty++) {
        for (let tx = atx - 1; tx <= atx + 1; tx++) {
          if (tx < 0 || ty < 0 || tx >= this.mapData.width || ty >= this.mapData.height) continue;
          if (!under[ty * this.mapData.width + tx]) continue;
          const id = this.mapData.ground[ty * this.mapData.width + tx] ?? 0;
          const ox = tx * tw - vx;
          const oy = ty * tw - vy;
          const rampart = id >= 406 && id <= 457;
          ctx.fillStyle = rampart ? '#8a7d72' : '#8d5a38';
          ctx.fillRect(ox + 1, oy + 1, tw - 2, 11);
          ctx.fillStyle = rampart ? '#d2c3b2' : '#c48e58';
          for (let lx = 2; lx < tw - 2; lx += 4) ctx.fillRect(ox + lx, oy + 2, 1, 9);
          ctx.fillStyle = '#2a1c12';
          ctx.fillRect(ox, oy, 1, tw);
          ctx.fillRect(ox + tw - 1, oy, 1, tw);
        }
      }
    }
    for (const actor of groundActors) {
      const atx = Math.floor(actor.x / tw);
      const aty = Math.floor(actor.y / tw);
      if (under[aty * this.mapData.width + atx]) continue;
      const scale = actor.scale || 1;
      const bodyW = Math.round(22 * scale);
      const bodyH = Math.round(28 * scale);
      const label = this.views.get(actor.id)?.label;
      const showName = Boolean(label?.visible && label.text);
      const zoom = this.cam.zoom || 1;
      const nameW = showName && label ? Math.ceil(label.width / zoom) + 8 : 0;
      const nameH = showName && label ? Math.ceil(label.height / zoom) + 4 : 0;
      const clearW = Math.max(bodyW, nameW);
      const clearH = bodyH + nameH;
      ctx.clearRect(Math.round(actor.x - vx - clearW / 2), Math.round(actor.y - vy - clearH + 4), clearW, clearH + 10);
    }
    this.walkCanvas = canvas;
    let texture = this.textures.exists('walk-overlay') ? (this.textures.get('walk-overlay') as Phaser.Textures.CanvasTexture) : null;
    if (!texture || resized || texture.getCanvas() !== canvas) {
      this.walkImage?.destroy();
      this.walkImage = undefined;
      if (this.textures.exists('walk-overlay')) this.textures.remove('walk-overlay');
      texture = this.textures.addCanvas('walk-overlay', canvas);
    } else {
      texture.refresh();
    }
    if (!this.walkImage) this.walkImage = this.add.image(vx, vy, 'walk-overlay').setOrigin(0, 0);
    else this.walkImage.setTexture('walk-overlay').setPosition(vx, vy);
    this.walkImage.setDepth(coverY + 6);
    this.walkImage.setVisible(true);
    this.walkStamp = stamp;
  }

  private bakeGround(waterFrame = this.waterFrame || 7): void {
    const tiles = this.textures.get('tiles').getSourceImage() as CanvasImageSource;
    const canvas = this.groundCanvas ?? document.createElement('canvas');
    const view = this.cam?.worldView;
    const pad = 96;
    const mapW = this.mapData.width * this.mapData.tileWidth;
    const mapH = this.mapData.height * this.mapData.tileWidth;
    const vx = Math.max(0, Math.floor((view?.x ?? 0) - pad));
    const vy = Math.max(0, Math.floor((view?.y ?? 0) - pad));
    const vw = Math.min(mapW - vx, Math.ceil((view?.width ?? 960) + pad * 2));
    const vh = Math.min(mapH - vy, Math.ceil((view?.height ?? 640) + pad * 2));
    canvas.width = Math.max(2, vw);
    canvas.height = Math.max(2, vh);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    paintAutotiledGround(ctx, this.mapData.ground, this.mapData.width, this.mapData.height, tiles, waterFrame, { x: vx, y: vy, w: canvas.width, h: canvas.height }, this.mapData.under);
    if (this.state.siege?.active && this.state.siege.zoneId === this.mapData.zoneId) {
      drawBreachOverlay(ctx, this.state.siege.tiles, { x: vx, y: vy }, this.mapData.tileWidth, this.mapData);
    }
    this.groundCanvas = canvas;
    if (this.textures.exists(this.groundTextureKey)) this.textures.remove(this.groundTextureKey);
    this.textures.addCanvas(this.groundTextureKey, canvas);
    this.groundImage?.destroy();
    this.groundImage = this.add.image(vx, vy, this.groundTextureKey).setOrigin(0, 0).setDepth(0);
    const siegeKey = this.state.siege?.active ? `siege:${this.state.siege.startedAt}` : 'siege:off';
    this.groundView = `${vx},${vy},${canvas.width},${canvas.height},${waterFrame},${siegeKey}`;
    this.waterFrame = waterFrame;
    this.groundLayer?.setVisible(false);
  }

  private groundCoversView(): boolean {
    if (!this.groundImage || !this.groundCanvas) return false;
    const view = this.cam.worldView;
    const x = this.groundImage.x;
    const y = this.groundImage.y;
    return view.x >= x - 1 && view.y >= y - 1 && view.right <= x + this.groundCanvas.width + 1 && view.bottom <= y + this.groundCanvas.height + 1;
  }

  private animateWater(_delta: number): void {
    const showA = Math.floor(this.time.now / 480) % 2 === 0;
    const next = showA ? 7 : 8;
    const siegeKey = this.state.siege?.active ? `siege:${this.state.siege.startedAt}` : 'siege:off';
    if (this.waterFrame === next && this.groundCoversView() && this.groundView.endsWith(siegeKey)) return;
    this.bakeGround(next);
  }

  private animateSnow(delta: number): void {
    const calm = new Set(['eldenmoor', 'elden_inn', 'elden_wizard', 'elden_shop', 'valdoria', 'blackice1', 'blackice2', 'blackice3', 'elden_outskirts', 'mistwood', 'ashen_fields', 'kharn_dolum', 'dark_lands', 'illindral', 'gloomreach']);
    const vaelRoom = this.mapData.zoneId.startsWith('room_elden_outskirts') || this.mapData.zoneId.startsWith('room_mistwood') || this.mapData.zoneId.startsWith('room_ashen') || this.mapData.zoneId.startsWith('room_kharn') || this.mapData.zoneId.startsWith('room_dark') || this.mapData.zoneId.startsWith('room_illindral') || this.mapData.zoneId.startsWith('room_gloom') || this.mapData.zoneId.startsWith('ill_') || this.mapData.zoneId.startsWith('rot_') || this.mapData.zoneId.startsWith('kharn_');
    if (calm.has(this.mapData.zoneId) || vaelRoom) {
      this.snow.clear();
      return;
    }
    const view = this.cam.worldView;
    this.snow.clear();
    this.snow.fillStyle(0xf7fbfe, 0.8);
    for (const flake of this.flakes) {
      flake.y += (flake.v * delta) / 1000;
      flake.x += (flake.s * delta) / 1000;
      if (flake.y > view.bottom) flake.y = view.top;
      if (flake.x > view.right) flake.x = view.left;
      this.snow.fillRect(Math.round(flake.x), Math.round(flake.y), flake.s > 1 ? 2 : 1, flake.s > 1 ? 2 : 1);
    }
  }

  private syncGround(): void {
    const live = new Set<string>();
    for (const pile of this.state.ground) {
      live.add(pile.id);
      let sprite = this.groundViews.get(pile.id);
      if (!sprite) {
        sprite = this.add.sprite(pile.x, pile.y, 'props', pile.itemId ? 'pouch' : 'coins');
        sprite.setOrigin(0.5, 1);
        this.groundViews.set(pile.id, sprite);
      }
      const bob = pile.ageMs < 480 ? Math.sin((pile.ageMs / 480) * Math.PI) * (reduceMotion() ? 2 : 10) : 0;
      sprite.setPosition(pile.x, pile.y - bob);
      sprite.setDepth(pile.y);
      sprite.setVisible(pile.ageMs > 40 || pile.chest === true || pile.cache === true);
      if (pile.chest || pile.cache) {
        sprite.setFrame('pouch');
        sprite.setTint(0xf0c56a);
        sprite.setScale(1.35);
      } else {
        sprite.clearTint();
        sprite.setScale(1);
        if (pile.itemId) sprite.setFrame('pouch');
        else sprite.setFrame('coins');
      }
      const rare = pile.rarity === 'blue' || pile.rarity === 'purple' || pile.rarity === 'orange';
      let beam = this.beams.find((entry) => entry.id === pile.id);
      if (rare && !beam) {
        const g = this.add.graphics().setDepth(pile.y - 1);
        this.beams.push({ g, id: pile.id });
        beam = this.beams[this.beams.length - 1];
      }
      if (beam) {
        const color = pile.rarity === 'orange' ? 0xe8943a : pile.rarity === 'purple' ? 0xb06ad6 : 0x4aa3e8;
        beam.g.clear();
        beam.g.fillStyle(color, 0.45);
        const height = pile.rarity === 'orange' ? 64 : pile.rarity === 'purple' ? 48 : 36;
        beam.g.fillRect(pile.x - 2, pile.y - height, 4, height);
      }
    }
    for (const [id, sprite] of this.groundViews) {
      if (!live.has(id)) {
        sprite.destroy();
        this.groundViews.delete(id);
      }
    }
    this.beams = this.beams.filter((beam) => {
      if (live.has(beam.id)) return true;
      beam.g.destroy();
      return false;
    });
  }

  private syncActors(alpha: number): void {
    const state = this.state;
    const live = new Set(state.actors.map((actor) => actor.id));
    for (const [id, view] of this.views) {
      if (live.has(id)) continue;
      view.sprite.destroy();
      view.shadow.destroy();
      view.label.destroy();
      for (const layer of view.layers) layer.destroy();
      this.views.delete(id);
    }
    for (const actor of state.actors) {
      let view = this.views.get(actor.id);
      if (!view) {
      const personSprite = Boolean(atlas.people?.rows[actor.sprite]);
      const wolf = actor.kind === 'mob' && !(actor.ally && personSprite);
      const hero = actor.kind === 'player' && !!atlas.hero;
      const person = (actor.kind === 'npc' || actor.ally === true) && personSprite;
        const shadow = this.add.ellipse(actor.x, actor.y, wolf ? 14 : 16, 5, 0x1a1614, 0.35);
        const key = hero ? 'hero' : person ? 'people' : 'actors';
        const sprite = this.add.sprite(actor.x, actor.y, key, 0);
        sprite.setOrigin(0.5, hero || person ? 36 / 40 : wolf ? 18 / 24 : 22 / 24);
        const layers: Phaser.GameObjects.Sprite[] = [];
        if (hero) {
          for (let i = 0; i < 6; i++) {
            const layer = this.add.sprite(actor.x, actor.y, 'hero', 0);
            layer.setOrigin(0.5, 36 / 40);
            layer.setVisible(false);
            layers.push(layer);
          }
        }
        const label = this.add.text(actor.x, actor.y, actor.kind === 'player' ? '' : actor.name, {
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
          fontSize: '14px',
          color: '#f4f0e6',
          stroke: '#1c1418',
          strokeThickness: 3,
          resolution: 2,
        });
        label.setOrigin(0.5, 1);
        view = { sprite, shadow, label, prevX: actor.x, prevY: actor.y, flash: 0, lunge: 0, knockX: 0, knockY: 0, layers, sitAt: 0, standAt: 0, dieAt: 0, wasDown: false, wasDead: false };
        this.views.set(actor.id, view);
      }
      if (actor.dormant) {
        view.sprite.setVisible(false);
        view.shadow.setVisible(false);
        view.label.setVisible(false);
        for (const layer of view.layers) layer.setVisible(false);
        continue;
      }
      const snapped = Math.hypot(actor.x - view.prevX, actor.y - view.prevY) > 48;
      const x = snapped ? actor.x : view.prevX + (actor.x - view.prevX) * alpha;
      const y = snapped ? actor.y : view.prevY + (actor.y - view.prevY) * alpha;
      if (snapped) {
        view.prevX = actor.x;
        view.prevY = actor.y;
      }
      const facing = actor.facing;
      const lunge = view.lunge * 5;
      const ox = (facing === 'e' ? lunge : facing === 'w' ? -lunge : 0) + view.knockX;
      const oy = (facing === 's' ? lunge : facing === 'n' ? -lunge : 0) + view.knockY;
      view.lunge = Math.max(0, view.lunge - 0.12);
      view.knockX *= 0.72;
      view.knockY *= 0.72;
      const bodyScale = actor.scale || 1;
      view.sprite.setScale(bodyScale);
      view.shadow.setScale(bodyScale);
      const petResting = actor.pet && state.petStance === 'sit' && state.petOrder !== 'attack' && !state.petFocus;
      view.sprite.setPosition(Math.round(x + ox), Math.round(y + oy + (petResting ? 3 : 0)));
      view.shadow.setPosition(Math.round(x), Math.round(y));
      const lifted = elevatedAt(this.mapData, actor.x, actor.y, actorHigh(this.mapData, actor)) ? 28 : 0;
      view.sprite.setDepth(y + lifted);
      view.shadow.setDepth(y - 0.2 + lifted);
      const moving = Math.hypot(actor.x - view.prevX, actor.y - view.prevY) > 0.15;
      const wet = actor.alive && isSwimming(this.mapData, actor.x, actor.y);
      const heroSheet = actor.kind === 'player' ? atlas.hero : undefined;
      const personSheet = (actor.kind === 'npc' || actor.ally) && atlas.people?.rows[actor.sprite] !== undefined ? atlas.people : undefined;
      const detailed = heroSheet ?? personSheet;
      const petSwim = actor.pet && wet && !detailed;
      const bodyKey = detailed ? (actor.kind === 'player' ? 'hero' : 'people') : petSwim ? 'actors-swim' : 'actors';
      if (view.sprite.texture.key !== bodyKey) view.sprite.setTexture(bodyKey);
      const dirIndex = Math.max(0, (detailed ?? atlas.actors).dirs.indexOf(facing));
      const now = this.time.now;
      let pose = 0;
      if (detailed && actor.kind === 'player') {
        const dead = state.dead || !actor.alive;
        const down = state.sitting && !dead && !wet;
        if (dead && !view.wasDead) view.dieAt = now;
        if (down && !view.wasDown) view.sitAt = now;
        if (!down && !dead && view.wasDown) view.standAt = now;
        view.wasDead = dead;
        view.wasDown = down;
        const poses = atlas.hero?.poses ?? [];
        const at = (name: string, fallback: number) => {
          const index = poses.indexOf(name);
          return index >= 0 ? index : fallback;
        };
        if (dead) pose = now - view.dieAt < 280 ? at('fall', 0) : at('dead', 0);
        else if (wet) pose = at('swim0', 0) + (Math.floor(state.timeMs / 180) % 2);
        else if (down) pose = now - view.sitAt < 220 ? at('crouch', 0) : at('sit', 0);
        else if (now - view.standAt < 220) pose = at('crouch', 0);
        else if (moving) pose = 2 + (Math.floor(state.timeMs / 180) % 2);
        else pose = Math.floor(state.timeMs / 700) % 2;
      } else if (detailed) {
        pose = moving ? 2 + (Math.floor(state.timeMs / 180) % 2) : Math.floor(state.timeMs / 700) % 2;
      }
      const frame = detailed ? pose : wet || moving ? Math.floor(state.timeMs / (wet ? 180 : 160)) % 2 : 0;
      const sheet = detailed ?? atlas.actors;
      const row = sheet.rows[actor.sprite] ?? 0;
      const cols = sheet.dirs.length * sheet.framesPerDir;
      view.sprite.setFrame(row * cols + dirIndex * sheet.framesPerDir + frame);
      view.shadow.setAlpha(wet ? 0.35 : 1);
      const corpse = !actor.alive && actor.kind === 'mob';
      view.sprite.setVisible(!corpse || actor.corpseMs > 0);
      view.shadow.setVisible(view.sprite.visible);
      const sneaking = actor.kind === 'player' && state.sneakMs > 0;
      view.sprite.setAlpha(corpse ? 0.55 : sneaking ? 0.35 : 1);
      if (view.flash > 0) {
        view.sprite.setTintFill(0xfff4ea);
        view.flash = Math.max(0, view.flash - 0.15);
      } else if (actor.slowMs > 0) {
        view.sprite.setTint(0x9fd4ff);
      } else {
        view.sprite.clearTint();
      }
      const visuals = actor.kind === 'player' && atlas.hero ? playerVisuals(state, this.content) : [];
      view.layers.forEach((layer, index) => {
        const visual = visuals[index];
        const gearRow = visual && atlas.hero ? atlas.hero.rows[visual.row] : undefined;
        if (!visual || gearRow === undefined || !atlas.hero) {
          layer.setVisible(false);
          return;
        }
        const gearCols = atlas.hero.dirs.length * atlas.hero.framesPerDir;
        layer.setVisible(view.sprite.visible);
        layer.setAlpha(view.sprite.alpha);
        layer.setFrame(gearRow * gearCols + dirIndex * atlas.hero.framesPerDir + frame);
        layer.setPosition(view.sprite.x, view.sprite.y);
        layer.setScale(bodyScale);
        layer.setDepth(y + lifted + 1 + index * 0.01);
      });
      const showLabel =
        actor.kind === 'npc' ||
        (actor.kind === 'mob' && actor.alive && (state.targetId === actor.id || actor.hate.length > 0));
      view.label.setVisible(showLabel && view.sprite.visible);
      if (showLabel) {
        view.label.setScale(1 / (this.cam.zoom || 1));
        let labelY = y - (actor.kind === 'mob' ? 20 : 28) * bodyScale;
        let labelX = x;
        if (actor.kind === 'npc') {
          let stack = 0;
          for (const other of state.actors) {
            if (other.id === actor.id || other.kind !== 'npc' || !other.alive) continue;
            if (Math.hypot(other.x - actor.x, other.y - actor.y) < 42 && (other.x < actor.x || (other.x === actor.x && other.y < actor.y))) stack += 1;
          }
          labelY -= stack * 13;
          if (stack) labelX += stack % 2 === 0 ? -10 : 10;
        }
        view.label.setPosition(Math.round(labelX), Math.round(labelY));
        view.label.setDepth(y + lifted + 2);
        if (actor.kind === 'mob') {
          const gap = actor.level - state.level;
          const color = gap <= -4 ? '#9aa3ad' : gap === -3 ? '#6dba74' : gap === -2 ? '#7ec8e3' : gap === -1 ? '#6ea0e0' : gap === 0 ? '#f4f0e6' : gap <= 2 ? '#e6c15a' : '#e15d4c';
          view.label.setColor(color);
          view.label.setText(actor.name);
        }
      }
    }

    this.syncEaves();
    this.syncWalkways();
    this.syncBreachArt();

    this.bracket.clear();
    this.bracketBack.clear();
    const target = state.actors.find((actor) => actor.id === state.targetId && actor.alive);
    if (target) {
      const view = this.views.get(target.id);
      const x = view ? view.sprite.x : target.x;
      const y = view ? view.sprite.y : target.y;
      const gap = target.kind === 'mob' ? target.level - state.level : 0;
      const color = gap <= -4 ? 0x9aa3ad : gap === -3 ? 0x6dba74 : gap === -2 ? 0x7ec8e3 : gap === -1 ? 0x6ea0e0 : gap === 0 ? 0xf4f0e6 : gap <= 2 ? 0xe6c15a : 0xe15d4c;
      const pulse = 0.55 + 0.45 * Math.sin(this.time.now / 160);
      const tall = (target.scale ?? 1) > 1.05 || target.kind === 'npc' || target.kind === 'player';
      const rx = tall ? 18 : 16;
      const ry = tall ? 8 : 7;
      this.bracketBack.setDepth(y - 4);
      this.bracket.setDepth(y + 3);
      this.strokeRingArc(this.bracketBack, x, y + 1, rx + 3, ry + 1, Math.PI, Math.PI * 2, 0x1c1418, 0.28 * pulse, 5);
      this.strokeRingArc(this.bracketBack, x, y + 1, rx, ry, Math.PI, Math.PI * 2, color, 0.34 * pulse, 2);
      this.strokeRingArc(this.bracket, x, y + 1, rx + 3, ry + 1, 0, Math.PI, 0x1c1418, 0.55, 6);
      this.strokeRingArc(this.bracket, x, y + 1, rx, ry, 0, Math.PI, color, 1, 3);
    }

    const player = state.actors.find((actor) => actor.id === state.playerId);
    if (!player) return;
    const view = this.views.get(player.id);
    const px = view ? view.sprite.x : player.x;
    const py = view ? view.sprite.y : player.y;
    this.followHero(px, py);
    if (this.shakeMs > 0) {
      if (reduceMotion()) this.shakeMs = 0;
      else {
        this.shakeMs = Math.max(0, this.shakeMs - 16);
        const mag = 2.2 * (this.shakeMs / 160);
        this.cam.scrollX += Math.sin(this.time.now * 0.09) * mag;
        this.cam.scrollY += Math.cos(this.time.now * 0.08) * mag;
      }
    }
    this.syncScenery();

    const fire = Math.floor(this.time.now / 180) % 2 === 0 ? 'firepit' : 'firepit_b';
    const hop = Math.floor(this.time.now / 480) % 2 === 0;
    for (const sprite of this.propSprites) {
      const frame = sprite.frame.name;
      if (frame === 'firepit' || frame === 'firepit_b') sprite.setFrame(fire);
      if (typeof frame === 'string' && frame.startsWith('horse_')) {
        const base = frame.endsWith('_b') ? frame.slice(0, -2) : frame;
        const next = hop ? `${base}_b` : base;
        if (this.textures.get('props').has(next)) sprite.setFrame(next);
      }
    }
  }

  /** Center a small room, or the hero, and keep a chosen zoom across maps. */
  private followHero(px: number, py: number): void {
    const mapW = this.mapData.width * this.mapData.tileWidth;
    const mapH = this.mapData.height * this.mapData.tileWidth;
    const viewW = this.scale.width;
    const viewH = this.scale.height;
    const clear = clearRect(viewW, viewH, this.hudBlocks());
    this.zoom = zoomForPlace(this.state.cameraZoom, { mapW, mapH, viewW, viewH, clear });
    const scroll = followScroll({
      heroX: px,
      heroY: py,
      mapW,
      mapH,
      viewW,
      viewH,
      zoom: this.zoom || 1,
      clear,
    });
    this.cam.useBounds = false;
    this.applyZoom();
    this.cam.setScroll(scroll.scrollX, scroll.scrollY);
  }

  private flyCoin(x: number, y: number): void {
    if (!this.textures.exists('props')) return;
    const sprite = this.add.sprite(x, y, 'props', 'coins').setDepth(6000).setScale(1);
    this.coins.push({ sprite, life: 0 });
  }

  private deathBurst(x: number, y: number): void {
    const g = this.add.graphics().setDepth(5200);
    g.fillStyle(0xf4efe6, 0.9);
    const n = reduceMotion() ? 4 : 10;
    for (let i = 0; i < n; i++) {
      const angle = (i / n) * Math.PI * 2;
      g.fillCircle(x + Math.cos(angle) * 8, y - 10 + Math.sin(angle) * 6, 2);
    }
    this.fields.push({ g, life: 420 });
  }

  private flourish(style: string, x: number, y: number, x2: number, y2: number): void {
    const g = this.add.graphics().setDepth(5300);
    const color = style === 'fire' ? 0xe25b2a : style === 'smite' ? 0xf0c56a : style === 'shot' ? 0xe6c15a : style === 'frost' ? 0x9fd4ff : 0xf4efe6;
    g.lineStyle(style === 'fire' ? 3 : 2, color, 0.95);
    if (style === 'fire' || style === 'cleave' || style === 'arc') g.strokeCircle(x2, y2, style === 'fire' ? 28 : 18);
    else g.lineBetween(x, y - 12, x2, y2 - 8);
    this.fields.push({ g, life: style === 'fire' ? 520 : 360 });
    this.audio.play(style === 'fire' ? 'cast' : style === 'frost' ? 'snare' : 'hit');
  }

  private rareBanner(name: string, rarity: string): void {
    let banner = document.getElementById('loot-banner');
    if (!banner) {
      banner = document.createElement('p');
      banner.id = 'loot-banner';
      banner.className = 'loot-banner';
      document.getElementById('app')?.appendChild(banner);
    }
    banner.dataset.rarity = rarity;
    banner.textContent = rarity === 'orange' ? `Legendary: ${name}` : rarity === 'purple' ? `Epic: ${name}` : `Rare: ${name}`;
    banner.hidden = false;
    window.setTimeout(() => {
      if (banner) banner.hidden = true;
    }, 2200);
  }

  private ensureGlowTexture(): void {
    if (this.textures.exists('lamp-glow')) return;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, 'rgba(255, 176, 84, 0.55)');
    glow.addColorStop(0.34, 'rgba(232, 132, 52, 0.26)');
    glow.addColorStop(0.7, 'rgba(196, 98, 36, 0.08)');
    glow.addColorStop(1, 'rgba(180, 84, 28, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 128, 128);
    this.textures.addCanvas('lamp-glow', canvas);
    this.textures.get('lamp-glow').setFilter(Phaser.Textures.FilterMode.LINEAR);
  }

  private collectLamps(): void {
    prepareCityGates(this.mapData);
    const lamps: { x: number; y: number; r: number }[] = [];
    const torches: { x: number; y: number }[] = [];
    // Lit window panes only. Wall, roof, and door tiles stay dark.
    const windows = new Set([12, 31, 68, 78, 88, 104, 131]);
    for (const spawn of this.mapData.spawns) {
      if (spawn.sprite === 'brazier' || spawn.sprite === 'firepit' || spawn.sprite === 'forge') {
        lamps.push({ x: spawn.x, y: spawn.y - 10, r: spawn.sprite === 'brazier' ? 28 : 34 });
      }
    }
    const tw = this.mapData.tileWidth;
    for (const post of zoneTorchPosts(this.mapData)) torches.push(post);
    for (let ty = 0; ty < this.mapData.height; ty++) {
      for (let tx = 0; tx < this.mapData.width; tx++) {
        const id = this.mapData.ground[ty * this.mapData.width + tx] ?? 0;
        if (windows.has(id)) lamps.push({ x: tx * tw + 8, y: ty * tw + 8, r: 14 });
      }
    }
    for (const torch of torches) lamps.push({ x: torch.x, y: torch.y - 3, r: 34 });
    this.torchMarks = torches;
    this.lampPoints = lamps;
  }

  private syncNightLook(): void {
    if (!this.nightWash || !this.nightLights || !this.nightGates || !this.cam) return;
    syncCityNight(this.state, this.mapData);
    const light = lightingAt(worldHour(this.state));
    const view = this.cam.worldView;
    this.nightWash.clear();
    this.nightLights.clear();
    this.nightGates.clear();
    if (light.washAlpha > 0.01) {
      this.nightWash.fillStyle(light.wash, light.washAlpha);
      this.nightWash.fillRect(view.x - 8, view.y - 8, view.width + 16, view.height + 16);
    }
    const flicker = reduceMotion() ? 1 : 0.94 + Math.sin(this.time.now / 220) * 0.06;
    this.drawTorchProps(view, flicker);
    if (light.lamps > 0.02) {
      this.ensureGlowTexture();
      const visible: { x: number; y: number; r: number }[] = [];
      for (const lamp of this.lampPoints) {
        if (lamp.x < view.x - 48 || lamp.y < view.y - 48 || lamp.x > view.right + 48 || lamp.y > view.bottom + 48) continue;
        visible.push(lamp);
      }
      const hero = this.state.actors.find((actor) => actor.id === this.state.playerId);
      if (hero && this.state.equipment.light) visible.push({ x: hero.x, y: hero.y - 8, r: lightRadius(this.state.equipment.light) });
      for (const planted of this.state.placedLights ?? []) {
        if (planted.zoneId !== this.state.zoneId) continue;
        if (planted.x < view.x - 48 || planted.y < view.y - 48 || planted.x > view.right + 48 || planted.y > view.bottom + 48) continue;
        visible.push({ x: planted.x, y: planted.y - 8, r: planted.kind === 'campfire' ? 40 : 26 });
      }
      while (this.lampSprites.length < visible.length) {
        const sprite = this.add.image(0, 0, 'lamp-glow').setDepth(4610).setBlendMode(Phaser.BlendModes.ADD);
        sprite.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
        this.lampSprites.push(sprite);
      }
      for (let i = 0; i < this.lampSprites.length; i++) {
        const sprite = this.lampSprites[i]!;
        const lamp = visible[i];
        if (!lamp) {
          sprite.setVisible(false);
          continue;
        }
        const radius = lamp.r * (0.85 + light.lamps * 0.25);
        sprite.setVisible(true);
        sprite.setPosition(lamp.x, lamp.y);
        sprite.setDisplaySize(radius * 2, radius * 2);
        sprite.setAlpha(Math.min(0.82, 0.74 * light.lamps * flicker));
      }
      for (const spawn of this.mapData.spawns) {
        if (spawn.sprite !== 'brazier') continue;
        if (spawn.x < view.x - 16 || spawn.y < view.y - 16 || spawn.x > view.right + 16 || spawn.y > view.bottom + 16) continue;
        this.nightGates.fillStyle(0xf0a24a, 0.9);
        this.nightGates.fillRect(spawn.x - 2, spawn.y - 14, 4, 3);
      }
    } else {
      for (const sprite of this.lampSprites) sprite.setVisible(false);
    }
    this.drawCityDoors(view);
  }

  private drawTorchProps(view: Phaser.Geom.Rectangle, flicker: number): void {
    if (!this.nightGates) return;
    const flame = flicker > 0.97;
    const paint = (x: number, y: number, tall: boolean) => {
      if (x < view.x - 16 || y < view.y - 16 || x > view.right + 16 || y > view.bottom + 16) return;
      this.nightGates!.fillStyle(0x3a2414, 1);
      this.nightGates!.fillRect(x - 1, y - (tall ? 2 : 0), 3, tall ? 12 : 8);
      this.nightGates!.fillStyle(0x6a4630, 1);
      this.nightGates!.fillRect(x - 2, y - (tall ? 3 : 1), 5, 2);
      this.nightGates!.fillStyle(0xc46a2a, 1);
      this.nightGates!.fillRect(x - 2, y - (tall ? 8 : 6), 5, 4);
      this.nightGates!.fillStyle(flame ? 0xf0c56a : 0xe0a24a, 1);
      this.nightGates!.fillRect(x - 1, y - (tall ? 7 : 5), 3, 2);
    };
    for (const torch of this.torchMarks) paint(torch.x, torch.y, false);
    for (const planted of this.state.placedLights ?? []) {
      if (planted.zoneId !== this.state.zoneId) continue;
      paint(planted.x, planted.y, true);
    }
    const hero = this.state.actors.find((actor) => actor.id === this.state.playerId);
    if (hero && this.state.equipment.light) paint(hero.x + 8, hero.y - 6, false);
  }

  private drawCityDoors(view: Phaser.Geom.Rectangle): void {
    if (!this.nightGates) return;
    const tw = this.mapData.tileWidth;
    const wallAtPier = (tx: number, ty: number) => {
      if (tx < 0 || ty < 0 || tx >= this.mapData.width || ty >= this.mapData.height) return false;
      const id = this.mapData.ground[ty * this.mapData.width + tx] ?? 0;
      return id === 23 || id === 24 || (id >= 250 && id <= 457);
    };
    const closed = Boolean(this.mapData.nightClosed?.some((bit) => bit !== 0));
    if (closed) {
      for (const gate of this.mapData.cityGates ?? []) {
        const road = gate.road.length ? gate.road : gate.mouths;
        if (!road.length) continue;
        const minTx = Math.min(...road.map((tile) => tile.tx));
        const maxTx = Math.max(...road.map((tile) => tile.tx));
        const minTy = Math.min(...road.map((tile) => tile.ty));
        const maxTy = Math.max(...road.map((tile) => tile.ty));
        const pierTx = gate.axis === 'ns' ? Math.max(0, minTx - 1) : minTx;
        const pierTy = gate.axis === 'ns' ? minTy : Math.max(0, minTy - 1);
        const lookId = this.mapData.ground[pierTy * this.mapData.width + pierTx] ?? 250;
        const look = wallLook(lookId) ?? wallLook(this.mapData.ground[minTy * this.mapData.width + minTx] ?? 250) ?? wallLook(250)!;
        const jamb = look.timber ? 0x2a1c14 : Phaser.Display.Color.GetColor(look.dk[0], look.dk[1], look.dk[2]);
        const jambHi = look.timber ? 0x5a3c28 : Phaser.Display.Color.GetColor(look.wall[0], look.wall[1], look.wall[2]);
        const iron = 0x242a30;
        const ironHi = 0x6a727a;
        let x = minTx * tw;
        let y = minTy * tw;
        let w = (maxTx - minTx + 1) * tw;
        let h = (maxTy - minTy + 1) * tw;
        if (gate.axis === 'ns') {
          // Sit in the south-face opening: one wall row plus the 8px facade drop, inset from the piers.
          x = minTx * tw + 1;
          w = (maxTx - minTx + 1) * tw - 2;
          y = maxTy * tw + 4;
          h = 30;
        } else {
          let band = minTx;
          while (band > minTx - 3 && wallAtPier(band - 1, minTy)) band -= 1;
          x = band * tw;
          w = (maxTx - band + 1) * tw;
          y = minTy * tw + 1;
          h = (maxTy - minTy + 1) * tw - 2;
        }
        if (x > view.right + 8 || y > view.bottom + 8 || x + w < view.x - 8 || y + h < view.y - 8) continue;
        this.nightGates.fillStyle(0x100e0c, 0.96);
        this.nightGates.fillRect(x, y, w, h);
        this.nightGates.fillStyle(jamb, 1);
        if (gate.axis === 'ns') {
          this.nightGates.fillRect(x, y, 2, h);
          this.nightGates.fillRect(x + w - 2, y, 2, h);
          this.nightGates.fillRect(x, y, w, 2);
          this.nightGates.fillRect(x, y + h - 2, w, 2);
          this.nightGates.fillStyle(jambHi, 1);
          this.nightGates.fillRect(x + 1, y + 2, 1, h - 4);
          this.nightGates.fillStyle(iron, 1);
          for (let bar = x + 4; bar < x + w - 3; bar += 3) {
            this.nightGates.fillRect(bar, y + 3, 1, h - 5);
            this.nightGates.fillStyle(ironHi, 1);
            this.nightGates.fillRect(bar, y + h - 4, 1, 1);
            this.nightGates.fillStyle(iron, 1);
          }
          this.nightGates.fillStyle(ironHi, 1);
          this.nightGates.fillRect(x + 2, y + 8, w - 4, 1);
          this.nightGates.fillRect(x + 2, y + 18, w - 4, 1);
        } else {
          this.nightGates.fillRect(x, y, w, 2);
          this.nightGates.fillRect(x, y + h - 2, w, 2);
          this.nightGates.fillRect(x, y, 2, h);
          this.nightGates.fillRect(x + w - 2, y, 2, h);
          this.nightGates.fillStyle(iron, 1);
          for (let bar = y + 4; bar < y + h - 3; bar += 3) {
            this.nightGates.fillRect(x + 3, bar, w - 5, 1);
          }
          this.nightGates.fillStyle(ironHi, 1);
          this.nightGates.fillRect(x + 8, y + 2, 1, h - 4);
          this.nightGates.fillRect(x + Math.max(9, w - 10), y + 2, 1, h - 4);
        }
      }
    }
    const postern = this.mapData.cityPostern;
    if (!postern) return;
    const tx = Math.floor(postern.x / tw);
    const ty = Math.floor(postern.y / tw);
    const look = wallLook(this.mapData.ground[ty * this.mapData.width + tx] ?? 250) ?? wallLook(250)!;
    const frame = look.timber ? 0x2a1c12 : Phaser.Display.Color.GetColor(look.dk[0], look.dk[1], look.dk[2]);
    const plank = look.timber ? 0x5a3a24 : Phaser.Display.Color.GetColor(look.wall[0], look.wall[1], look.wall[2]);
    const hi = look.timber ? 0x8a5a38 : Phaser.Display.Color.GetColor(look.hi[0], look.hi[1], look.hi[2]);
    const x = tx * tw + 3;
    const y = ty * tw + 4;
    if (x > view.right + 8 || y > view.bottom + 8 || x + 12 < view.x - 8 || y + 22 < view.y - 8) return;
    // Recess the door into the south facade so the threshold meets the street.
    this.nightGates.fillStyle(0x1a120e, 1);
    this.nightGates.fillRect(x - 2, y - 1, 14, 22);
    this.nightGates.fillStyle(frame, 1);
    this.nightGates.fillRect(x - 1, y, 12, 20);
    this.nightGates.fillStyle(plank, 1);
    this.nightGates.fillRect(x, y + 1, 10, 18);
    this.nightGates.fillStyle(hi, 1);
    this.nightGates.fillRect(x + 1, y + 2, 1, 16);
    this.nightGates.fillRect(x + 4, y + 2, 1, 16);
    this.nightGates.fillRect(x + 7, y + 2, 1, 16);
    this.nightGates.fillStyle(0x2c3338, 1);
    this.nightGates.fillRect(x, y + 4, 10, 2);
    this.nightGates.fillRect(x, y + 13, 10, 2);
    this.nightGates.fillStyle(0x8a9098, 1);
    this.nightGates.fillRect(x + 1, y + 4, 1, 2);
    this.nightGates.fillRect(x + 8, y + 4, 1, 2);
    this.nightGates.fillRect(x + 1, y + 13, 1, 2);
    this.nightGates.fillRect(x + 8, y + 13, 1, 2);
    this.nightGates.fillStyle(0x3a4248, 1);
    this.nightGates.fillRect(x - 1, y + 5, 2, 1);
    this.nightGates.fillRect(x - 1, y + 14, 2, 1);
    this.nightGates.fillStyle(0xc4a46a, 1);
    this.nightGates.fillRect(x + 7, y + 9, 2, 2);
    this.nightGates.fillStyle(0x1a1410, 1);
    this.nightGates.fillRect(x + 8, y + 10, 1, 1);
  }
}
