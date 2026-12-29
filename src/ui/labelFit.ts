/**
 * Fit a button label into a content box.
 * Full text, then a slightly smaller font (never under 11px), then a short
 * form, then an icon. A caption under the control is used when the box is
 * too narrow for the short form and the layout has room for another line.
 */

export const MIN_LABEL_FONT_PX = 11;

export type FitMode = 'full' | 'shrink' | 'short' | 'caption' | 'icon';

export type Measure = (text: string, fontPx: number) => number;

export interface FitBox {
  width: number;
  height: number;
  fontPx: number;
  lineHeight?: number;
  captionRoom?: boolean;
  /** Smallest font. Slot captions already sit under an icon and may use 8px. */
  minFont?: number;
}

export interface FitResult {
  mode: FitMode;
  text: string;
  fontPx: number;
  label: string;
  icon?: string;
  wrap: boolean;
}

/** Authored short forms. Keys are normalized labels. */
export const LABEL_ABBREVIATIONS: Record<string, string> = {
  invulnerable: 'Invuln',
  teleport: 'TP',
  inventory: 'Inv',
  'no-clip': 'Clip',
  'reveal map': 'Map',
  'debug overlay': 'Debug',
  'kill target': 'Kill',
  'reset quests': 'Reset',
  'set level': 'Level',
  'gm panel': 'GM',
  'gm on': 'On',
  'gm off': 'Off',
  'character select': 'Heroes',
  'log out': 'Exit',
  'tap to move': 'Tap',
  'auto-move to target': 'Auto',
  'auto-attack off on kill': 'No AA',
  'stone & iron': 'Bar',
  'thumb arc': 'Arc',
  'ability names': 'Names',
  'unlock layout': 'Unlock',
  'lock layout': 'Lock',
  'reset layout': 'Reset',
  'fill the screen': 'Fill',
  'dps meter': 'DPS',
  'always show build number': 'Build #',
  'sound off': 'Mute',
  'sound on': 'Sound',
  'reset to race default': 'Race',
  interact: 'Act',
  'back off': 'Back',
  dismiss: 'Bye',
  attack: 'Atk',
  follow: 'Fol',
  guard: 'Grd',
  taunt: 'Tnt',
  journal: 'Log',
  spells: 'Book',
  abilities: 'Book',
  settings: 'Set',
  abandon: 'Drop',
  'keep it': 'Keep',
  'return to the title': 'Title',
  'create character': 'New',
  'enter world': 'Enter',
  'new character': 'New',
  '+ create new character': 'New',
  'more stats': 'Stats',
  unequip: 'Off',
  secondary: 'Off',
  primary: 'Main',
  charm: 'Chm',
  random: 'Roll',
  'no food': 'Food',
  'valdorian blue': 'Blue',
  'high elf pearl': 'Pearl',
  'wood elf grove': 'Grove',
  'dwarf forge': 'Forge',
  'grokthul mud': 'Mud',
  'hoffender frost': 'Frost',
  'halfling burrow': 'Burrow',
  'dark elf dusk': 'Dusk',
  'troll fen': 'Fen',
  'zasar scale': 'Scale',
  'obsidian torchlight': 'Torch',
  continue: 'Cont',
  'create new character': 'New',
};

const ICON_FOR: Record<string, string> = {
  invulnerable: 'shield',
  teleport: 'portal',
  inventory: 'pack',
  'no-clip': 'ghost',
  'reveal map': 'eye',
  'debug overlay': 'crosshair',
  'kill target': 'sword',
  'reset quests': 'scroll',
  'set level': 'chevron',
  attack: 'sword',
  atk: 'sword',
  shot: 'sword',
  'back off': 'hand',
  follow: 'paw',
  guard: 'shield',
  sit: 'seat',
  hold: 'pause',
  taunt: 'shout',
  dismiss: 'door',
  call: 'paw',
  journal: 'book',
  spells: 'spark',
  abilities: 'spark',
  settings: 'gear',
  maps: 'map',
  map: 'map',
  'sound on': 'speaker',
  'sound off': 'mute',
  interact: 'talk',
  'tap to move': 'paw',
  'stone & iron': 'bar',
  'ability names': 'book',
  item: 'pack',
  'no food': 'pack',
  inventorypack: 'pack',
  'character select': 'person',
  'log out': 'door',
  'unlock layout': 'lock',
  'lock layout': 'lock',
  'reset layout': 'refresh',
  'fill the screen': 'expand',
  'dps meter': 'meter',
  'gm panel': 'star',
  'gm on': 'star',
  'gm off': 'star',
  teleportgo: 'portal',
};

export function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ').replace(/×/g, 'x');
}

export function iconKey(label: string): string {
  const key = normalizeLabel(label).replace(/\s*\([^)]*\)\s*$/, '');
  if (ICON_FOR[key]) return ICON_FOR[key];
  if (key.startsWith('reset to race')) return 'person';
  if (key.startsWith('sell ') || key.startsWith('buy ')) return 'coin';
  if (key.includes('quest')) return 'scroll';
  if (key.includes('level')) return 'chevron';
  if (key.includes('sound') || key.includes('mute')) return 'speaker';
  if (key.includes('map')) return 'map';
  return 'mark';
}

function tableShort(label: string): string | null {
  const key = normalizeLabel(label).replace(/\s*\([^)]*\)\s*$/, '');
  return LABEL_ABBREVIATIONS[key] ?? LABEL_ABBREVIATIONS[normalizeLabel(label)] ?? null;
}

/** Short form from the table, or a stable automatic cut. */
export function abbreviateLabel(label: string): string {
  const full = label.trim().replace(/\s+/g, ' ');
  if (!full) return full;
  const qty = full.match(/^(.*)\s[x×]\d+$/i);
  if (qty?.[1]) {
    const named = tableShort(qty[1]) ?? autoAbbreviate(qty[1]);
    return named.length < full.length ? named : autoAbbreviate(full);
  }
  const known = tableShort(full);
  if (known) return known;
  return autoAbbreviate(full);
}

export function autoAbbreviate(label: string): string {
  const full = label.trim().replace(/\s+/g, ' ');
  const words = full.split(' ').filter(Boolean);
  if (words.length >= 2) {
    const initials = words.map((word) => word.replace(/[^A-Za-z0-9]/g, '')[0] ?? '').join('');
    if (initials.length >= 2 && initials.length <= 4) return initials.toUpperCase();
  }
  const stem = full.replace(/[^A-Za-z0-9]/g, '');
  if (stem.length <= 4) return stem || full.slice(0, 3);
  const consonants = stem[0] + stem.slice(1).replace(/[aeiouAEIOU]/g, '');
  const cut = consonants.slice(0, 5);
  if (cut.length >= 3 && cut.length < full.length) return cut;
  return stem.slice(0, 4);
}

function lineLayout(text: string, fontPx: number, width: number, measure: Measure): number | null {
  if (width <= 0) return null;
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  const space = measure(' ', fontPx);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const wordWidth = measure(word, fontPx);
    if (wordWidth > width - 1) return null;
    if (used <= 0) {
      used = wordWidth;
      continue;
    }
    if (used + space + wordWidth <= width - 1) used += space + wordWidth;
    else {
      lines += 1;
      used = wordWidth;
    }
  }
  return lines;
}

function fits(text: string, fontPx: number, box: FitBox, measure: Measure): { ok: boolean; wrap: boolean } {
  const lines = lineLayout(text, fontPx, box.width, measure);
  if (!lines) return { ok: false, wrap: false };
  const line = fontPx * (box.lineHeight ?? 1.15);
  return { ok: lines * line <= box.height + 0.5, wrap: lines > 1 };
}

export function fitLabel(label: string, box: FitBox, measure: Measure): FitResult {
  const full = label.trim().replace(/\s+/g, ' ');
  const minFont = Math.max(8, box.minFont ?? MIN_LABEL_FONT_PX);
  const base = Math.max(minFont, Math.round(box.fontPx) || minFont);
  const icon = iconKey(full);
  const fullAt = (size: number) => fits(full, size, box, measure);
  const atBase = fullAt(base);
  if (atBase.ok) return { mode: 'full', text: full, fontPx: base, label: full, wrap: atBase.wrap };
  for (let size = base - 1; size >= minFont; size -= 1) {
    const hit = fullAt(size);
    if (hit.ok) return { mode: 'shrink', text: full, fontPx: size, label: full, wrap: hit.wrap };
  }
  const short = abbreviateLabel(full);
  if (short && short !== full) {
    for (let size = base; size >= minFont; size -= 1) {
      const hit = fits(short, size, box, measure);
      if (hit.ok) return { mode: 'short', text: short, fontPx: size, label: full, wrap: hit.wrap };
    }
  }
  if (box.captionRoom && box.width > 0) {
    const caption: FitBox = { ...box, height: MIN_LABEL_FONT_PX * 1.4, fontPx: MIN_LABEL_FONT_PX };
    const fullCaption = fits(full, MIN_LABEL_FONT_PX, caption, measure);
    if (fullCaption.ok && !fullCaption.wrap) {
      return { mode: 'caption', text: full, fontPx: MIN_LABEL_FONT_PX, label: full, icon, wrap: false };
    }
    if (short && short !== full) {
      const shortCaption = fits(short, MIN_LABEL_FONT_PX, caption, measure);
      if (shortCaption.ok && !shortCaption.wrap) {
        return { mode: 'caption', text: short, fontPx: MIN_LABEL_FONT_PX, label: full, icon, wrap: false };
      }
    }
  }
  return { mode: 'icon', text: '', fontPx: MIN_LABEL_FONT_PX, label: full, icon, wrap: false };
}
