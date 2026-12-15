/**
 * Procedural character-select backdrops. Original canvas art.
 * The selected hero stands on a pedestal; the sky and ruins follow race, with a class accent.
 */

export interface SceneHero {
  raceId: string;
  classId: string;
}

interface Palette {
  sky: [string, string];
  far: string;
  ground: string;
  stone: string;
  accent: string;
}

const RACE: Record<string, Palette> = {
  barbarian: { sky: ['#1a2744', '#6d88a8'], far: '#243044', ground: '#d5dde4', stone: '#6a6258', accent: '#9ec4e0' },
  human: { sky: ['#1a140e', '#6a4030'], far: '#3a2a22', ground: '#5a4634', stone: '#8a6840', accent: '#e8a24a' },
  dwarf: { sky: ['#1a100c', '#6a3018'], far: '#3a2418', ground: '#4a3428', stone: '#7a5a40', accent: '#e07030' },
  high_elf: { sky: ['#101828', '#8aa4c8'], far: '#c8d4e4', ground: '#3a4450', stone: '#d8d0c4', accent: '#e8e0c8' },
  wood_elf: { sky: ['#0c1810', '#2a5030'], far: '#16301c', ground: '#1c3418', stone: '#5a6840', accent: '#7dce6a' },
  ogre: { sky: ['#1a0c0c', '#6a2010'], far: '#3a1810', ground: '#3a2418', stone: '#5a4030', accent: '#e05020' },
  halfling: { sky: ['#1a2218', '#c4a060'], far: '#3a5030', ground: '#6a8a40', stone: '#c4a070', accent: '#f0d090' },
  dark_elf: { sky: ['#100818', '#2a1840'], far: '#1a1028', ground: '#1c1424', stone: '#4a3a58', accent: '#c060d0' },
  troll: { sky: ['#101610', '#2a4030'], far: '#1a2820', ground: '#243028', stone: '#4a5840', accent: '#6a9a50' },
  zasarizian: { sky: ['#1a1008', '#c47840'], far: '#6a4028', ground: '#c4a070', stone: '#a08050', accent: '#f0c56a' },
};

function palette(hero: SceneHero): Palette {
  return RACE[hero.raceId] ?? RACE.human;
}

function hill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w / 2, y - h);
  ctx.lineTo(x + w, y);
  ctx.closePath();
  ctx.fill();
}

function column(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y - h, w, h);
  ctx.fillRect(x - 4, y - h - 8, w + 8, 8);
}

function tree(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, color: string): void {
  ctx.fillStyle = '#2a2018';
  ctx.fillRect(x - 3 * scale, y - 18 * scale, 6 * scale, 18 * scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y - 28 * scale, 16 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function pedestal(ctx: CanvasRenderingContext2D, w: number, h: number, stone: string): void {
  const cx = w / 2;
  const base = h * 0.78;
  ctx.fillStyle = stone;
  ctx.beginPath();
  ctx.ellipse(cx, base, Math.min(90, w * 0.22), 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1a140e';
  ctx.beginPath();
  ctx.ellipse(cx, base - 4, Math.min(70, w * 0.16), 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f0c56a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(cx, base, Math.min(90, w * 0.22), 14, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function classAccent(ctx: CanvasRenderingContext2D, hero: SceneHero, w: number, h: number, accent: string): void {
  const y = h * 0.72;
  const cls = hero.classId;
  ctx.fillStyle = accent;
  if (cls === 'shaman' || cls === 'warden' || cls === 'druid') {
    ctx.fillRect(w * 0.18, y - 70, 8, 70);
    ctx.beginPath();
    ctx.moveTo(w * 0.18 - 10, y - 70);
    ctx.lineTo(w * 0.18 + 4, y - 96);
    ctx.lineTo(w * 0.18 + 18, y - 70);
    ctx.fill();
  } else if (cls === 'wizard' || cls === 'enchanter' || cls === 'magician') {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w / 2, y, 54, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cls === 'cleric' || cls === 'paladin') {
    ctx.fillRect(w * 0.78, y - 64, 6, 64);
    ctx.fillRect(w * 0.78 - 12, y - 48, 30, 6);
  } else if (cls === 'ranger') {
    tree(ctx, w * 0.16, y, 1.1, accent);
    tree(ctx, w * 0.84, y, 0.9, accent);
  } else if (cls === 'rogue') {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y - 40, w, 80);
  }
}

export function paintRosterScene(canvas: HTMLCanvasElement, hero: SceneHero | null): void {
  const parent = canvas.parentElement;
  const w = Math.max(1, Math.floor(parent?.clientWidth || canvas.clientWidth || 320));
  const h = Math.max(1, Math.floor(parent?.clientHeight || canvas.clientHeight || 240));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const tone = palette(hero ?? { raceId: 'human', classId: 'warrior' });
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, tone.sky[0]);
  sky.addColorStop(1, tone.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const race = hero?.raceId ?? 'human';
  if (race === 'dark_elf') {
    ctx.fillStyle = tone.accent;
    for (const [x, y, r] of [[w * 0.2, h * 0.3, 8], [w * 0.78, h * 0.22, 6], [w * 0.62, h * 0.4, 5]] as const) {
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    column(ctx, w * 0.12, h * 0.78, 18, h * 0.46, tone.stone);
    column(ctx, w * 0.78, h * 0.78, 22, h * 0.55, tone.stone);
  } else if (race === 'wood_elf' || race === 'halfling') {
    tree(ctx, w * 0.14, h * 0.74, 1.3, tone.far);
    tree(ctx, w * 0.86, h * 0.76, 1.1, tone.far);
    tree(ctx, w * 0.28, h * 0.78, 0.8, tone.accent);
  } else if (race === 'barbarian' || race === 'zasarizian') {
    hill(ctx, -20, h * 0.72, w * 0.55, h * 0.38, tone.far);
    hill(ctx, w * 0.45, h * 0.74, w * 0.6, h * 0.32, tone.stone);
  } else if (race === 'dwarf' || race === 'ogre') {
    ctx.fillStyle = tone.accent;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(w * 0.2, h * 0.7, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    column(ctx, w * 0.72, h * 0.76, 26, h * 0.4, tone.stone);
  } else if (race === 'troll') {
    ctx.strokeStyle = tone.far;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.15, h * 0.78);
    ctx.lineTo(w * 0.22, h * 0.4);
    ctx.lineTo(w * 0.3, h * 0.78);
    ctx.stroke();
  } else {
    column(ctx, w * 0.1, h * 0.78, 16, h * 0.42, tone.stone);
    column(ctx, w * 0.82, h * 0.78, 16, h * 0.5, tone.stone);
    hill(ctx, w * 0.25, h * 0.7, w * 0.5, h * 0.22, tone.far);
  }

  ctx.fillStyle = tone.ground;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(w, h * 0.66);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();
  if (hero) classAccent(ctx, hero, w, h, tone.accent);
  pedestal(ctx, w, h, tone.stone);
}
