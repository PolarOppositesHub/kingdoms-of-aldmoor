import type { GameApi } from '../game/api';
import { controls, pushIntent } from '../game/controls';
import { conColor, conLabel, formatCoin, xpProgress } from '../sim/formulas';
import { isSafe, isSwimming, placeName } from '../sim/map';
import { EQUIP_SLOTS, LOADOUT_CAP, type EquipSlot, type GameState, type PetCommand, type QuestDef } from '../sim/types';
import { bindHudLayout, clearBoxOfExclusion, layoutBucket, placedGearLayout, playSize, resolveHotbarStyle, topRightExclusionZone, type HudLayoutCtl, type SheetId } from './hudLayout';
import { bagPageForHolder, bagsHtml, characterHtml, detailHtml, popoverHtml, type ItemFocus, type PanelFocus } from './inventoryView';
import { addBack, addGet, addGive, barterHtml, barterLines, barterStamp, clearTray, dropLine, offerJunk, setBarterTab, shiftLine, type BarterTab } from './barter';
import { bugAttachments, bugStatus, installErrorCapture, sendBugReport, setBugAttachments } from './bugReport';
import { attackFace } from './attackFace';
import { activeClassIds } from '../sim/classTrainer';
import { clampZoomForView, defaultZoom, zoomBand } from '../game/camera';
import { writeCameraZoom, currentZoomSlot } from '../game/zoomStore';
import { itemIconKey } from '../sim/icons';
import { classListLabel } from '../sim/wear';
import { knownAbilities } from '../sim/systems';
import { dockById, fareOf, levelWarning, PORTS, portById, routesForBoard } from '../sim/sea';
import { gmPasswordMatches, readGmAuth, readGmOn, tileUnder, useGmPasswordHashForTests, writeGmAuth, writeGmOn, writeGmPowers, type GmPowers } from '../sim/gm';
import { countItem, firstConsumable } from '../sim/bags';
import { affixLabels, modsOfStack, rarityOf, setLines, wornMods } from '../sim/gear';
import { compassDegrees, directionLine, gateGuardSpeech, goalPoint, isGuide, prologueQuestCopy, trackerGoals } from '../sim/prologue';
import { freshTrackerDrop, stepTrackerDrop } from './trackerDrop';
import { readDps } from '../sim/dps';
import iconsUrl from '../assets/icons.png?url';
import iconMeta from '../assets/icons.json';
import { UI_PRESETS, applyTheme, defaultUi, racePresetId, type UiPrefs } from './theme';
import { FILL_KEY, fillFromStored } from './fill';
import { JOURNAL_FOLD_KEY, parseJournalFolds, serializeJournalFolds, type JournalFolds } from './journalFolds';
import { AUTO_MOVE_KEY, EASY_MODE_KEY, REDUCE_MOTION_KEY, SHOW_BUILD_KEY, SHOW_HELP_KEY, TAP_MOVE_KEY, readPlayToggle, reduceMotion, writePlayToggle } from '../game/playSettings';
import { BUILD_LABEL } from '../game/buildId';
import { peltSaleTip } from './peltTip';
import { rememberLabel, refitLabelsNow, setButtonLabel } from './fitButtons';
import { syncBuildChip } from './buildChip';
import { firstListable, itemSellPrice, runsForLevel } from '../sim/phoneLoop';
import { mapsHtml, mapsSessionStamp, noteMapsClosed, paintMaps, resetMapsSession } from './mapsView';
import { paintMinimap } from './minimap';
import { recordVisit } from '../sim/discovery';
import { recordWalk } from '../sim/fog';
import { dayPhase, formatClock, phaseLabel, worldHour } from '../sim/worldClock';
import { gatesClosedAt } from '../sim/worldClock';

function slotMarkup(index: number, extra: string): string {
  return `<button type="button" class="spell slot ${extra}" data-spell="${index}">
    <span class="slot-key">${index + 1}</span>
    <span class="slot-art"></span>
    <span class="slot-sweep" aria-hidden="true"></span>
    <span class="slot-timer"></span>
    <span class="slot-pip"></span>
    <span class="slot-name"></span>
  </button>`;
}

function dragHandle(label: string): string {
  return `<button type="button" class="drag-handle" tabindex="-1" aria-label="${label}"><span class="grip" aria-hidden="true"></span></button>`;
}

let layoutCtl: HudLayoutCtl | null = null;
let hudWasPlaying = false;

let trackerDrop = freshTrackerDrop();
let trackerTap = false;

function readSetting(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

const DPS_KEY = 'aldmoor-dps';
const sellQty = new Map<string, number>();

function dpsEnabled(): boolean {
  return readSetting(DPS_KEY, '0') === '1';
}

function chosenSellQty(bag: number, slot: number, total: number): number {
  const remembered = sellQty.get(`${bag}:${slot}`);
  const qty = remembered === undefined ? total : remembered;
  return Math.max(1, Math.min(total, Math.floor(qty) || 1));
}

const HOTBAR_KEY = 'aldmoor-hotbar';
const HOTBAR_PICKED_KEY = 'aldmoor-hotbar-picked';

function pickedHotbar(): 'bar' | 'arc' | null {
  try {
    if (localStorage.getItem(HOTBAR_PICKED_KEY) !== '1') return null;
    const value = localStorage.getItem(HOTBAR_KEY);
    return value === 'arc' || value === 'bar' ? value : null;
  } catch {
    return null;
  }
}

function effectiveHotbar(): 'bar' | 'arc' {
  return resolveHotbarStyle(window.innerWidth, window.innerHeight, pickedHotbar());
}

function applyHotbar(style: 'bar' | 'arc', persist = false): void {
  document.documentElement.dataset.hotbar = style;
  if (persist) {
    try {
      localStorage.setItem(HOTBAR_KEY, style);
      localStorage.setItem(HOTBAR_PICKED_KEY, '1');
    } catch {
      /* private mode */
    }
  }
  layoutCtl?.refresh();
}

function applySlotNames(on: boolean): void {
  document.documentElement.dataset.slotNames = on ? '1' : '0';
  try {
    localStorage.setItem('aldmoor-slot-names', on ? '1' : '0');
  } catch {
    /* private mode */
  }
}

function fillEnabled(): boolean {
  return document.documentElement.dataset.fill === '1';
}

function storedFill(): boolean {
  try {
    return fillFromStored(localStorage.getItem(FILL_KEY));
  } catch {
    return true;
  }
}

/** Fill is on until the player turns it off. It removes the side bars and asks for fullscreen when the browser allows it. */
function applyFill(on: boolean): void {
  document.documentElement.dataset.fill = on ? '1' : '0';
  try {
    localStorage.setItem(FILL_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
  const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => Promise<void> };
  if (on) {
    const request = root.requestFullscreen?.bind(root) ?? root.webkitRequestFullscreen?.bind(root);
    request?.()?.catch(() => undefined);
  } else if (document.fullscreenElement || doc.webkitFullscreenElement) {
    const exit = document.exitFullscreen?.bind(document) ?? doc.webkitExitFullscreen?.bind(document);
    exit?.()?.catch(() => undefined);
  }
  window.dispatchEvent(new Event('resize'));
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}

function readFocus(host: HTMLElement): PanelFocus {
  const itemId = host.dataset.item || host.dataset.inspect || '';
  const equipSlot = host.dataset.equipSlot as EquipSlot | undefined;
  if (!itemId) {
    if (host.dataset.action === 'focus-slot' || host.dataset.equipSlot) return { emptySlot: equipSlot ?? 'head' };
    return null;
  }
  const raw = host.dataset.source;
  const source: ItemFocus['source'] = raw === 'shop' || raw === 'worn' || raw === 'bag' ? raw : host.dataset.action === 'focus-slot' ? 'worn' : 'bag';
  const bag = host.dataset.bag;
  const slot = host.dataset.slot;
  const holder = host.dataset.holder;
  return {
    itemId,
    source,
    bag: bag !== undefined && bag !== '' ? Number(bag) : holder !== undefined && holder !== '' ? Number(holder) : undefined,
    slot: slot !== undefined && slot !== '' ? Number(slot) : undefined,
    equipSlot,
    holder: holder !== undefined && holder !== '' && (slot === undefined || slot === '') ? Number(holder) : undefined,
  };
}

function focusKeyOf(focus: PanelFocus): string {
  if (!focus) return '';
  if ('emptySlot' in focus) return `empty:${focus.emptySlot}`;
  return `${focus.source}:${focus.itemId}:${focus.bag ?? ''}:${focus.slot ?? ''}:${focus.equipSlot ?? ''}:${focus.holder ?? ''}`;
}

function liveInset(): { top: number; right: number; bottom: number; left: number } {
  const read = (name: string) => {
    const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
    return Number.isFinite(value) ? value : 0;
  };
  return { top: read('--sat'), right: read('--sar'), bottom: read('--sab'), left: read('--sal') };
}

/** Test hook. Production leaves this null and the visual viewport is used. */
let gmKeyboardBand: { top: number; bottom: number } | null = null;

function gmPasswordFrom(target: EventTarget | null): HTMLInputElement | null {
  const node = target instanceof Node ? target : null;
  const el = node instanceof Element ? node : node?.parentElement ?? null;
  if (!el) return null;
  if (el instanceof HTMLInputElement && el.dataset.gm === 'password') return el;
  return el.closest('label')?.querySelector<HTMLInputElement>('[data-gm="password"]') ?? null;
}

function textField(node: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  const el = node instanceof Element ? node : null;
  const field = el?.closest('input, textarea');
  if (field instanceof HTMLTextAreaElement) return field;
  if (!(field instanceof HTMLInputElement)) return null;
  if (field.type === 'range' || field.type === 'checkbox' || field.type === 'radio' || field.type === 'button' || field.type === 'submit') return null;
  return field;
}

function editingText(): boolean {
  return textField(document.activeElement) !== null;
}

function paintBugNote(): void {
  const bug = bugStatus();
  const note = document.querySelector<HTMLElement>('[data-bug="note"]');
  if (note) {
    note.textContent = bug.note;
    note.classList.toggle('is-sent', bug.status === 'sent');
    note.classList.toggle('is-failed', bug.status === 'failed');
  }
  const names = document.querySelector<HTMLElement>('[data-bug="file-names"]');
  if (names) {
    const files = bugAttachments();
    names.textContent = files.length ? files.map((file) => file.name).join(', ') : '';
  }
}

function bugContext(api: GameApi, description: string) {
  const state = api.getState();
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const race = api.content.roster.races.find((entry) => entry.id === state.raceId)?.name ?? state.raceId;
  const classes = activeClassIds(state)
    .map((id) => api.content.classes[id]?.name ?? id)
    .join(', ');
  const abilities = state.loadout
    .map((id, index) => `${index + 1} ${id ? (api.content.abilities[id]?.name ?? id) : 'empty'}`)
    .join(', ');
  const width = window.innerWidth;
  const height = window.innerHeight;
  const play = playSize();
  const target = state.actors.find((actor) => actor.id === state.targetId);
  const pet = state.actors.find((actor) => actor.pet && actor.alive);
  const gm = state.gm;
  return {
    description,
    zoneId: state.zoneId,
    x: player?.x ?? 0,
    y: player?.y ?? 0,
    gm: gm?.on ? `on speed ${gm.speed}` : 'off',
    character: player?.name ?? '',
    level: state.level,
    race,
    classes,
    abilities,
    orientation: height >= width ? 'portrait' : 'landscape',
    screen: `${width}x${height}`,
    dpr: String(window.devicePixelRatio || 1),
    layoutLocked: layoutCtl?.isLocked() === false ? 'no' : 'yes',
    layout: layoutBucket(play.width, play.height),
    easyMode: readPlayToggle(EASY_MODE_KEY) ? 'on' : 'off',
    autoAttack: state.autoAttack ? 'on' : 'off',
    target: target?.alive ? target.name : 'none',
    pet: pet && !state.petAway ? 'out' : 'no',
    files: bugAttachments(),
  };
}

const typedFields = new Map<string, string>();

function fieldKey(field: HTMLInputElement | HTMLTextAreaElement): string {
  return field.dataset.bug || field.dataset.gm || field.id || '';
}

function rememberTyped(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((field) => {
    if (!textField(field)) return;
    const key = fieldKey(field);
    if (key) typedFields.set(key, field.value);
  });
}

function restoreTyped(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((field) => {
    if (!textField(field)) return;
    const key = fieldKey(field);
    if (!key || !typedFields.has(key) || document.activeElement === field) return;
    field.value = typedFields.get(key) ?? '';
  });
}

function editingGmPassword(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLInputElement && active.dataset.gm === 'password';
}

function typingBand(): { top: number; bottom: number } {
  if (gmKeyboardBand) return gmKeyboardBand;
  const viewport = window.visualViewport;
  if (!viewport) return { top: 0, bottom: window.innerHeight };
  return { top: viewport.offsetTop, bottom: viewport.offsetTop + viewport.height };
}

function scrollFieldInto(body: HTMLElement, input: HTMLElement, limitTop: number, limitBottom: number): void {
  let box = input.getBoundingClientRect();
  if (box.bottom > limitBottom) body.scrollTop += box.bottom - limitBottom;
  box = input.getBoundingClientRect();
  if (box.top < limitTop) body.scrollTop -= limitTop - box.top;
}

/** Keep the password field on screen when the keyboard covers the layout viewport. */
function seatGmPassword(): void {
  const input = document.querySelector<HTMLInputElement>('[data-gm="password"]');
  const sheet = input?.closest<HTMLElement>('.sheet') ?? document.querySelector<HTMLElement>('[data-sheet="settings"]');
  const foot = sheet?.querySelector<HTMLElement>('.sheet-foot');
  if (!input || document.activeElement !== input) {
    if (foot) foot.hidden = false;
    return;
  }
  const body = input.closest<HTMLElement>('.sheet-body');
  if (!sheet || !body) return;
  if (foot) foot.hidden = false;
  const band = typingBand();
  const zone = topRightExclusionZone(window.innerWidth, window.innerHeight, liveInset());
  const minTop = Math.max(band.top, zone.y + zone.h);
  const maxBottom = Math.max(minTop + 52, band.bottom - 8);
  const rect = sheet.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const inputRect = input.getBoundingClientRect();
  const already =
    inputRect.height >= 44 &&
    inputRect.top >= Math.max(band.top, bodyRect.top) - 0.5 &&
    inputRect.bottom <= Math.min(band.bottom, bodyRect.bottom) + 0.5;
  if (already && rect.top >= minTop - 0.5 && rect.bottom <= band.bottom + 0.5) return;
  if (rect.top < minTop - 0.5 || rect.bottom > band.bottom + 0.5) {
    sheet.style.top = `${Math.round(minTop)}px`;
    sheet.style.height = `${Math.round(maxBottom - minTop)}px`;
  }
  if (foot && body.getBoundingClientRect().height < inputRect.height + 8) foot.hidden = true;
  const room = body.getBoundingClientRect();
  const pad = 4;
  scrollFieldInto(body, input, room.top + pad, Math.min(room.bottom, maxBottom) - pad);
}

function focusGmPassword(target: EventTarget | null): void {
  const input = gmPasswordFrom(target);
  if (!input) return;
  // iOS shows the keyboard only when focus() runs inside the tap, not on a later frame.
  input.focus({ preventScroll: true });
  seatGmPassword();
}

function focusTextField(target: EventTarget | null): void {
  const field = textField(target);
  if (!field || document.activeElement === field) return;
  field.focus({ preventScroll: true });
}

function inspectHost(target: EventTarget | null): HTMLElement | null {
  const node = target instanceof HTMLElement ? target : null;
  if (!node || node.closest('.qty-ctl, .qty-input, [data-action="close"], [data-action="clear-inspect"]')) return null;
  return node.closest<HTMLElement>('[data-inspect], [data-action="inspect"], [data-action="focus-item"], [data-action="focus-slot"]');
}

export function mountHud(api: GameApi): void {
  installErrorCapture();
  const root = document.getElementById('hud');
  const panel = document.getElementById('panel');
  const toast = document.getElementById('toast');
  if (!root || !panel || !toast) return;
  panel.innerHTML = '<button type="button" id="sheet-backdrop" class="sheet-backdrop" hidden aria-label="Close window"></button><div id="window-host"></div><div id="item-popover" class="item-popover" role="dialog" hidden></div>';
  const levelUp = document.getElementById('level-up') ?? document.createElement('p');
  if (!levelUp.isConnected) {
    levelUp.id = 'level-up';
    levelUp.hidden = true;
    document.getElementById('app')?.appendChild(levelUp);
  }

  root.innerHTML = `
    <section class="target-box hud-widget" id="target-box" data-hud="target">
      ${dragHandle('Move target window')}
      <div class="target-kicker">Target</div>
      <div id="target-name">No target</div>
      <div id="target-meta"></div>
      <div class="bar hp target-hp" aria-label="Target health"><span id="target-fill"></span><em id="target-num">—</em></div>
    </section>
    <section id="quest-tracker" class="quest-tracker hud-widget" data-hud="tracker">
      ${dragHandle('Move quests')}
      <div class="tracker-body"></div>
    </section>
    <section class="vitals hud-widget" data-hud="vitals">
      ${dragHandle('Move player bars')}
      <div class="vitals-top">
        <span id="who">Warrior</span>
        <button type="button" id="gm-badge" class="gm-badge" hidden>GM</button>
        <span id="coin">0c</span>
      </div>
      <div class="place-row">
        <div id="place" class="place">Hoffender</div>
        <div id="world-clock" class="world-clock" aria-live="polite" title="World clock">
          <span id="clock-icon" class="clock-icon" aria-hidden="true"></span>
          <span id="clock-phase">Day</span>
          <span id="clock-hour">12:00</span>
        </div>
      </div>
      <div class="bar hp" aria-label="Health"><span id="hp-fill"></span><em id="hp-num">HP 1/1</em></div>
      <div class="mana-line" id="mana-line" hidden>
        <div class="bar mana" aria-label="Mana"><span id="mana-fill"></span><em id="mana-num"></em></div>
      </div>
      <div id="buffs" class="buff-row" hidden></div>
    </section>
    <section class="pet-panel hud-widget" id="pet-panel" data-hud="pet" hidden>
      ${dragHandle('Move pet window')}
      <div class="pet-head">
        <span id="pet-name">Wolf</span>
        <span id="pet-level"></span>
      </div>
      <div class="bar hp pet-hp" aria-label="Pet health"><span id="pet-fill"></span><em id="pet-num"></em></div>
      <div class="pet-commands">
        <button type="button" data-pet="attack">Attack</button>
        <button type="button" data-pet="backoff">Back Off</button>
        <button type="button" data-pet="follow">Follow</button>
        <button type="button" data-pet="guard">Guard</button>
        <button type="button" data-pet="sit">Sit</button>
        <button type="button" data-pet="hold">Hold</button>
        <button type="button" data-pet="taunt" hidden>Taunt</button>
        <button type="button" data-pet="dismiss" data-pet-role="recall">Dismiss</button>
      </div>
    </section>
    <div id="log" class="hud-widget" data-hud="log">${dragHandle('Move log')}<div id="log-lines" aria-live="polite"></div></div>
    <section id="dps" class="dps-meter hud-widget" data-hud="dps"${dpsEnabled() ? '' : ' hidden'}>
      ${dragHandle('Move DPS meter')}
      <div class="dps-kicker">DPS</div>
      <strong id="dps-recent">0</strong>
      <span id="dps-fight">—</span>
    </section>
    <canvas id="minimap" class="minimap" width="72" height="72" aria-label="Minimap"></canvas>
    <div class="pad hud-widget" id="pad" data-hud="pad" data-scheme="stick" role="group" aria-label="Move">
      ${dragHandle('Move movement pad')}
      <span class="pad-arm up"></span>
      <span class="pad-arm down"></span>
      <span class="pad-arm left"></span>
      <span class="pad-arm right"></span>
      <span class="pad-cap"></span>
      <button type="button" class="dir up" data-dir="n" aria-label="Up">▲</button>
      <button type="button" class="dir left" data-dir="w" aria-label="Left">◀</button>
      <button type="button" class="dir right" data-dir="e" aria-label="Right">▶</button>
      <button type="button" class="dir down" data-dir="s" aria-label="Down">▼</button>
    </div>
    <div class="actions combat-dock">
      <div class="util-row hud-widget" data-hud="util">
        ${dragHandle('Move action buttons')}
        <button type="button" class="atk util-atk" aria-pressed="false">ATK</button>
        <button type="button" id="next">Next</button>
        <button type="button" id="talk">Interact</button>
        <button type="button" id="item">Item</button>
        <button type="button" id="torch-place">Torch</button>
      </div>
      <div class="hotbar hotbar-a hud-widget" data-hud="hotbar-a">
        ${dragHandle('Move hotbar')}
        <div class="iron-frame">
          <div class="xp-plate">
            <span class="xp-readout">Lv 1 XP 0%</span>
            <div class="bar xp" aria-label="Experience"><span class="xp-fill"></span></div>
          </div>
          <div class="iron-slots">
            ${Array.from({ length: LOADOUT_CAP }, (_, index) => slotMarkup(index, '')).join('')}
          </div>
        </div>
      </div>
      <div class="hotbar hotbar-b hud-widget" data-hud="hotbar-b">
        ${dragHandle('Move arc hotbar')}
        <div class="arc">
          ${Array.from({ length: 4 }, (_, index) => slotMarkup(index, 'orb')).join('')}
          ${slotMarkup(4, 'orb orb-fifth')}
          <button type="button" class="atk primary-atk" aria-pressed="false" aria-label="Attack">
            <span class="slot-art weapon-art"></span>
            <span class="slot-sweep" aria-hidden="true"></span>
            <span class="slot-timer"></span>
            <span class="atk-state" hidden>ON</span>
          </button>
        </div>
        <div class="xp-edge">
          <div class="bar xp" aria-label="Experience"><span class="xp-fill"></span></div>
          <span class="xp-readout">Lv 1 XP 0%</span>
        </div>
      </div>
    </div>
    <div id="ability-tip" role="tooltip" hidden></div>
    <div class="sit-dock hud-widget" data-hud="sit">
      ${dragHandle('Move sit button')}
      <button type="button" class="sit-btn sit-a" aria-pressed="false" aria-label="Sit and rest">
        <span class="sit-glyph" aria-hidden="true"></span>
        <span class="sit-label">SIT</span>
      </button>
    </div>
    <div class="help-dock hud-widget" id="help-dock" data-hud="help"${readPlayToggle(SHOW_HELP_KEY) ? '' : ' hidden'}>
      ${dragHandle('Move help')}
      <button type="button" id="help" class="help-btn" aria-label="Help">?</button>
    </div>
    <div class="menu-row hud-widget" data-hud="menu">
      ${dragHandle('Move menu')}
      <button type="button" id="menu-open" aria-expanded="false" aria-haspopup="menu" aria-label="Menu"><span class="hamburger" aria-hidden="true"><i></i><i></i><i></i></span><span class="menu-word">Menu</span></button>
    </div>
    <div id="game-menu" class="game-menu" hidden>
      <div class="game-menu-card" role="menu" aria-label="Menu">
        <button type="button" id="journal">Journal</button>
        <button type="button" id="camp">Camp</button>
        <button type="button" id="controls">Controls</button>
        <button type="button" id="book">Spells</button>
        <button type="button" id="settings">Settings</button>
        <button type="button" id="menu-help">Help</button>
        <button type="button" id="menu-characters">Character Select</button>
        <button type="button" id="menu-logout">Log Out</button>
        <p id="menu-confirm" hidden></p>
      </div>
    </div>
    <div id="death" class="death" hidden>The cold takes you.</div>
    <div id="gm-debug" class="gm-debug" hidden></div>
  `;

  const pad = root.querySelector<HTMLElement>('#pad')!;
  bindPad(pad);
  bindDpad(pad);
  const applyScheme = (next: 'stick' | 'dpad') => {
    pad.dataset.scheme = next;
    controls.padX = 0;
    controls.padY = 0;
    try {
      localStorage.setItem('aldmoor-move', next);
    } catch {
      /* private mode */
    }
  };
  let stored: 'stick' | 'dpad' = 'stick';
  try {
    stored = localStorage.getItem('aldmoor-move') === 'dpad' ? 'dpad' : 'stick';
  } catch {
    stored = 'stick';
  }
  applyScheme(stored);
  const syncAutoHotbar = () => {
    if (pickedHotbar()) return;
    const next = effectiveHotbar();
    if (document.documentElement.dataset.hotbar === next) return;
    document.documentElement.dataset.hotbar = next;
  };
  window.addEventListener('resize', syncAutoHotbar);
  window.visualViewport?.addEventListener('resize', syncAutoHotbar);
  applyHotbar(effectiveHotbar());
  applySlotNames(readSetting('aldmoor-slot-names', '0') === '1');
  if (fillEnabled() !== storedFill()) applyFill(storedFill());

  const tools = document.createElement('div');
  tools.className = 'corner-tools hud-widget';
  tools.dataset.hud = 'maps';
  tools.innerHTML = `
    ${dragHandle('Move map buttons')}
    <button type="button" id="maps" class="corner-btn" aria-label="Maps">
      <span class="pixel-globe" aria-hidden="true"></span>
    </button>
    <button type="button" id="pack" class="corner-btn" aria-label="Inventory">
      <span class="pixel-pack" aria-hidden="true"></span>
    </button>
    <button type="button" id="abilities" class="corner-btn" aria-label="Abilities">
      <span class="pixel-book" aria-hidden="true"></span>
    </button>
  `;
  document.getElementById('app')?.appendChild(tools);
  const failsafe = document.createElement('div');
  failsafe.className = 'hud-failsafe';
  failsafe.innerHTML = `
    ${dragHandle('Move layout lock')}
    <button type="button" id="hud-lock" class="lock-btn" aria-pressed="true" aria-label="Layout locked. Unlock to move or resize windows.">
      <span class="lock-glyph" aria-hidden="true"></span>
    </button>
    <button type="button" id="hud-reset" class="hud-reset" hidden aria-label="Reset layout">Reset</button>
  `;
  document.getElementById('app')?.appendChild(failsafe);
  failsafe.querySelector<HTMLButtonElement>('#hud-lock')!.addEventListener('click', () => {
    layoutCtl?.setLocked(!(layoutCtl?.isLocked() ?? true));
  });
  failsafe.querySelector<HTMLButtonElement>('#hud-reset')!.addEventListener('click', () => {
    layoutCtl?.reset();
  });
  layoutCtl = bindHudLayout();
  const logLines = root.querySelector<HTMLElement>('#log-lines');
  logLines?.addEventListener(
    'wheel',
    (event) => {
      if (!logLines || logLines.scrollHeight <= logLines.clientHeight + 1) return;
      logLines.scrollTop += event.deltaY;
      event.preventDefault();
      event.stopPropagation();
    },
    { passive: false },
  );
  tools.querySelector('#maps')!.addEventListener('click', () => pushIntent({ type: 'openMaps' }));
  tools.querySelector('#pack')!.addEventListener('click', () => {
    detail = null;
    pushIntent({ type: 'openPack' });
  });
  tools.querySelector('#abilities')!.addEventListener('click', () => {
    bookPick = '';
    pushIntent({ type: 'openBook' });
  });
  root.querySelector<HTMLButtonElement>('#gm-badge')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    pushIntent({ type: 'openGm' });
  });
  root.querySelectorAll<HTMLButtonElement>('.atk').forEach((button) => {
    button.addEventListener('click', (event) => {
      if ((event.target as HTMLElement | null)?.closest('.spell')) return;
      pushIntent({ type: 'toggleAutoAttack' });
    });
  });
  root.querySelectorAll<HTMLButtonElement>('.sit-btn').forEach((button) => {
    button.addEventListener('click', () => pushIntent({ type: 'toggleSit' }));
  });
  bindAbilitySlots(root, api);
  root.querySelectorAll<HTMLButtonElement>('[data-pet]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      pushIntent({ type: 'pet', order: (button.dataset.pet ?? 'follow') as PetCommand });
    });
  });
  root.querySelector('#next')!.addEventListener('click', () => pushIntent({ type: 'cycleTarget' }));
  root.querySelector('#talk')!.addEventListener('click', () => pushIntent({ type: 'interact' }));
  root.querySelector('#torch-place')!.addEventListener('click', () => {
    const state = api.getState();
    const player = state.actors.find((actor) => actor.id === state.playerId);
    const near = player && (state.placedLights ?? []).some((light) => light.zoneId === state.zoneId && Math.hypot(light.x - player.x, light.y - player.y) <= 32);
    pushIntent(near ? { type: 'pickupTorch' } : { type: 'placeTorch' });
  });
  root.querySelector('#book')!.addEventListener('click', () => {
    bookPick = '';
    pushIntent({ type: 'openBook' });
    root.querySelector<HTMLElement>('#game-menu')?.setAttribute('hidden', '');
    root.querySelector('#menu-open')?.setAttribute('aria-expanded', 'false');
  });
  root.querySelector('#journal')!.addEventListener('click', () => {
    abandonId = '';
    pushIntent({ type: 'openJournal' });
  });
  root.querySelector('#camp')!.addEventListener('click', () => {
    closeGameMenu();
    pushIntent({ type: 'openCamp', now: Date.now() });
  });
  root.querySelector('#controls')!.addEventListener('click', () => {
    closeGameMenu();
    pushIntent({ type: 'openControls' });
  });
  root.querySelector('#settings')!.addEventListener('click', () => {
    closeGameMenu();
    pushIntent({ type: 'openSettings' });
  });
  root.querySelector('#menu-help')!.addEventListener('click', () => {
    closeGameMenu();
    pushIntent({ type: 'openHelp' });
  });
  const menuOpen = root.querySelector<HTMLButtonElement>('#menu-open')!;
  const gameMenu = root.querySelector<HTMLElement>('#game-menu')!;
  const menuConfirm = root.querySelector<HTMLElement>('#menu-confirm')!;
  const closeGameMenu = () => {
    gameMenu.hidden = true;
    menuOpen.setAttribute('aria-expanded', 'false');
    menuConfirm.hidden = true;
    menuConfirm.replaceChildren();
  };
  gameMenu.addEventListener('click', (event) => {
    if (event.target === gameMenu) closeGameMenu();
  });
  menuOpen.addEventListener('click', () => {
    const open = gameMenu.hidden;
    if (!open) closeGameMenu();
    else {
      gameMenu.hidden = false;
      menuOpen.setAttribute('aria-expanded', 'true');
      const book = root.querySelector<HTMLButtonElement>('#book');
      if (book) setButtonLabel(book, api.getState().maxMana > 0 ? 'Spells' : 'Abilities');
    }
  });
  root.querySelector('#journal')!.addEventListener('click', () => {
    closeGameMenu();
  });
  const askLeave = (label: string, prompt: string) => {
    menuConfirm.hidden = false;
    menuConfirm.replaceChildren();
    menuConfirm.append(prompt, document.createTextNode(' '));
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.textContent = label;
    const no = document.createElement('button');
    no.type = 'button';
    no.textContent = 'Stay';
    yes.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('aldmoor-leave'));
    });
    no.addEventListener('click', () => {
      menuConfirm.hidden = true;
      menuConfirm.replaceChildren();
    });
    menuConfirm.append(yes, document.createTextNode(' '), no);
  };
  root.querySelector('#menu-characters')!.addEventListener('click', () => {
    askLeave('Save and return', 'Save and return to character select?');
  });
  root.querySelector('#menu-logout')!.addEventListener('click', () => {
    askLeave('Save and log out', 'Save and log out?');
  });
  root.querySelector('#item')!.addEventListener('click', () => {
    const loc = firstConsumable(api.getState(), api.content);
    if (loc) pushIntent({ type: 'use', bag: loc.bag, slot: loc.slot });
  });
  root.querySelector('#help')?.addEventListener('click', () => pushIntent({ type: 'openHelp' }));
  let detail: PanelFocus = null;
  let moreStats = false;
  let merchantNpc: string | null = null;
  let suppressUntil = 0;
  let abandonId = '';
  let journalFolds: JournalFolds = parseJournalFolds(readSetting(JOURNAL_FOLD_KEY, ''));
  let gmStamp = 0;
  let bookPick = '';
  let dragged = false;
  let reopenQueued = false;
  window.addEventListener('aldmoor-pack', () => {
    layoutCtl?.setGearWindows(['character', 'bags']);
    panelKey = '';
  });
  const dismissSheets = (): boolean => {
    const voyage = document.getElementById('voyage');
    if (voyage && !voyage.hidden) return false;
    if (!gameMenu.hidden) {
      closeGameMenu();
      return true;
    }
    const gear = layoutCtl?.gearWindows() ?? [];
    const panelOpen = api.getState().ui.panel !== 'none';
    if (!gear.length && !panelOpen && !detail) return false;
    layoutCtl?.setGearWindows([]);
    detail = null;
    moreStats = false;
    abandonId = '';
    if (panelOpen) pushIntent({ type: 'close' });
    return true;
  };
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!dismissSheets()) return;
    event.preventDefault();
  });

  const loadoutSlots = (): string[] => {
    const live = api.getState().loadout;
    return Array.from({ length: LOADOUT_CAP }, (_, index) => live[index] ?? '');
  };
  const writeLoadout = (slots: string[]) => {
    pushIntent({ type: 'setLoadout', slots });
  };
  const placeAbility = (abilityId: string, index: number) => {
    if (!abilityId || index < 0 || index >= LOADOUT_CAP) return;
    const slots = loadoutSlots();
    const from = slots.indexOf(abilityId);
    const prev = slots[index] ?? '';
    if (from >= 0 && from !== index) slots[from] = prev === abilityId ? '' : prev;
    slots[index] = abilityId;
    writeLoadout(slots);
  };
  const clearAbilitySlot = (index: number) => {
    const slots = loadoutSlots();
    slots[index] = '';
    writeLoadout(slots);
  };

  panel.addEventListener('aldmoor-maps-refresh', () => {
    panelKey = '';
  });
  panel.addEventListener('click', (event) => {
    if (dragged || performance.now() < suppressUntil) {
      dragged = false;
      return;
    }
    const button = (event.target as HTMLElement).closest('button');
    if (!button || button.classList.contains('resize-handle') || button.classList.contains('drag-handle')) return;
    if (button.id === 'sheet-backdrop') {
      dismissSheets();
      return;
    }
    const action = button.dataset.action;
    if (action === 'close') {
      const kind = button.closest<HTMLElement>('[data-sheet]')?.dataset.sheet;
      detail = null;
      moreStats = false;
      if (kind === 'gear') return;
      if (kind === 'character' || kind === 'bags') {
        const next = (layoutCtl?.gearWindows() ?? []).filter((id) => id !== kind);
        layoutCtl?.setGearWindows(next);
        if (!next.length && api.getState().ui.panel === 'pack') pushIntent({ type: 'close' });
        return;
      }
      abandonId = '';
      pushIntent({ type: 'close' });
    } else if (action === 'choice') pushIntent({ type: 'choice', index: Number(button.dataset.index) });
    else if (action === 'gate-pass') pushIntent({ type: 'gatePass' });
    else if (action === 'postern-pass') pushIntent({ type: 'posternPass' });
    else if (action === 'sail' && !button.disabled) pushIntent({ type: 'sail', routeId: button.dataset.route ?? '' });
    else if (action === 'buy') pushIntent({ type: 'buy', itemId: button.dataset.item ?? '' });
    else if (action === 'qty') {
      const row = button.closest('li');
      const input = row?.querySelector<HTMLInputElement>('.qty-input');
      if (input) {
        const max = Number(input.max) || 1;
        const dir = Number(button.dataset.dir) || 0;
        const next = Math.max(1, Math.min(max, (Number(input.value) || 1) + dir));
        input.value = String(next);
        sellQty.set(`${input.dataset.bag}:${input.dataset.slot}`, next);
      }
    } else if (action === 'sell') {
      const row = button.closest('li');
      const input = row?.querySelector<HTMLInputElement>('.qty-input');
      const raw = input ? Number(input.value) : Number.NaN;
      pushIntent({
        type: 'sell',
        bag: Number(button.dataset.bag),
        slot: Number(button.dataset.slot),
        qty: Number.isFinite(raw) ? raw : undefined,
      });
    }
    else if (action === 'sell-bag') pushIntent({ type: 'sellBag', holder: Number(button.dataset.holder) });
    else if (action === 'barter-tab') setBarterTab((button.dataset.tab as BarterTab) || 'goods');
    else if (action === 'barter-give') addGive(Number(button.dataset.bag), Number(button.dataset.slot), button.dataset.item ?? '', Number(button.dataset.cap) || 1, Number(button.dataset.list) || 0);
    else if (action === 'barter-get') addGet(button.dataset.item ?? '', Number(button.dataset.list) || 0);
    else if (action === 'barter-back') addBack(button.dataset.item ?? '', Number(button.dataset.list) || 0, Number(button.dataset.cap) || 1);
    else if (action === 'barter-qty') shiftLine(button.dataset.key ?? '', Number(button.dataset.dir) || 0, Number(button.dataset.cap) || 1);
    else if (action === 'barter-drop') dropLine(button.dataset.key ?? '');
    else if (action === 'barter-junk') offerJunk(api.getState(), api);
    else if (action === 'barter-clear') clearTray();
    else if (action === 'barter-trade') {
      const deal = barterLines();
      for (const line of deal) {
        if (line.side === 'give' && line.bag !== undefined && line.slot !== undefined) pushIntent({ type: 'sell', bag: line.bag, slot: line.slot, qty: line.qty });
      }
      for (const line of deal) {
        if (line.side === 'get') {
          for (let n = 0; n < line.qty; n += 1) pushIntent({ type: 'buy', itemId: line.itemId });
        } else if (line.side === 'back') {
          for (let n = 0; n < line.qty; n += 1) pushIntent({ type: 'buy', itemId: line.itemId, buyback: true });
        }
      }
      clearTray();
    } else if (action === 'open-controls') pushIntent({ type: 'openControls' });
    else if (action === 'start-run') pushIntent({ type: 'startRun', id: button.dataset.run ?? '', now: Date.now() });
    else if (action === 'leave-run') pushIntent({ type: 'leaveRun' });
    else if (action === 'claim-bounty') pushIntent({ type: 'claimBounty', id: button.dataset.bounty ?? '' });
    else if (action === 'start-job') pushIntent({ type: 'startJob', kind: (button.dataset.job as 'gather' | 'scout' | 'craft') || 'gather', now: Date.now() });
    else if (action === 'cancel-job') pushIntent({ type: 'cancelJob' });
    else if (action === 'list-lot') {
      const pick = firstListable(api.getState());
      if (pick) pushIntent({ type: 'listAuction', bag: pick.bag, slot: pick.slot, price: itemSellPrice(api.content, pick.stack.itemId, pick.stack.qty), now: Date.now() });
    } else if (action === 'cancel-lot') pushIntent({ type: 'cancelListing', id: button.dataset.lot ?? '' });
    else if (action === 'buy-lot') pushIntent({ type: 'buyLot', id: button.dataset.lot ?? '' });
    else if (action === 'dismiss-welcome') pushIntent({ type: 'dismissWelcome' });
    else if (action === 'bug-send') {
      const form = button.closest('form');
      const field = form?.querySelector<HTMLTextAreaElement>('[data-bug="body"]');
      void sendBugReport(bugContext(api, field?.value ?? '')).then(() => {
        paintBugNote();
        if (!editingText()) panelKey = '';
      });
    }
    else if (action === 'use') pushIntent({ type: 'use', bag: Number(button.dataset.bag), slot: Number(button.dataset.slot) });
    else if (action === 'place-torch') pushIntent({ type: 'placeTorch' });
    else if (action === 'pickup-torch') pushIntent({ type: 'pickupTorch' });
    else if (action === 'equip') pushIntent({ type: 'equip', bag: Number(button.dataset.bag), slot: Number(button.dataset.slot) });
    else if (action === 'open-bag') {
      const layout = placedGearLayout(window.innerWidth, window.innerHeight, liveInset());
      layoutCtl?.setBagPage(bagPageForHolder(api.getState(), layout, Number(button.dataset.holder)));
    } else if (action === 'bag-page' || action === 'shop-page') {
      const dir = Number(button.dataset.dir) || 0;
      if (action === 'bag-page') layoutCtl?.setBagPage((layoutCtl?.bagPage() ?? 0) + dir);
      else merchantPageLive = Math.max(0, merchantPageLive + dir);
    } else if (action === 'more-stats') moreStats = true;
    else if (action === 'unequip') pushIntent({ type: 'unequip', slot: (button.dataset.equipSlot ?? 'head') as EquipSlot });
    else if (action === 'focus-item' || action === 'focus-slot' || action === 'inspect') {
      const next = readFocus(button);
      const same = focusKeyOf(detail) === focusKeyOf(next) && focusKeyOf(next) !== '';
      const hover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      detail = same && !hover ? null : next;
      if (!detail) moreStats = false;
    } else if (action === 'clear-inspect') {
      detail = null;
      moreStats = false;
    }
    else if (action === 'book-pick') {
      const id = button.dataset.ability ?? '';
      bookPick = bookPick === id ? '' : id;
    } else if (action === 'book-slot') {
      const index = Number(button.dataset.slot);
      if (bookPick) {
        placeAbility(bookPick, index);
        bookPick = '';
      } else {
        const id = button.dataset.ability ?? '';
        if (id) bookPick = id;
      }
    } else if (action === 'book-clear') {
      clearAbilitySlot(Number(button.dataset.slot));
      bookPick = '';
    } else if (action === 'journal-fold') {
      const fold = button.dataset.fold === 'done' ? 'done' : 'active';
      journalFolds = { ...journalFolds, [fold]: !journalFolds[fold] };
      try {
        localStorage.setItem(JOURNAL_FOLD_KEY, serializeJournalFolds(journalFolds));
      } catch {
        /* private mode */
      }
    } else if (action === 'abandon-ask') abandonId = button.dataset.quest ?? '';
    else if (action === 'abandon-no') abandonId = '';
    else if (action === 'abandon-yes') {
      const id = button.dataset.quest ?? '';
      abandonId = '';
      pushIntent({ type: 'abandonQuest', id });
    } else if (action === 'reload') window.location.reload();
    else if (action === 'set-hotbar') applyHotbar(button.dataset.value === 'arc' ? 'arc' : 'bar', true);
    else if (action === 'set-names') applySlotNames(document.documentElement.dataset.slotNames !== '1');
    else if (action === 'set-fill') {
      applyFill(!fillEnabled());
      button.setAttribute('aria-pressed', fillEnabled() ? 'true' : 'false');
    }
    else if (action === 'set-move') applyScheme(button.dataset.value === 'dpad' ? 'dpad' : 'stick');
    else if (action === 'toggle-mute') {
      const muted = api.audio.toggleMute();
      button.setAttribute('aria-pressed', muted ? 'true' : 'false');
      setButtonLabel(button, muted ? 'Sound off' : 'Sound on');
    }
    else if (action === 'help-tab') {
      const tab = button.dataset.tab;
      if (tab === 'controls' || tab === 'combat' || tab === 'world' || tab === 'saves') helpTab = tab;
      panelKey = '';
    } else if (action === 'toggle-help-hud') {
      const on = !readPlayToggle(SHOW_HELP_KEY);
      writePlayToggle(SHOW_HELP_KEY, on);
      const dock = document.getElementById('help-dock');
      if (dock) dock.hidden = !on;
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      layoutCtl?.refresh();
    } else if (action === 'toggle-dps') {
      const next = !dpsEnabled();
      try {
        localStorage.setItem(DPS_KEY, next ? '1' : '0');
      } catch {
        /* private mode */
      }
      const widget = document.getElementById('dps');
      if (widget) widget.hidden = !next;
      layoutCtl?.refresh();
    }     else if (action === 'toggle-aa-kill') {
      pushIntent({ type: 'setAutoOffOnKill', on: !api.getState().autoAttackOffOnKill });
    } else if (action === 'toggle-tap-move') {
      const on = !api.getState().tapToMove;
      writePlayToggle(TAP_MOVE_KEY, on);
      pushIntent({ type: 'setTapMove', on });
    } else if (action === 'toggle-auto-move') {
      const on = !api.getState().autoMoveTarget;
      writePlayToggle(AUTO_MOVE_KEY, on);
      pushIntent({ type: 'setAutoMove', on });
    } else if (action === 'toggle-easy') {
      writePlayToggle(EASY_MODE_KEY, !readPlayToggle(EASY_MODE_KEY));
      panelKey = '';
    } else if (action === 'toggle-show-build') {
      const on = !readPlayToggle(SHOW_BUILD_KEY);
      writePlayToggle(SHOW_BUILD_KEY, on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      syncBuildChip();
    } else if (action === 'toggle-motion') {
      const next = !reduceMotion();
      writePlayToggle(REDUCE_MOTION_KEY, next);
      document.documentElement.dataset.reduceMotion = next ? '1' : '0';
    } else if (action === 'ask-directions') {
      pushIntent({ type: 'askDirections' });
    }
    else if (action === 'toggle-lock') layoutCtl?.setLocked(!(layoutCtl?.isLocked() ?? true));
    else if (action === 'reset-layout') layoutCtl?.reset();
    else if (action === 'ui-preset') {
      const id = button.dataset.value ?? 'frost';
      const base = defaultUi(api.getState().raceId);
      pushIntent({ type: 'setUi', prefs: { ...base, mode: 'custom', preset: id, accent: '', window: '', windows: { ...api.getState().uiPrefs.windows } } });
    }     else if (action === 'ui-race') {
      pushIntent({ type: 'setUi', prefs: defaultUi(api.getState().raceId) });
    } else if (action === 'gm-toggle') {
      if (!readGmAuth()) return;
      const on = !readGmOn();
      writeGmOn(on);
      pushIntent({ type: on ? 'gmOn' : 'gmOff' });
      gmStamp += 1;
    } else if (action === 'gm-open') {
      pushIntent({ type: 'openGm' });
    } else if (action === 'gm-flag') {
      const flag = button.dataset.flag;
      if (flag !== 'invulnerable' && flag !== 'noclip' && flag !== 'reveal' && flag !== 'overlay') return;
      const gm = api.getState().gm;
      const next = !gm[flag];
      const powers: GmPowers = {
        invulnerable: flag === 'invulnerable' ? next : gm.invulnerable,
        speed: gm.speed,
        noclip: flag === 'noclip' ? next : gm.noclip,
        reveal: flag === 'reveal' ? next : gm.reveal,
        overlay: flag === 'overlay' ? next : gm.overlay,
      };
      writeGmPowers(powers);
      pushIntent({ type: 'gmPowers', [flag]: next });
    } else if (action === 'gm-speed') {
      const speed = Number(button.dataset.value);
      const gm = api.getState().gm;
      writeGmPowers({ invulnerable: gm.invulnerable, speed, noclip: gm.noclip, reveal: gm.reveal, overlay: gm.overlay });
      pushIntent({ type: 'gmPowers', speed });
    } else if (action === 'gm-go') {
      const select = button.closest('.sheet')?.querySelector<HTMLSelectElement>('[data-gm="dest"]');
      const [zoneId, xs, ys] = (select?.value ?? '').split('|');
      const x = Number(xs);
      const y = Number(ys);
      if (!zoneId || !Number.isFinite(x) || !Number.isFinite(y)) return;
      pushIntent({ type: 'gmTeleport', zoneId, x, y });
    } else if (action === 'gm-level') {
      const input = button.closest('.sheet')?.querySelector<HTMLInputElement>('[data-gm="level"]');
      pushIntent({ type: 'gmLevel', level: Number(input?.value) });
    } else if (action === 'gm-kill') pushIntent({ type: 'gmKill' });
    else if (action === 'gm-reset') pushIntent({ type: 'gmResetQuests' });
    else if (action === 'gm-spawn') pushIntent({ type: 'gmSpawnItem', itemId: button.dataset.item ?? '', rarity: button.dataset.rarity === 'green' || button.dataset.rarity === 'blue' || button.dataset.rarity === 'purple' || button.dataset.rarity === 'orange' || button.dataset.rarity === 'gray' || button.dataset.rarity === 'white' ? button.dataset.rarity : undefined });
    const focusOnly = action === 'focus-item' || action === 'focus-slot' || action === 'inspect' || action === 'clear-inspect' || action === 'gm-unlock';
    if (!focusOnly) panelKey = '';
  });

  let panelKey = '';
  let gmLockNote = '';
  const showGmLockNote = () => {
    const note = document.querySelector<HTMLElement>('[data-gm="lock-note"]');
    if (note) note.textContent = gmLockNote;
  };
  const revealGmPassword = (event: Event) => {
    focusGmPassword(event.target);
    focusTextField(event.target);
  };
  panel.addEventListener('touchstart', revealGmPassword, { capture: true, passive: true });
  panel.addEventListener('click', revealGmPassword, true);
  panel.addEventListener('focusout', (event) => {
    if (!(event.target instanceof HTMLInputElement) || event.target.dataset.gm !== 'password') return;
    const foot = event.target.closest('.sheet')?.querySelector<HTMLElement>('.sheet-foot');
    if (foot) foot.hidden = false;
  });
  panel.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.dataset.gm !== 'unlock') return;
    event.preventDefault();
    const input = form.querySelector<HTMLInputElement>('[data-gm="password"]');
    const typed = input?.value ?? '';
    if (input) {
      input.value = '';
      input.blur();
    }
    void gmPasswordMatches(typed).then((ok) => {
      if (!ok) {
        gmLockNote = 'That password does not unlock it.';
        showGmLockNote();
        return;
      }
      gmLockNote = '';
      writeGmAuth(true);
      showGmLockNote();
      gmStamp += 1;
      panelKey = '';
    });
  });
  const keepPasswordVisible = () => seatGmPassword();
  window.visualViewport?.addEventListener('resize', keepPasswordVisible);
  window.visualViewport?.addEventListener('scroll', keepPasswordVisible);
  if (import.meta.env.DEV) {
    const testWindow = window as Window & {
      __aldmoorTest?: {
        unlockGm: () => void;
        standAtSiege: () => boolean;
        peek: () => { debug: boolean; x: number; y: number; siege: boolean; bx: number; by: number };
        standAtMob: () => void;
        standOnSnow: () => void;
        enterZone: (zoneId: string) => void;
        standAt: (x: number, y: number) => void;
        openPanel: (id: string) => void;
        openBarter: (filled?: boolean) => void;
        seedSide: () => void;
        refit: () => void;
        setGmHash: (hash: string | null) => void;
        setKeyboardBand: (band: { top: number; bottom: number } | null) => void;
        seatPassword: () => void;
      };
    };
    testWindow.__aldmoorTest = {
      refit() {
        refitLabelsNow();
      },
      setGmHash(hash: string | null) {
        useGmPasswordHashForTests(hash);
      },
      setKeyboardBand(band: { top: number; bottom: number } | null) {
        gmKeyboardBand = band;
      },
      seatPassword() {
        seatGmPassword();
      },
      unlockGm() {
        writeGmAuth(true);
        writeGmOn(true);
        pushIntent({ type: 'gmOn' });
        pushIntent({ type: 'openGm' });
        gmStamp += 1;
        panelKey = '';
      },
      seedSide() {
        const quest = api.getState().quests.wolf_pelts;
        if (quest && quest.stage === 'none') quest.stage = 'active';
      },
      openBarter(filled = false) {
        const state = api.getState();
        const npc = state.actors.find((actor) => actor.kind === 'npc' && actor.defId === 'brenna') ?? state.actors.find((actor) => actor.kind === 'npc');
        if (!npc) return;
        state.ui.panel = 'merchant';
        state.ui.npcId = npc.id;
        state.ui.nodeId = null;
        if (!filled) clearTray();
        else {
          const bag = state.bags.findIndex((entry) => entry);
          if (bag >= 0) {
            const slot = state.bags[bag]?.slots.findIndex((entry) => entry);
            const stack = slot !== undefined && slot >= 0 ? state.bags[bag]?.slots[slot] : undefined;
            if (stack && slot !== undefined && slot >= 0) addGive(bag, slot, stack.itemId, stack.qty, stack.rarity ? 1 : api.content.items[stack.itemId]?.value ?? 1);
          }
        }
        panelKey = '';
      },
      peek() {
        const state = api.getState();
        const player = state.actors.find((actor) => actor.id === state.playerId);
        return {
          debug: state.debug,
          x: player?.x ?? 0,
          y: player?.y ?? 0,
          siege: Boolean(state.siege?.active),
          bx: state.siege?.outerX ?? 0,
          by: state.siege?.outerY ?? 0,
          tiles: state.siege?.tiles ?? [],
        };
      },
      standAtSiege() {
        const state = api.getState();
        if (!state.siege?.active) state.forceSiege = true;
        const siege = state.siege;
        const player = state.actors.find((actor) => actor.id === state.playerId);
        if (!siege?.active || !player) return false;
        const inX = siege.innerX - siege.breachX;
        const inY = siege.innerY - siege.breachY;
        const len = Math.hypot(inX, inY) || 1;
        pushIntent({
          type: 'debugTeleport',
          x: siege.breachX + (inX / len) * 10,
          y: siege.breachY + (inY / len) * 10 + 14,
        });
        pushIntent({ type: 'clearTarget' });
        const banner = document.getElementById('siege-banner');
        if (banner) {
          banner.hidden = false;
          banner.textContent = `Siege breach! Raiders split the wall at ${api.map.townName || 'Hoffender'}.`;
        }
        return true;
      },
      standAtMob() {
        const state = api.getState();
        const player = state.actors.find((actor) => actor.id === state.playerId);
        const mobs = state.actors.filter((actor) => actor.kind === 'mob' && actor.alive && !actor.ally && !actor.pet);
        const mob =
          mobs.find((actor) => actor.defId === 'gate_rat' || actor.name === 'hedge rat') ??
          mobs.find((actor) => actor.defId === 'snow_rat' || actor.defId === 'young_wolf') ??
          mobs[0];
        if (!player || !mob) return;
        pushIntent({ type: 'debugTeleport', x: mob.x - 4, y: mob.y - 28 });
        pushIntent({ type: 'target', id: mob.id });
        state.autoAttack = true;
      },
      standOnSnow() {
        const map = api.map;
        const player = api.getState().actors.find((actor) => actor.id === api.getState().playerId);
        if (!player) return;
        const originTx = Math.floor(player.x / map.tileWidth);
        const originTy = Math.floor(player.y / map.tileWidth);
        let best: { x: number; y: number; d: number } | null = null;
        for (let ty = 8; ty < map.height - 8; ty++) {
          for (let tx = 8; tx < map.width - 8; tx++) {
            const id = map.ground[ty * map.width + tx] ?? 0;
            if (id !== 1 && id !== 2 && id !== 3) continue;
            if (map.collision[ty * map.width + tx] !== 0) continue;
            const d = Math.hypot(tx - originTx, ty - originTy);
            if (d < 6 || d > 28) continue;
            if (!best || d < best.d) best = { x: tx * map.tileWidth + 8, y: ty * map.tileWidth + 8, d };
          }
        }
        if (best) pushIntent({ type: 'debugTeleport', x: best.x, y: best.y });
      },
      enterZone(zoneId: string) {
        const dest = api.zones[zoneId];
        if (!dest) return;
        const spawn = dest.spawns.find((entry) => entry.kind === 'spawn') ?? dest.bind;
        pushIntent({ type: 'debugZone', zoneId, x: spawn.x, y: spawn.y });
      },
      standAt(x: number, y: number) {
        pushIntent({ type: 'debugTeleport', x, y });
      },
      openPanel(id: string) {
        if (id === 'journal') pushIntent({ type: 'openJournal' });
        else if (id === 'book') pushIntent({ type: 'openBook' });
        else if (id === 'settings') pushIntent({ type: 'openSettings' });
        else if (id === 'help') pushIntent({ type: 'openHelp' });
        else if (id === 'controls') pushIntent({ type: 'openControls' });
        else if (id === 'maps') pushIntent({ type: 'openMaps' });
        else if (id === 'pack') pushIntent({ type: 'openPack' });
        else if (id === 'gm') pushIntent({ type: 'openGm' });
        else if (id === 'camp') pushIntent({ type: 'openCamp', now: Date.now() });
        else return;
        panelKey = '';
      },
    };
  }
  let hintedFight = false;
  let hintedSell = false;
  let hintedStart = false;
  let lastLevel = api.getState().level;
  const startItems = countQty(api.getState());
  bindBagDrag(
    panel,
    () => {
      dragged = true;
    },
    () => performance.now() < suppressUntil,
  );
  bindGearHold(panel, (host) => {
    suppressUntil = performance.now() + 500;
    detail = readFocus(host);
    moreStats = false;
  });
  const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  panel.addEventListener('pointerover', (event) => {
    if (!finePointer() || event.buttons !== 0) return;
    const host = inspectHost(event.target);
    if (!host || !host.dataset.item) return;
    detail = readFocus(host);
  });
  panel.addEventListener('pointerout', (event) => {
    if (!finePointer()) return;
    const next = event.relatedTarget;
    if (next instanceof Element && (next.closest('#item-popover') || next.closest('#window-host') || next.closest('.sheet'))) return;
    detail = null;
  });
  bindBookDrag(panel, api, () => {
    dragged = true;
  });

  const showToast = (text: string) => {
    toast.textContent = text;
    toast.hidden = false;
    layoutCtl?.refresh();
    window.setTimeout(() => {
      if (toast.textContent === text) toast.hidden = true;
    }, 4600);
  };
  const showLevelUp = (level: number) => {
    levelUp.replaceChildren();
    const span = document.createElement('span');
    span.textContent = `Level ${level}`;
    levelUp.appendChild(span);
    levelUp.hidden = false;
    window.setTimeout(() => {
      if (span.isConnected) levelUp.hidden = true;
    }, 2800);
  };
  panel.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    if (target.classList.contains('qty-input')) {
      const max = Number(target.max) || 1;
      const next = Math.max(1, Math.min(max, Math.floor(Number(target.value) || 1)));
      sellQty.set(`${target.dataset.bag}:${target.dataset.slot}`, next);
      const button = target.closest('li')?.querySelector<HTMLButtonElement>('[data-action="sell"]');
      const unit = Number(target.dataset.unit) || 0;
      if (button) setButtonLabel(button, `Sell ${formatCoin(unit * next)}`);
      return;
    }
    const audioBus = target.dataset.audio;
    if (audioBus === 'master' || audioBus === 'sfx' || audioBus === 'ambience' || audioBus === 'music') {
      api.audio.setVolume(audioBus, Number(target.value) / 100);
      const readout = target.closest('.slider')?.querySelector('[data-audio-readout]');
      if (readout) readout.textContent = `${Math.round(Number(target.value))}%`;
      return;
    }
    if (target.dataset.zoom === 'camera') {
      const state = api.getState();
      const zoom = clampZoomForView(Number(target.value), window.innerWidth, window.innerHeight);
      pushIntent({ type: 'setZoom', zoom });
      writeCameraZoom(zoom, currentZoomSlot());
      const readout = target.closest('.slider')?.querySelector('[data-zoom-readout]');
      if (readout) readout.textContent = zoom.toFixed(2);
      return;
    }
    const key = target.dataset.ui;
    if (!key) return;
    const state = api.getState();
    const prefs: UiPrefs = { ...state.uiPrefs, windows: { ...state.uiPrefs.windows }, mode: 'custom' };
    if (key === 'opacity') prefs.opacity = Number(target.value) / 100;
    else if (key === 'scale') prefs.scale = Number(target.value) / 100;
    else if (key === 'accent') {
      prefs.preset = 'custom';
      prefs.accent = target.value;
    } else if (key === 'window') {
      prefs.preset = 'custom';
      prefs.window = target.value;
    } else if (key === 'win-opacity') {
      const id = (panel.querySelector<HTMLSelectElement>('[data-ui="win-id"]')?.value ?? 'vitals');
      prefs.windows[id] = Number(target.value) / 100;
    }
    pushIntent({ type: 'setUi', prefs });
  });
  panel.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement;
    if (target.dataset.bug === 'files') {
      setBugAttachments([...(target.files ?? [])]);
      paintBugNote();
      return;
    }
    if (target.dataset.audio !== 'master' && target.dataset.audio !== 'sfx' && target.dataset.audio !== 'ambience' && target.dataset.audio !== 'music') return;
    api.audio.unlock();
    api.audio.play('ui');
  });
  let focusPanel = api.getState().ui.panel;
  const tick = () => {
    const state = api.getState();
    applyTheme(state.uiPrefs ?? defaultUi(state.raceId), state.raceId);
    if (state.ui.panel !== focusPanel) {
      focusPanel = state.ui.panel;
      detail = null;
    }
    if (!hintedStart && state.tick > 0) {
      hintedStart = true;
      const hints: Record<string, string> = {
        barbarian: 'The pad walks. Tap to move is in Settings. North of the gate is the Frostmere Wilds.',
        human: 'The pad walks. Tap to move is in Settings. You are in Thornhaven. The east gate leads to the south lane.',
        dwarf: 'The pad walks. Tap to move is in Settings. You are in Brightforge. The slopes start at the south gate.',
        high_elf: 'The pad walks. Tap to move is in Settings. North of the wall is the Eldenweald.',
        wood_elf: 'The pad walks. Tap to move is in Settings. You are in Canipure. The Greenreach is west.',
        ogre: 'The pad walks. Tap to move is in Settings. You are in Grokthul Hold. The valley is outside the fire.',
        halfling: 'The pad walks. Tap to move is in Settings. You are in Bramblebrook. The rows start outside the green.',
        dark_elf: 'The pad walks. Tap to move is in Settings. You are in Illindral. Hares and moths stand just outside the north gate.',
        troll: 'The pad walks. Tap to move is in Settings. You are in Rotmaw. Toads and rats are just outside the gate.',
        zasarizian: 'The pad walks. Tap to move is in Settings. You are in Zasar. Dust lizards stand just outside the north gate.',
      };
      showToast(hints[state.raceId] ?? 'The pad walks. Tap to move is in Settings.');
    }
    recordVisit(state, api.zones[state.zoneId] ?? api.map, api.zones);
    recordWalk(state, api.zones[state.zoneId] ?? api.map);
    paintVitals(root, state, api);
    paintDps(root, state);
    if (state.ui.npcId !== merchantNpc) {
      merchantNpc = state.ui.npcId;
      merchantPageLive = 0;
    }
    const gear = layoutCtl?.gearWindows().join(',') ?? '';
    const playing = document.getElementById('gate')?.hidden === true;
    if (playing && !hudWasPlaying) layoutCtl?.refresh();
    hudWasPlaying = playing;
    if (playing && gear && state.ui.panel === 'none' && !state.dead) {
      if (!reopenQueued) {
        reopenQueued = true;
        pushIntent({ type: 'openPack', quiet: true });
      }
    } else reopenQueued = false;
    const view = `${window.innerWidth}x${window.innerHeight}`;
    const focusKey = focusKeyOf(detail);
    const key = `${panelSignature(state)}|${gear}|${layoutCtl?.bagPage() ?? 0}|${merchantPageLive}|${moreStats ? 1 : 0}|${view}|${abandonId}|${journalFolds.active ? 1 : 0}${journalFolds.done ? 1 : 0}|${bookPick}|${gmStamp}`;
    rememberTyped(panel);
    // Rebuilding the sheet drops the focused field. iOS then closes the keyboard, and a later focus() cannot open it.
    if (key !== panelKey && !editingText()) {
      panelKey = key;
      merchantPageLive = paintPanel(panel, state, api, detail, abandonId, journalFolds, bookPick, moreStats);
      restoreTyped(panel);
      showGmLockNote();
    }
    paintBugNote();
    paintPopover(panel, state, api, moreStats ? null : detail);
    paintReward(state, api);
    if (!hintedFight && state.ui.panel === 'none' && !isSafe(api.map, getXY(state).x, getXY(state).y)) {
      hintedFight = true;
      if (state.maxMana > 0) showToast('Tap a wolf, then Shard. Rime slows a pack. The blue bar is mana.');
      else showToast('Tap a wolf, then ATK. The button fills between swings.');
    }
    const items = countQty(state);
    if (!hintedSell && items > startItems) {
      hintedSell = true;
      const here = api.zones[state.zoneId] ?? api.map;
      const exitZone = here.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone)?.toZone;
      showToast(peltSaleTip(state.zoneId, state.bindZone, exitZone));
    }
    if (state.level > lastLevel) {
      lastLevel = state.level;
      showLevelUp(state.level);
    }
    paintTracker(root, state, api);
    syncBuildChip();
    paintGmChrome(root, state, api, fpsRead());
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  panel.addEventListener('input', (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.dataset.gm !== 'find') return;
    const list = input.closest('.sheet')?.querySelector<HTMLElement>('[data-gm="results"]');
    if (!list) return;
    const query = input.value.trim().toLowerCase();
    if (query.length < 1) {
      list.innerHTML = '';
      return;
    }
    const rows = Object.values(api.content.items)
      .filter((item) => item.name.toLowerCase().includes(query) || item.id.includes(query))
      .slice(0, 40);
    list.innerHTML = rows
      .map(
        (item) =>
          `<li><button type="button" data-action="gm-spawn" data-item="${escapeHtml(item.id)}">${escapeHtml(item.name)}</button><button type="button" data-action="gm-spawn" data-item="${escapeHtml(item.id)}" data-rarity="green">Green</button><button type="button" data-action="gm-spawn" data-item="${escapeHtml(item.id)}" data-rarity="blue">Blue</button><button type="button" data-action="gm-spawn" data-item="${escapeHtml(item.id)}" data-rarity="purple">Purple</button><button type="button" data-action="gm-spawn" data-item="${escapeHtml(item.id)}" data-rarity="orange">Orange</button></li>`,
      )
      .join('');
  });
}

function getXY(state: GameState): { x: number; y: number } {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  return player ?? { x: 0, y: 0 };
}

function resourceNow(state: GameState, api: GameApi): { have: number; label: string } {
  const kind = api.content.classes[state.classId]?.resource ?? 'none';
  if (kind === 'mana') return { have: state.mana, label: 'mana' };
  if (kind === 'rage') return { have: state.focus, label: 'rage' };
  if (kind === 'guile') return { have: state.focus, label: 'guile' };
  return { have: 0, label: '' };
}

function paintAttack(root: HTMLElement, state: GameState, api: GameApi): void {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return;
  const delay = (state.equipment.primary && api.content.items[state.equipment.primary]?.delayMs) || 2600;
  const remain = Math.max(0, player.attackMs);
  const frac = delay > 0 ? Math.max(0, Math.min(1, remain / delay)) : 0;
  const weaponId = state.equipment.primary ?? '';
  const art = weaponId ? iconStyle(weaponId) : '';
  const grip = weaponId ? api.content.items[weaponId]?.grip : undefined;
  const ranged = grip === 'bow' || grip === 'thrown' || grip === 'sling';
  const wet = isSwimming(api.map, player.x, player.y);
  root.querySelectorAll<HTMLButtonElement>('.atk').forEach((button) => {
    const face = attackFace(state.autoAttack, ranged, wet);
    button.style.setProperty('--cd', String(Math.round(frac * 100)));
    button.setAttribute('aria-pressed', face.on ? 'true' : 'false');
    button.setAttribute('aria-label', face.aria);
    button.classList.toggle('is-selected', face.on);
    button.classList.toggle('is-on', face.on);
    button.classList.toggle('is-wet', wet);
    if (button.classList.contains('util-atk')) setButtonLabel(button, face.label);
    const badge = button.querySelector<HTMLElement>('.atk-state');
    if (badge) badge.hidden = !face.on;
    const icon = button.querySelector<HTMLElement>('.weapon-art');
    if (icon) icon.setAttribute('style', art ?? '');
    const timer = button.querySelector('.slot-timer');
    if (timer) timer.textContent = frac > 0.08 && remain >= 800 ? `${Math.ceil(remain / 1000)}s` : '';
  });
}

function paintSpell(button: HTMLButtonElement, id: string | undefined, state: GameState, api: GameApi, selected: number): void {
  const index = Number(button.dataset.spell ?? '-1');
  const art = button.querySelector<HTMLElement>('.slot-art');
  const timer = button.querySelector('.slot-timer');
  const pip = button.querySelector('.slot-pip');
  const name = button.querySelector('.slot-name');
  button.classList.remove('is-empty', 'is-cooling', 'is-dry', 'is-selected');
  if (!id || !api.content.abilities[id]) {
    button.classList.add('is-empty');
    delete button.dataset.ability;
    button.style.setProperty('--cd', '0');
    if (art) art.setAttribute('style', '');
    if (timer) timer.textContent = '';
    if (pip) pip.textContent = '';
    if (name instanceof HTMLElement) {
      delete name.dataset.full;
      name.textContent = '';
    }
    button.setAttribute('aria-label', `Empty ability slot ${index + 1}`);
    return;
  }
  const ability = api.content.abilities[id];
  button.dataset.ability = id;
  const cd = state.cooldowns[id] ?? 0;
  const cost = ability.mana ?? 0;
  const pool = resourceNow(state, api);
  const dry = cost > 0 && pool.have < cost;
  const cooling = cd > 0;
  const frac = ability.cooldownMs > 0 ? Math.max(0, Math.min(1, cd / ability.cooldownMs)) : 0;
  button.style.setProperty('--cd', String(Math.round(frac * 100)));
  const wet = isSwimming(api.map, state.actors.find((actor) => actor.id === state.playerId)?.x ?? 0, state.actors.find((actor) => actor.id === state.playerId)?.y ?? 0);
  button.classList.toggle('is-cooling', cooling);
  button.classList.toggle('is-dry', dry);
  button.classList.toggle('is-wet', wet);
  button.classList.toggle('is-selected', index === selected);
  button.classList.toggle('is-signature', ability.signature === true);
  if (art) art.setAttribute('style', iconStyle(id) ?? '');
  if (timer) timer.textContent = cooling ? `${Math.ceil(cd / 1000)}s` : '';
  if (pip) pip.textContent = cost > 0 ? String(cost) : '';
  if (name instanceof HTMLElement) rememberLabel(name, ability.short ?? ability.name);
  const costLabel = cost > 0 ? `, ${cost} ${pool.label}` : '';
  button.setAttribute('aria-label', `${ability.name}${costLabel}${cooling ? `, ${Math.ceil(cd / 1000)} seconds` : ''}`);
}

function bindAbilitySlots(root: HTMLElement, api: GameApi): void {
  let suppressClick = false;
  let hold = 0;
  const tip = root.querySelector<HTMLElement>('#ability-tip');
  const hideTip = () => {
    if (tip) tip.hidden = true;
  };
  root.addEventListener('pointerdown', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.spell');
    if (!button || !root.contains(button)) {
      hideTip();
      return;
    }
    const pointer = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    window.clearTimeout(hold);
    hold = window.setTimeout(() => {
      suppressClick = true;
      showAbilityTip(button, api, tip);
    }, 460);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 14) window.clearTimeout(hold);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      window.clearTimeout(hold);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', up);
    };
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
  });
  root.addEventListener('click', (event) => {
    const toggle = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action="tracker-toggle"]');
    if (toggle) {
      const widget = toggle.closest('#quest-tracker');
      if (widget?.classList.contains('is-one')) {
        trackerTap = true;
        paintTracker(root, api.getState(), api);
      } else {
        const open = readSetting('aldmoor-tracker', '1') !== '0';
        try {
          localStorage.setItem('aldmoor-tracker', open ? '0' : '1');
        } catch {
          /* private mode */
        }
        paintTracker(root, api.getState(), api);
      }
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.spell');
    if (!button || !root.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    hideTip();
    const id = button.dataset.ability;
    if (!id || button.classList.contains('is-cooling') || button.classList.contains('is-dry') || button.classList.contains('is-empty')) return;
    root.dataset.selected = button.dataset.spell ?? '0';
    pushIntent({ type: 'ability', id });
  });
}

function showAbilityTip(button: HTMLButtonElement, api: GameApi, tip: HTMLElement | null): void {
  if (!tip) return;
  const id = button.dataset.ability;
  const ability = id ? api.content.abilities[id] : undefined;
  if (!ability) {
    tip.hidden = true;
    return;
  }
  const state = api.getState();
  const cost = ability.mana ?? 0;
  const pool = resourceNow(state, api);
  const costLine = cost > 0 ? `${cost} ${pool.label}` : 'no cost';
  const cool = `${Math.max(1, Math.round(ability.cooldownMs / 1000))}s cooldown`;
  const who = classListLabel(api.content, ability.id);
  tip.innerHTML = `<strong>${escapeHtml(ability.name)}</strong><small>${escapeHtml(costLine)} · ${cool}${who ? ` · ${escapeHtml(who)}` : ''}</small><p>${escapeHtml(ability.blurb ?? '')}</p>`;
  tip.hidden = false;
  const rect = button.getBoundingClientRect();
  const width = 200;
  tip.style.width = `${width}px`;
  const placed = clearBoxOfExclusion(
    {
      x: Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2)),
      y: Math.max(8, rect.top - tip.offsetHeight - 8),
      w: width,
      h: tip.offsetHeight,
    },
    window.innerWidth,
    window.innerHeight,
    liveInset(),
  );
  tip.style.left = `${placed.x}px`;
  tip.style.top = `${placed.y}px`;
}

function bindDpad(pad: HTMLElement): void {
  const held = new Set<string>();
  const sync = () => {
    if (pad.dataset.scheme !== 'dpad') {
      held.clear();
      return;
    }
    let x = 0;
    let y = 0;
    if (held.has('e')) x += 1;
    if (held.has('w')) x -= 1;
    if (held.has('s')) y += 1;
    if (held.has('n')) y -= 1;
    controls.padX = Math.max(-1, Math.min(1, x));
    controls.padY = Math.max(-1, Math.min(1, y));
    pad.dataset.x = String(controls.padX);
    pad.dataset.y = String(controls.padY);
  };
  for (const button of pad.querySelectorAll<HTMLButtonElement>('.dir')) {
    const dir = button.dataset.dir ?? '';
    const down = (event: PointerEvent) => {
      event.preventDefault();
      event.stopPropagation();
      button.setPointerCapture(event.pointerId);
      held.add(dir);
      sync();
    };
    const up = (event: PointerEvent) => {
      held.delete(dir);
      sync();
    };
    button.addEventListener('pointerdown', down);
    button.addEventListener('pointerup', up);
    button.addEventListener('pointercancel', up);
  }
}

function bindPad(pad: HTMLElement): void {
  const point = (event: PointerEvent) => {
    if (pad.dataset.scheme === 'dpad') return;
    const rect = pad.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) < rect.width * 0.18) {
      controls.padX = 0;
      controls.padY = 0;
    } else {
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      controls.padX = ax > ay * 0.5 ? Math.sign(dx) : 0;
      controls.padY = ay > ax * 0.5 ? Math.sign(dy) : 0;
    }
    pad.dataset.x = String(controls.padX);
    pad.dataset.y = String(controls.padY);
  };
  const end = (event: PointerEvent) => {
    if (pad.hasPointerCapture(event.pointerId)) pad.releasePointerCapture(event.pointerId);
    controls.padX = 0;
    controls.padY = 0;
    pad.dataset.x = '0';
    pad.dataset.y = '0';
  };
  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    point(event);
  });
  pad.addEventListener('pointermove', (event) => {
    if (!pad.hasPointerCapture(event.pointerId)) return;
    point(event);
  });
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
}

const LOG_STICK_PX = 28;

function paintLog(host: HTMLElement, lines: string[]): void {
  const text = lines.join('\n');
  const gap = host.scrollHeight - host.scrollTop - host.clientHeight;
  const stick = host.dataset.ready !== '1' || gap <= LOG_STICK_PX;
  if (host.dataset.text !== text) {
    host.dataset.text = text;
    host.dataset.ready = '1';
    host.replaceChildren(
      ...lines.map((line) => {
        const span = document.createElement('span');
        span.className = 'log-line';
        span.textContent = line;
        return span;
      }),
    );
  }
  if (stick) host.scrollTop = host.scrollHeight;
}

function paintDps(root: HTMLElement, state: GameState): void {
  const widget = root.querySelector<HTMLElement>('#dps');
  if (!widget) return;
  const on = dpsEnabled();
  if (widget.hidden === on) {
    widget.hidden = !on;
    if (on) layoutCtl?.refresh();
  }
  if (!on) return;
  const read = readDps(state.dps, state.timeMs);
  const recent = widget.querySelector('#dps-recent');
  const fight = widget.querySelector('#dps-fight');
  if (recent) recent.textContent = read.active ? read.recent.toFixed(1) : '0';
  if (fight) fight.textContent = read.active ? `${read.total} dmg · ${Math.max(1, Math.round(read.seconds))}s` : '—';
}

function paintVitals(root: HTMLElement, state: GameState, api: GameApi): void {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return;
  const who = root.querySelector('#who');
  const place = root.querySelector('#place');
  const coin = root.querySelector('#coin');
  const hpNum = root.querySelector('#hp-num');
  const hpFill = root.querySelector<HTMLElement>('#hp-fill');
  const log = root.querySelector<HTMLElement>('#log-lines');
  const spells = [...root.querySelectorAll<HTMLButtonElement>('.spell')];
  const actions = root.querySelector<HTMLElement>('.actions');
  const petPanel = root.querySelector<HTMLElement>('#pet-panel');
  const manaLine = root.querySelector<HTMLElement>('#mana-line');
  const manaFill = root.querySelector<HTMLElement>('#mana-fill');
  const manaNum = root.querySelector('#mana-num');
  const item = root.querySelector<HTMLButtonElement>('#item');
  const targetName = root.querySelector<HTMLElement>('#target-name');
  const targetMeta = root.querySelector<HTMLElement>('#target-meta');
  const targetFill = root.querySelector<HTMLElement>('#target-fill');
  const targetNum = root.querySelector<HTMLElement>('#target-num');
  const targetBar = root.querySelector<HTMLElement>('.target-hp');
  const death = root.querySelector<HTMLElement>('#death');
  if (!who || !place || !coin || !hpNum || !hpFill || !log || spells.length < LOADOUT_CAP || !actions || !item || !targetName || !targetMeta || !targetFill || !targetNum || !death) return;

  const className = api.content.classes[state.classId]?.name ?? 'Warrior';
  const heroName = player.name?.trim() || className;
  who.textContent = `${heroName} · Lv ${state.level} ${className}`;
  who.setAttribute('title', who.textContent);
  const bookBtn = root.querySelector('#book');
  if (bookBtn instanceof HTMLButtonElement) setButtonLabel(bookBtn, api.content.classes[state.classId]?.resource === 'mana' ? 'Spells' : 'Abilities');
  place.textContent = placeName(api.map, player.x, player.y);
  const hour = worldHour(state);
  const phase = dayPhase(hour);
  const clock = root.querySelector('#world-clock');
  const clockPhase = root.querySelector('#clock-phase');
  const clockHour = root.querySelector('#clock-hour');
  const clockIcon = root.querySelector('#clock-icon');
  if (clockPhase) clockPhase.textContent = phaseLabel(phase);
  if (clockHour) clockHour.textContent = formatClock(hour);
  if (clockIcon) clockIcon.setAttribute('data-phase', phase);
  if (clock) clock.setAttribute('aria-label', `${phaseLabel(phase)} ${formatClock(hour)}`);
  coin.textContent = formatCoin(state.copper, api.content.economy);
  hpNum.textContent = `HP ${Math.max(0, player.hp)}/${player.maxHp}`;
  hpFill.style.width = `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100))}%`;
  if (manaLine && manaFill && manaNum) {
    const resource = api.content.classes[state.classId]?.resource ?? 'none';
    const showMana = state.maxMana > 0;
    const showFocus = !showMana && state.focusMax > 0;
    manaLine.hidden = !(showMana || showFocus);
    manaLine.dataset.resource = showMana ? 'mana' : resource;
    if (showMana) {
      manaFill.style.width = `${Math.max(0, Math.min(100, (state.mana / state.maxMana) * 100))}%`;
      manaNum.textContent = `MP ${Math.max(0, state.mana)}/${state.maxMana}`;
    } else if (showFocus) {
      manaFill.style.width = `${Math.max(0, Math.min(100, (state.focus / state.focusMax) * 100))}%`;
      const label = resource === 'rage' ? 'RG' : 'GL';
      manaNum.textContent = `${label} ${Math.max(0, state.focus)}/${state.focusMax}`;
    }
  }
  const progress = xpProgress(api.content, state.level, state.xp);
  const xpText = progress.capped ? `Lv ${state.level} · max` : `Lv ${state.level} · ${Math.floor(progress.ratio * 100)}%`;
  const buffs = root.querySelector<HTMLElement>('#buffs');
  if (buffs) {
    if (state.sneakMs > 0) {
      const secs = Math.max(1, Math.ceil(state.sneakMs / 1000));
      const stamp = `sneak:${secs}`;
      buffs.hidden = false;
      if (buffs.dataset.stamp !== stamp) {
        buffs.dataset.stamp = stamp;
        buffs.innerHTML = `<span class="buff sneak-buff" title="Sneak">${iconHtml('sneak')}<em>${secs}s</em></span>`;
      }
    } else {
      buffs.hidden = true;
      delete buffs.dataset.stamp;
    }
  }
  root.querySelectorAll<HTMLElement>('.xp-readout').forEach((node) => {
    node.textContent = xpText;
  });
  const mini = root.querySelector<HTMLCanvasElement>('#minimap');
  if (mini) paintMinimap(mini, state, api.map);
  root.querySelectorAll<HTMLElement>('.xp-fill').forEach((node) => {
    node.style.width = `${Math.round(progress.ratio * 100)}%`;
  });
  paintLog(log, state.log);

  paintAttack(root, state, api);
  const selected = Number(root.dataset.selected ?? '0');
  spells.forEach((button) => paintSpell(button, state.loadout[Number(button.dataset.spell)], state, api, selected));
  const wet = isSwimming(api.map, state.actors.find((actor) => actor.id === state.playerId)?.x ?? 0, state.actors.find((actor) => actor.id === state.playerId)?.y ?? 0);
  root.querySelectorAll<HTMLButtonElement>('.sit-btn').forEach((button) => {
    button.setAttribute('aria-pressed', state.sitting ? 'true' : 'false');
    button.setAttribute('aria-label', wet ? "Can't sit in the water" : state.sitting ? 'Stand up' : 'Sit and rest');
    button.classList.toggle('is-wet', wet);
    const label = button.querySelector('.sit-label');
    if (label instanceof HTMLElement) rememberLabel(label, state.sitting ? 'UP' : 'SIT');
  });
  actions.dataset.spells = '5';
  paintPet(root, state, api, petPanel);

  const food = firstConsumable(state, api.content);
  if (!food) {
    setButtonLabel(item, 'No food');
    item.disabled = true;
  } else {
    const stack = state.bags[food.bag]?.slots[food.slot];
    item.disabled = !stack;
    setButtonLabel(item, stack ? `${api.content.items[stack.itemId].name} ×${stack.qty}` : 'No food');
  }

  const target = state.actors.find((actor) => actor.id === state.targetId && actor.alive);
  const targetBox = root.querySelector<HTMLElement>('#target-box');
  if (targetBox && targetBox.hidden === Boolean(target)) {
    targetBox.hidden = !target;
    if (target) layoutCtl?.refresh();
  }
  if (!target) {
    targetName.textContent = 'No target';
    targetName.style.color = '#cbbba8';
    targetMeta.textContent = '';
    targetFill.style.width = '0%';
    targetNum.textContent = '—';
    targetBar?.setAttribute('aria-label', 'Target health');
  } else if (target.kind === 'player') {
    const pct = Math.round(Math.max(0, Math.min(100, (target.hp / Math.max(1, target.maxHp)) * 100)));
    targetName.textContent = target.name;
    targetName.style.color = '#f0c56a';
    targetMeta.textContent = `You · Lv ${state.level} ${className}`;
    targetMeta.style.color = '#cbbba8';
    targetFill.style.width = `${pct}%`;
    targetNum.textContent = `${pct}%`;
    targetBar?.setAttribute('aria-label', `Your health ${pct} percent`);
  } else if (target.kind === 'mob') {
    const color = conColor(state.level, target.level);
    const pct = Math.round(Math.max(0, Math.min(100, (target.hp / Math.max(1, target.maxHp)) * 100)));
    const hex = conHex(color);
    const passive = (api.content.mobs[target.defId]?.aggroRange ?? 1) === 0;
    targetName.textContent = target.name;
    targetName.style.color = passive ? '#8fd18f' : hex;
    targetMeta.textContent = `Lv ${target.level} · ${conLabel(color)} · ${passive ? 'passive' : 'hostile'}`;
    targetMeta.style.color = passive ? '#8fd18f' : hex;
    targetFill.style.width = `${pct}%`;
    targetNum.textContent = `${pct}%`;
    targetBar?.setAttribute('aria-label', `Target health ${pct} percent`);
  } else {
    const npc = api.content.npcs[target.defId];
    targetName.textContent = npc?.name ?? target.name;
    targetName.style.color = '#f3eee4';
    targetMeta.textContent = npc?.title ?? '';
    targetMeta.style.color = '#cbbba8';
    targetFill.style.width = '0%';
    targetNum.textContent = '—';
    targetBar?.setAttribute('aria-label', 'Target health');
  }

  death.hidden = !state.dead;
}

let petShown: boolean | null = null;

function paintPet(root: HTMLElement, state: GameState, api: GameApi, panel: HTMLElement | null): void {
  if (!panel) return;
  const petClass = state.classId === 'warden' || state.classId === 'magician' || state.classId === 'enchanter';
  panel.hidden = !petClass;
  if (petShown !== petClass) {
    petShown = petClass;
    layoutCtl?.refresh();
  }
  if (!petClass) return;
  const pet = state.actors.find((actor) => actor.pet);
  const fallback = state.classId === 'magician' ? 'ember_wisp' : 'warden_wolf';
  const def = pet ? api.content.mobs[pet.defId] : api.content.mobs[fallback];
  const name = root.querySelector('#pet-name');
  const level = root.querySelector('#pet-level');
  const fill = root.querySelector<HTMLElement>('#pet-fill');
  const num = root.querySelector('#pet-num');
  if (name) name.textContent = pet?.name ?? def?.name ?? 'Wolf';
  if (level) level.textContent = state.petAway ? 'Away' : pet && !pet.alive ? 'Down' : pet ? `Lv ${pet.level}` : '';
  const maxHp = Math.max(1, pet?.maxHp ?? 1);
  const hp = !pet || state.petAway ? 0 : Math.max(0, pet.hp);
  const ratio = !pet || state.petAway ? 0 : Math.max(0, Math.min(1, hp / maxHp));
  if (fill) fill.style.width = `${ratio * 100}%`;
  if (num) num.textContent = state.petAway ? '—' : `${Math.round(hp)}/${pet?.maxHp ?? maxHp}`;
  const bar = panel.querySelector<HTMLElement>('.pet-hp');
  if (bar) {
    bar.setAttribute('aria-label', state.petAway || !pet ? 'Pet health' : `Pet health ${Math.round(hp)} of ${pet.maxHp}`);
  }
  const taunt = Boolean((pet && api.content.mobs[pet.defId]?.petTaunt) || def?.petTaunt);
  panel.querySelectorAll<HTMLButtonElement>('[data-pet]').forEach((button) => {
    if (button.dataset.pet === 'taunt' || button.dataset.petRole === 'taunt') button.hidden = !taunt;
    if (button.dataset.petRole === 'recall') {
      button.dataset.pet = state.petAway ? 'call' : 'dismiss';
      setButtonLabel(button, state.petAway ? 'Call' : 'Dismiss');
    }
    button.disabled = state.petAway && button.dataset.petRole !== 'recall';
    const stance = button.dataset.pet;
    const attacking = state.petOrder === 'attack';
    const pressed =
      !state.petAway &&
      (stance === 'attack'
        ? attacking
        : (stance === 'follow' || stance === 'guard' || stance === 'sit' || stance === 'hold') && state.petStance === stance && !attacking);
    button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
  });
}

function conHex(color: string): string {
  switch (color) {
    case 'gray':
      return '#9aa3ad';
    case 'green':
      return '#6dba74';
    case 'lightblue':
      return '#7ec8e3';
    case 'blue':
      return '#6ea0e0';
    case 'yellow':
      return '#e6c15a';
    case 'red':
      return '#e15d4c';
    default:
      return '#f4f0e6';
  }
}

function countQty(state: GameState): number {
  let total = 0;
  for (const bag of state.bags) {
    if (!bag) continue;
    for (const slot of bag.slots) if (slot) total += slot.qty;
  }
  return total;
}

function panelSignature(state: GameState): string {
  const bag = state.bags
    .map((held, index) => (held ? `${index}:${held.itemId}:${held.slots.map((slot) => (slot ? `${slot.itemId}:${slot.qty}` : '.')).join('/')}` : `${index}:.`))
    .join(',');
  const worn = EQUIP_SLOTS.map((slot) => state.equipment[slot] ?? '').join(',');
  const quest = Object.entries(state.quests)
    .map(([id, progress]) => `${id}:${progress.stage}:${progress.progress}`)
    .join(',');
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const spot = state.ui.panel === 'maps' && player ? `${state.zoneId}:${Math.floor(player.x / 16)}:${Math.floor(player.y / 16)}:${(state.visited ?? []).join(',')}:${mapsSessionStamp()}` : '';
  const gm = state.gm;
  const gmKey = gm ? `${gm.on ? 1 : 0}:${gm.invulnerable ? 1 : 0}:${gm.speed}:${gm.noclip ? 1 : 0}:${gm.reveal ? 1 : 0}:${gm.overlay ? 1 : 0}` : '';
  const bug = bugStatus();
  const phone = state.phone ? `${state.phone.day}|${state.phone.bounties.map((row) => `${row.id}:${row.progress}:${row.claimed ? 1 : 0}`).join(',')}|${state.phone.lots.map((row) => `${row.id}:${row.sold ? 1 : 0}`).join(',')}|${state.phone.job?.kind ?? ''}|${state.phone.run?.killed ?? ''}` : '';
  return `${player?.name ?? ''}|${state.ui.panel}|${state.ui.nodeId}|${state.ui.npcId}|${state.ui.title}|${state.level}|${state.copper}|${worn}|${bag}|${quest}|${state.loadout.join(',')}|${state.learned.join(',')}|${state.charts.join(',')}|${state.petOrder}|${state.petStance}|${state.dead ? 1 : 0}|${state.autoAttackOffOnKill ? 1 : 0}|${state.tapToMove ? 1 : 0}|${state.autoMoveTarget ? 1 : 0}|${spot}|${gmKey}|${barterStamp()}|${state.cameraZoom ?? ''}|${bug.status}|${bug.note}|${phone}`;
}

let fpsFrames = 0;
let fpsWindow = 0;
let fpsValue = 0;

function fpsRead(): number {
  const now = performance.now();
  fpsFrames += 1;
  if (fpsWindow === 0) fpsWindow = now;
  if (now - fpsWindow >= 500) {
    fpsValue = Math.round((fpsFrames * 1000) / (now - fpsWindow));
    fpsFrames = 0;
    fpsWindow = now;
  }
  return fpsValue;
}

function paintGmChrome(root: HTMLElement, state: GameState, api: GameApi, fps: number): void {
  const badge = root.querySelector<HTMLElement>('#gm-badge');
  if (badge) badge.hidden = !state.gm?.on;
  const debug = root.querySelector<HTMLElement>('#gm-debug');
  if (!debug) return;
  const show = state.gm?.on === true && state.gm.overlay;
  debug.hidden = !show;
  if (!show) return;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const here = tileUnder(api.map, player?.x ?? 0, player?.y ?? 0);
  debug.textContent = `${fps} fps · ${state.zoneId} · ${here.tx},${here.ty} · tile ${here.id} · ${placeName(api.map, player?.x ?? 0, player?.y ?? 0)}`;
}

function windowHost(panel: HTMLElement): HTMLElement {
  return panel.querySelector<HTMLElement>('#window-host') ?? panel;
}

function openSheetIds(state: GameState, showDetail: boolean): SheetId[] {
  if (document.getElementById('gate')?.hidden !== true) return [];
  const ids: SheetId[] = [];
  for (const id of layoutCtl?.gearWindows() ?? []) ids.push(id);
  if (state.ui.panel !== 'none' && state.ui.panel !== 'pack') ids.push(state.ui.panel);
  if (showDetail) ids.push('gear');
  return ids;
}

let mapsWasOpen = false;

function closeMapsSession(): void {
  if (!mapsWasOpen) return;
  mapsWasOpen = false;
  noteMapsClosed();
}

function paintPanel(
  panel: HTMLElement,
  state: GameState,
  api: GameApi,
  focus: PanelFocus,
  abandonId: string,
  journalFolds: JournalFolds,
  bookPick: string,
  showDetail: boolean,
): number {
  const host = windowHost(panel);
  const ids = openSheetIds(state, showDetail && Boolean(focus && 'itemId' in focus));
  const backdrop = panel.querySelector<HTMLElement>('#sheet-backdrop');
  if (!ids.length) {
    panel.hidden = true;
    if (backdrop) backdrop.hidden = true;
    host.innerHTML = '';
    delete panel.dataset.kind;
    closeMapsSession();
    return 0;
  }
  const kept = new Map<string, number>();
  host.querySelectorAll<HTMLElement>('.sheet').forEach((sheet) => {
    const kind = sheet.dataset.sheet ?? '';
    if (kind === 'character' || kind === 'bags' || kind === 'merchant' || kind === 'gear') return;
    const body = sheet.querySelector<HTMLElement>('.sheet-body');
    if (body) kept.set(kind, body.scrollTop);
  });
  const layout = placedGearLayout(window.innerWidth, window.innerHeight, liveInset());
  let shopPage = 0;
  const parts: string[] = [];
  for (const id of ids) {
    if (id === 'character') parts.push(characterHtml(state, api, layout));
    else if (id === 'bags') {
      const bags = bagsHtml(state, api, layout, layoutCtl?.bagPage() ?? 0);
      if (bags.page !== (layoutCtl?.bagPage() ?? 0)) layoutCtl?.setBagPage(bags.page);
      parts.push(bags.html);
    } else if (id === 'merchant') {
      const merchantBox = layoutCtl?.sheetBox('merchant') ?? { w: window.innerWidth, h: window.innerHeight, x: 0, y: 0 };
  parts.push(barterHtml(state, api, merchantBox));
    } else if (id === 'gear' && focus && 'itemId' in focus) {
      parts.push(detailHtml(state, api, focus, window.innerHeight < 520));
    } else if (id === 'dialogue') parts.push(dialogueHtml(state, api));
    else if (id === 'voyage') parts.push(voyageHtml(state, api));
    else if (id === 'maps') {
      if (!mapsWasOpen) resetMapsSession(state, api);
      mapsWasOpen = true;
      parts.push(mapsHtml(state, api));
    }
    else if (id === 'journal') parts.push(journalHtml(state, api, abandonId, journalFolds));
    else if (id === 'book') parts.push(bookHtml(state, api, bookPick));
    else if (id === 'inspect') parts.push(inspectHtml(state));
    else if (id === 'settings') parts.push(settingsHtml(state, api));
    else if (id === 'gm') parts.push(gmHtml(state, api));
    else if (id === 'help') parts.push(helpHtml(state, api));
    else if (id === 'controls') parts.push(controlsHtml());
    else if (id === 'camp') parts.push(campHtml(state, api));
    else if (id === 'welcome') parts.push(welcomeHtml(state));
    else if (id === 'runend') parts.push(runEndHtml(state));
  }
  panel.hidden = false;
  if (backdrop) backdrop.hidden = false;
  panel.dataset.panel = ids.join(',');
  delete panel.dataset.kind;
  host.innerHTML = parts.join('');
  if (ids.includes('maps')) paintMaps(host, state, api);
  else closeMapsSession();
  for (const sheet of host.querySelectorAll<HTMLElement>('.sheet')) {
    const kind = sheet.dataset.sheet;
    if (!kind) continue;
    layoutCtl?.mountSheet(sheet, kind as SheetId);
    const body = sheet.querySelector<HTMLElement>('.sheet-body');
    const top = kept.get(kind);
    if (body && top) body.scrollTop = top;
  }
  return shopPage;
}

let merchantPageLive = 0;

function paintReward(state: GameState, api: GameApi): void {
  let offer = document.getElementById('reward-offer');
  if (!offer) {
    offer = document.createElement('div');
    offer.id = 'reward-offer';
    offer.className = 'reward-offer';
    offer.hidden = true;
    document.getElementById('app')?.appendChild(offer);
  }
  const prompt = state.rewardPrompt;
  if (!prompt) {
    offer.hidden = true;
    delete offer.dataset.stamp;
    return;
  }
  const item = api.content.items[prompt.itemId];
  const stamp = `${prompt.itemId}:${prompt.bag}:${prompt.slot}`;
  if (offer.dataset.stamp !== stamp) {
    offer.dataset.stamp = stamp;
    const name = item?.name ?? 'weapon';
    offer.innerHTML = `<p class="reward-kicker">The guard hands you</p><div class="reward-item rarity-green">${iconHtml(prompt.itemId, 'icon')}<strong class="rarity-green">${escapeHtml(name)}</strong><small>Green</small></div><div class="reward-actions"><button type="button" id="reward-equip">Equip</button><button type="button" id="reward-later">Later</button></div>`;
    offer.querySelector('#reward-equip')?.addEventListener('click', () => {
      pushIntent({ type: 'equip', bag: prompt.bag, slot: prompt.slot });
      state.rewardPrompt = null;
    });
    offer.querySelector('#reward-later')?.addEventListener('click', () => {
      state.rewardPrompt = null;
    });
  }
  offer.hidden = false;
}

function paintPopover(panel: HTMLElement, state: GameState, api: GameApi, focus: PanelFocus): void {
  const tip = panel.querySelector<HTMLElement>('#item-popover');
  if (!tip) return;
  panel.querySelectorAll<HTMLElement>('.is-focus').forEach((node) => node.classList.remove('is-focus'));
  const anchor = focusAnchor(panel, focus);
  if (!focus || !anchor) {
    tip.hidden = true;
    delete tip.dataset.stamp;
    return;
  }
  anchor.classList.add('is-focus');
  const qty = 'itemId' in focus && focus.bag !== undefined && focus.slot !== undefined ? chosenSellQty(focus.bag, focus.slot, stackQty(state, focus.bag, focus.slot)) : 1;
  const stamp = `${focusKeyOf(focus)}|${qty}|${state.ui.panel}|${state.copper}`;
  if (tip.dataset.stamp !== stamp) {
    tip.dataset.stamp = stamp;
    tip.innerHTML = popoverHtml(state, api, focus, qty);
  }
  tip.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const bagsRect = anchor.closest<HTMLElement>('[data-sheet="bags"]')?.getBoundingClientRect();
  const screen = { left: 8, top: 8, right: window.innerWidth - 8, bottom: window.innerHeight - 8 };
  const frame = bagsRect
    ? {
        left: Math.max(screen.left, bagsRect.left + 4),
        top: Math.max(screen.top, bagsRect.top + 4),
        right: Math.min(screen.right, bagsRect.right - 4),
        bottom: Math.min(screen.bottom, bagsRect.bottom - 4),
      }
    : screen;
  const width = Math.max(1, Math.min(248, Math.floor(frame.right - frame.left)));
  tip.style.width = `${width}px`;
  tip.style.maxWidth = `${width}px`;
  const usedW = tip.offsetWidth || width;
  const usedH = tip.offsetHeight;
  let left = rect.left + rect.width / 2 - usedW / 2;
  let top = rect.bottom + 8;
  left = Math.min(Math.max(frame.left, left), frame.right - usedW);
  const vertical = usedH <= frame.bottom - frame.top ? frame : screen;
  if (top + usedH > vertical.bottom) top = rect.top - usedH - 8;
  top = Math.min(Math.max(vertical.top, top), Math.max(vertical.top, vertical.bottom - usedH));
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  const placed = tip.getBoundingClientRect();
  if (placed.right > frame.right + 0.5) tip.style.left = `${Math.round(frame.right - placed.width)}px`;
  if (tip.getBoundingClientRect().left < frame.left - 0.5) tip.style.left = `${Math.round(frame.left)}px`;
  const parked = tip.getBoundingClientRect();
  if (parked.bottom > screen.bottom + 0.5) tip.style.top = `${Math.round(screen.bottom - parked.height)}px`;
  if (tip.getBoundingClientRect().top < screen.top) tip.style.top = `${Math.round(screen.top)}px`;
  const box = tip.getBoundingClientRect();
  const clear = clearBoxOfExclusion(
    { x: box.left, y: box.top, w: box.width, h: box.height },
    window.innerWidth,
    window.innerHeight,
    liveInset(),
  );
  tip.style.left = `${Math.round(clear.x)}px`;
  tip.style.top = `${Math.round(clear.y)}px`;
}

function stackQty(state: GameState, bag: number, slot: number): number {
  return state.bags[bag]?.slots[slot]?.qty ?? 1;
}

function focusAnchor(panel: HTMLElement, focus: PanelFocus): HTMLElement | null {
  if (!focus) return null;
  if ('emptySlot' in focus) return panel.querySelector(`[data-equip-slot="${focus.emptySlot}"]`);
  if (focus.holder !== undefined && focus.slot === undefined) return panel.querySelector(`[data-holder="${focus.holder}"]`);
  if (focus.source === 'shop') return panel.querySelector(`.shop-row [data-item="${cssEscape(focus.itemId)}"]`);
  if (focus.source === 'worn' && focus.equipSlot) return panel.querySelector(`[data-equip-slot="${focus.equipSlot}"]`);
  if (focus.bag !== undefined && focus.slot !== undefined) return panel.querySelector(`[data-bag="${focus.bag}"][data-slot="${focus.slot}"]`);
  return panel.querySelector(`[data-item="${cssEscape(focus.itemId)}"]`);
}

function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replaceAll('"', '');
}

function windowHtml(sheet: SheetId, title: string, sub: string, body: string, kind = '', pin = '', foot = ''): string {
  const classes = ['sheet', kind, pin ? 'has-pin' : ''].filter(Boolean).join(' ');
  const pinned = pin ? `<div class="sheet-pin">${pin}</div>` : '';
  const footer = foot ? `<footer class="sheet-foot">${foot}</footer>` : '';
  return `<div class="${classes}" data-sheet="${sheet}">
    <header class="sheet-bar">
      <div class="sheet-titles"><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>
      <button type="button" class="sheet-x" data-action="close" aria-label="Close"><span aria-hidden="true">×</span></button>
    </header>
    ${pinned}
    <div class="sheet-body">${body}</div>
    ${footer}
  </div>`;
}

function bookHtml(state: GameState, api: GameApi, picked: string): string {
  const known = knownAbilities(state, api.content);
  const caster = api.content.classes[state.classId]?.resource === 'mana';
  const resource = api.content.classes[state.classId]?.resource === 'rage' ? 'rage' : api.content.classes[state.classId]?.resource === 'guile' ? 'guile' : 'mana';
  const pickedName = picked ? api.content.abilities[picked]?.name : '';
  const slots = Array.from({ length: LOADOUT_CAP }, (_, index) => {
    const id = state.loadout[index] ?? '';
    const ability = id ? api.content.abilities[id] : undefined;
    const on = picked && picked === id ? ' is-on' : '';
    return `<div class="book-slot">
      <button type="button" class="slot-frame${on}" data-action="book-slot" data-slot="${index}" data-ability="${escapeHtml(id)}" data-drag="loadout" data-drop="slot" aria-label="Slot ${index + 1}, ${escapeHtml(ability?.name ?? 'empty')}">
        <span class="slot-art">${ability ? iconHtml(ability.id) : ''}</span>
        <small>${escapeHtml(ability?.short ?? ability?.name ?? 'Empty')}</small>
      </button>
      <button type="button" class="slot-clear" data-action="book-clear" data-slot="${index}">Clear</button>
    </div>`;
  }).join('');
  const rows = known
    .map((id) => {
      const ability = api.content.abilities[id];
      if (!ability) return '';
      const cost = ability.mana ? `${ability.mana} ${resource}` : 'no cost';
      const who = classListLabel(api.content, ability.id);
      const on = picked === id ? ' is-on' : '';
      return `<li class="${on.trim()}" data-drag="ability" data-ability="${ability.id}"><button type="button" class="book-row" data-action="book-pick" data-ability="${ability.id}">${iconHtml(ability.id)}<span><strong>${escapeHtml(ability.name)}</strong><small>${escapeHtml(cost)} · ${(ability.cooldownMs / 1000).toFixed(0)}s</small>${who ? `<small class="class-line">${escapeHtml(who)}</small>` : ''}<small>${escapeHtml(ability.blurb ?? '')}</small></span></button></li>`;
    })
    .join('');
  const hint = pickedName
    ? `${pickedName} is selected. Tap a slot to place it.`
    : 'Tap a spell, then a slot. Drag on a larger screen. Clear empties a slot.';
  return windowHtml(
    'book',
    caster ? 'Spell Book' : 'Abilities',
    hint,
    rows ? `<ul class="trade">${rows}</ul>` : '<p class="empty">Nothing learned yet. Your guild trainer sells the first drills.</p>',
    '',
    `<div class="book-slots">${slots}</div>`,
  );
}

function voyageHtml(state: GameState, api: GameApi): string {
  const port = portById(state.ui.nodeId);
  if (!port) return windowHtml('voyage', 'Harbor', '', '<p class="empty">No boats are tied.</p>');
  const rows = routesForBoard(port.id, state.ui.npcId)
    .map((route) => {
      const dest = portById(route.toPort);
      const fromDock = dockById(port, route.fromDock)?.name ?? route.fromDock;
      const toDock = dest ? dockById(dest, route.toDock)?.name ?? route.toDock : route.toDock;
      const fare = fareOf(route);
      const warn = dest ? levelWarning(state.level, dest.caution) : null;
      const afford = state.copper >= fare;
      const price = fare === 0 ? 'Free' : formatCoin(fare, api.content.economy);
      const kind = route.kind === 'ferry' ? 'Ferry' : 'Charter';
      const label = !afford ? `Need ${price}` : warn ? `Sail anyway · ${price}` : fare === 0 ? 'Take the ferry' : `Charter · ${price}`;
      return `<li class="${warn ? 'voyage-warn' : ''}">
        <span>
          <strong>${escapeHtml(dest?.name ?? route.toPort)}</strong>
          <small>${kind} · ${escapeHtml(fromDock)} to ${escapeHtml(toDock)} · ${route.leagues} leagues</small>
          <small>${escapeHtml(price)} · ${escapeHtml(route.note)}</small>
          ${warn ? `<small class="warn">${escapeHtml(warn)}</small>` : ''}
        </span>
        <button type="button" data-action="sail" data-route="${escapeHtml(route.id)}" ${afford ? '' : 'disabled'}>${escapeHtml(label)}</button>
      </li>`;
    })
    .join('');
  const coin = formatCoin(state.copper, api.content.economy);
  return windowHtml('voyage', port.name, `Your coin: ${coin}`, `<p class="speech">${escapeHtml(port.blurb)}</p><ul class="trade voyage-list">${rows}</ul>`);
}

function paintTracker(root: HTMLElement, state: GameState, api: GameApi): void {
  const host = root.querySelector<HTMLElement>('#quest-tracker .tracker-body');
  const widget = root.querySelector<HTMLElement>('#quest-tracker');
  if (!host || !widget) return;
  document.documentElement.dataset.reduceMotion = reduceMotion() ? '1' : '0';
  const goals = trackerGoals(state, api.content);
  const easy = readPlayToggle(EASY_MODE_KEY);
  const goal = easy ? goalPoint(state, api.map) : null;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const angle = goal && player ? compassDegrees(player.x, player.y, goal.x, goal.y) : 0;
  const arrow = easy && goal ? `<span class="quest-compass" style="display:inline-block;transform:rotate(${Math.round(angle)}deg)"><i class="quest-arrow" aria-hidden="true"></i></span>` : '';
  const oneLine = widget.clientHeight > 0 && widget.clientHeight <= 56;
  widget.classList.toggle('is-one', oneLine);
  if (oneLine) {
    const moving = state.input.x !== 0 || state.input.y !== 0 || state.input.dest !== null;
    trackerDrop = stepTrackerDrop(trackerDrop, {
      now: performance.now(),
      goalKey: `${goals.main}|${goals.sides.join('|')}`,
      tap: trackerTap,
      moving,
      x: player?.x ?? 0,
      y: player?.y ?? 0,
    });
    trackerTap = false;
    const extra = goals.sides.filter(Boolean);
    const showDrop = trackerDrop.open && extra.length > 0;
    widget.classList.toggle('is-open', showDrop);
    widget.classList.remove('is-collapsed');
    const badge = extra.length ? `<span class="tracker-more">+${extra.length}</span>` : '';
    const label = goals.main || 'No task yet';
    const rows = extra.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
    const html = `<button type="button" class="tracker-toggle" data-action="tracker-toggle" aria-expanded="false"><span class="tracker-main">${arrow}${escapeHtml(label)}</span>${badge}</button><div class="tracker-drop" hidden>${rows}</div>`;
    if (host.dataset.key !== `${label}|${extra.join('|')}|${easy ? 1 : 0}`) {
      host.dataset.key = `${label}|${extra.join('|')}|${easy ? 1 : 0}`;
      host.innerHTML = html;
    }
    const toggle = host.querySelector<HTMLButtonElement>('.tracker-toggle');
    if (toggle) toggle.setAttribute('aria-expanded', showDrop ? 'true' : 'false');
    const drop = host.querySelector<HTMLElement>('.tracker-drop');
    if (drop) drop.hidden = !showDrop;
    const compass = host.querySelector<HTMLElement>('.quest-compass');
    if (compass) compass.style.transform = `rotate(${angle}deg)`;
    return;
  }
  const open = readSetting('aldmoor-tracker', '1') !== '0';
  widget.classList.toggle('is-collapsed', !open);
  widget.classList.remove('is-open');
  const mainText = goals.main || 'No task yet';
  const sides = goals.sides.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  const html = `<button type="button" class="tracker-toggle" data-action="tracker-toggle" aria-expanded="${open ? 'true' : 'false'}"><span class="tracker-main">${arrow}${escapeHtml(mainText)}</span></button><div class="tracker-goals">${sides}</div>`;
  if (host.dataset.key !== `wide|${open ? 1 : 0}|${goals.main}|${goals.sides.join('|')}|${easy ? 1 : 0}|${goal ? 1 : 0}`) {
    host.dataset.key = `wide|${open ? 1 : 0}|${goals.main}|${goals.sides.join('|')}|${easy ? 1 : 0}|${goal ? 1 : 0}`;
    host.innerHTML = html;
  }
  const compass = host.querySelector<HTMLElement>('.quest-compass');
  if (compass) compass.style.transform = `rotate(${angle}deg)`;
}

function dialogueHtml(state: GameState, api: GameApi): string {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const def = npc ? api.content.npcs[npc.defId] : undefined;
  const node = def && state.ui.nodeId ? api.content.dialogue[def.dialogue]?.[state.ui.nodeId] : undefined;
  if (state.ui.nodeId === 'gate-guard') {
    const body = gateGuardSpeech(state, api.content);
    const pass = gatesClosedAt(worldHour(state))
      ? `<button type="button" data-action="gate-pass">Let me through</button>`
      : '';
    return windowHtml('dialogue', 'Gate guard', 'At the gate', `<p class="speech">${escapeHtml(body)}</p><div class="choice-list">${pass}<button type="button" data-action="close">I'll help</button></div>`);
  }
  if (state.ui.nodeId === 'city-gate') {
    return windowHtml('dialogue', 'Night gate', 'Barred', `<p class="speech">${escapeHtml(state.ui.body ?? 'The gates are barred.')}</p><div class="choice-list"><button type="button" data-action="gate-pass">Hail the keeper</button><button type="button" data-action="close">Stay</button></div>`);
  }
  if (state.ui.nodeId === 'city-postern') {
    return windowHtml('dialogue', 'Postern door', 'Side wall', `<p class="speech">${escapeHtml(state.ui.body ?? 'A narrow postern.')}</p><div class="choice-list"><button type="button" data-action="postern-pass">Slip through</button><button type="button" data-action="close">Stay</button></div>`);
  }
  if (def && state.ui.nodeId === 'aldmoor-directions') {
    return windowHtml('dialogue', def.name, def.title, `<p class="speech">${escapeHtml(state.ui.body ?? directionLine(state))}</p><div class="choice-list"><button type="button" data-action="close">Thanks</button></div>`);
  }
  if (!def || !node) return windowHtml('dialogue', 'Conversation', '', '<p class="empty">They have nothing to say.</p>');
  const choices = node.choices
    .map((choice, index) => `<button type="button" data-action="choice" data-index="${index}">${escapeHtml(choice.label)}</button>`)
    .join('');
  const ask = isGuide(def.title, npc?.defId ?? '') ? `<button type="button" data-action="ask-directions">Ask for directions</button>` : '';
  return windowHtml('dialogue', def.name, def.title, `<p class="speech">${escapeHtml(node.text)}</p><div class="choice-list">${choices}${ask}</div>`);
}


function iconStyle(id: string): string | null {
  const key = itemIconKey(id, iconMeta.frames);
  const frame = key ? iconMeta.frames[key as keyof typeof iconMeta.frames] : undefined;
  if (!frame) return null;
  const scale = 2;
  return `background-image:url(${iconsUrl});background-position:-${frame.x * scale}px -${frame.y * scale}px;background-size:${iconMeta.sheetW * scale}px ${iconMeta.sheetH * scale}px;`;
}

function iconHtml(itemId: string, className = 'icon'): string {
  const style = iconStyle(itemId);
  if (!style) return `<span class="${className} icon-missing"></span>`;
  return `<span class="${className}" style="${style}"></span>`;
}


function journalCard(state: GameState, quest: QuestDef, abandonId: string): string {
  const progress = state.quests[quest.id];
  if (!progress || progress.stage === 'none') return '';
  const shown = quest.killId || !quest.itemId
    ? Math.min(quest.need, progress.progress)
    : progress.stage === 'done'
      ? quest.need
      : Math.min(quest.need, countItem(state, quest.itemId));
  const abandon = progress.stage === 'active'
    ? abandonId === quest.id
      ? `<p>Abandon this quest? Progress is cleared, and anything it gave you is taken back.</p>
         <div class="row-actions">
           <button type="button" data-action="abandon-yes" data-quest="${escapeHtml(quest.id)}">Abandon</button>
           <button type="button" data-action="abandon-no">Keep it</button>
         </div>`
      : `<div class="row-actions"><button type="button" data-action="abandon-ask" data-quest="${escapeHtml(quest.id)}">Abandon</button></div>`
    : '';
  const local = quest.id === 'whitepine_den' ? prologueQuestCopy(state) : null;
  return `<article class="quest-card${progress.stage === 'done' ? ' is-done' : ' is-active'}" data-quest="${escapeHtml(quest.id)}">
    <header><h3>${escapeHtml(local?.name ?? quest.name)}</h3><p>${progress.stage === 'done' ? 'Completed' : 'Active'}</p></header>
    <p><strong>Giver.</strong> ${escapeHtml(local?.giver ?? quest.giver)}</p>
    <p>${escapeHtml(local?.description ?? quest.description)}</p>
    <p><strong>Objective.</strong> ${escapeHtml(local?.objective ?? quest.objective)} — ${shown}/${quest.need}</p>
    <p><strong>Reward.</strong> ${escapeHtml(quest.reward)}</p>
    ${abandon}
  </article>`;
}

function journalFold(id: 'active' | 'done', title: string, open: boolean, count: number, body: string): string {
  return `<section class="quest-fold${open ? '' : ' is-shut'}" data-fold="${id}">
    <button type="button" class="quest-fold-toggle" data-action="journal-fold" data-fold="${id}" aria-expanded="${open ? 'true' : 'false'}">
      <span>${title}</span>
      <span class="quest-fold-meta"><span class="quest-count">${count}</span><span class="chev" aria-hidden="true"></span></span>
    </button>
    <div class="quest-fold-body">${body}</div>
  </section>`;
}

function journalHtml(state: GameState, api: GameApi, abandonId: string, folds: JournalFolds): string {
  const active: string[] = [];
  const done: string[] = [];
  for (const quest of api.content.quests) {
    const progress = state.quests[quest.id];
    if (!progress || progress.stage === 'none') continue;
    const card = journalCard(state, quest, abandonId);
    if (progress.stage === 'done') done.push(card);
    else active.push(card);
  }
  const activeBody = active.join('') || (done.length
    ? '<p class="empty">Nothing in progress.</p>'
    : '<p class="empty">No quests yet. Eirik at the warrior guild is looking for pelts.</p>');
  const doneBody = done.join('') || '<p class="empty">No completed quests.</p>';
  const body = [
    journalFold('active', 'Active Quests', folds.active, active.length, activeBody),
    journalFold('done', 'Completed Quests', folds.done, done.length, doneBody),
  ].join('');
  return windowHtml('journal', 'Quest Journal', 'What you have sworn to do, and what you have already finished.', body);
}

function bindGearHold(panel: HTMLElement, onHold: (host: HTMLElement) => void): void {
  let timer = 0;
  let pointer = -1;
  panel.addEventListener('pointerdown', (event) => {
    const host = inspectHost(event.target);
    if (!host || event.button !== 0) return;
    pointer = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      onHold(host);
      timer = 0;
    }, 450);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 8) window.clearTimeout(timer);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      window.clearTimeout(timer);
      panel.removeEventListener('pointermove', move);
      panel.removeEventListener('pointerup', up);
      panel.removeEventListener('pointercancel', up);
    };
    panel.addEventListener('pointermove', move);
    panel.addEventListener('pointerup', up);
    panel.addEventListener('pointercancel', up);
  });
  panel.addEventListener('contextmenu', (event) => {
    const host = inspectHost(event.target);
    if (!host) return;
    event.preventDefault();
    onHold(host);
  });
}

function bindBagDrag(panel: HTMLElement, onDrag: () => void, blocked: () => boolean): void {
  let drag: { kind: 'item' | 'bag'; bag: number; slot: number; x: number; y: number; moved: boolean } | null = null;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.hidden = true;
  document.body.appendChild(ghost);
  panel.addEventListener('pointerdown', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-drag]');
    if (!button || event.button !== 0) return;
    if (button.dataset.drag !== 'bag' && button.dataset.drag !== 'item') return;
    const tip = panel.querySelector<HTMLElement>('#item-popover');
    if (tip) tip.hidden = true;
    const kind = button.dataset.drag === 'bag' ? 'bag' : 'item';
    drag = {
      kind,
      bag: Number(button.dataset.bag ?? button.dataset.holder ?? -1),
      slot: Number(button.dataset.slot ?? 0),
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    ghost.textContent = button.getAttribute('aria-label') ?? '';
  });
  panel.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
    drag.moved = true;
    onDrag();
    const tip = panel.querySelector<HTMLElement>('#item-popover');
    if (tip) tip.hidden = true;
    ghost.hidden = false;
    ghost.style.left = `${event.clientX + 8}px`;
    ghost.style.top = `${event.clientY + 8}px`;
  });
  const end = (event: PointerEvent) => {
    if (!drag) return;
    const current = drag;
    drag = null;
    ghost.hidden = true;
    if (!current.moved || blocked()) return;
    const hit = document.elementsFromPoint(event.clientX, event.clientY)
      .map((node) => (node instanceof Element ? node.closest<HTMLElement>('[data-drop]') : null))
      .find((node) => node && !node.closest('#item-popover'));
    if (!hit) return;
    if (current.kind === 'bag' && hit.dataset.drop === 'bag') {
      pushIntent({ type: 'moveBag', from: current.bag, to: Number(hit.dataset.holder) });
      return;
    }
    if (current.kind === 'item' && hit.dataset.drop === 'equip') {
      pushIntent({ type: 'equip', bag: current.bag, slot: current.slot });
      return;
    }
    if (current.kind === 'item' && hit.dataset.drop === 'item') {
      pushIntent({
        type: 'moveItem',
        fromBag: current.bag,
        fromSlot: current.slot,
        toBag: Number(hit.dataset.bag),
        toSlot: Number(hit.dataset.slot),
      });
    }
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', () => {
    drag = null;
    ghost.hidden = true;
  });
}

function campHtml(state: GameState, api: GameApi): string {
  const phone = state.phone;
  const runs = runsForLevel(state.level)
    .map((run) => `<li><span><strong>${escapeHtml(run.title)}</strong><small>${run.need} foes · about a short sitting</small></span><button type="button" data-action="start-run" data-run="${escapeHtml(run.id)}">Start</button></li>`)
    .join('');
  const bounties = (phone?.bounties ?? [])
    .map((bounty) => {
      const ready = !bounty.claimed && bounty.progress >= bounty.need;
      const label = bounty.claimed ? 'Paid' : ready ? 'Claim' : `${bounty.progress}/${bounty.need}`;
      return `<li><span><strong>${escapeHtml(bounty.title)}</strong><small>${escapeHtml(bounty.detail)}</small><small>${bounty.rewardCopper} copper · ${bounty.rewardXp} experience</small></span><button type="button" data-action="claim-bounty" data-bounty="${escapeHtml(bounty.id)}" ${ready ? '' : 'disabled'}>${label}</button></li>`;
    })
    .join('');
  const job = phone?.job
    ? `<p class="speech">${escapeHtml(phone.job.helper)} is on a ${escapeHtml(phone.job.kind)} job. Up to eight hours count.</p><button type="button" data-action="cancel-job">Call off</button>`
    : `<div class="choice-list"><button type="button" data-action="start-job" data-job="gather">Gather</button><button type="button" data-action="start-job" data-job="scout">Scout</button><button type="button" data-action="start-job" data-job="craft">Craft</button></div>`;
  const lots = (phone?.lots ?? [])
    .filter((lot) => !lot.sold)
    .map((lot) => {
      const name = api.content.items[lot.itemId]?.name ?? lot.itemId;
      const price = formatCoin(lot.price, api.content.economy);
      if (lot.seller === 'board') {
        return `<li><span><strong>${escapeHtml(name)}</strong><small>${lot.qty} · ${price}</small></span><button type="button" data-action="buy-lot" data-lot="${escapeHtml(lot.id)}">Buy</button></li>`;
      }
      return `<li><span><strong>${escapeHtml(name)}</strong><small>Your listing · ${lot.qty} · ${price}</small></span><button type="button" data-action="cancel-lot" data-lot="${escapeHtml(lot.id)}">Take back</button></li>`;
    })
    .join('');
  const active = phone?.run && !phone.run.done ? `<p class="speech">${escapeHtml(phone.run.title)}: ${phone.run.killed}/${phone.run.need}</p><button type="button" data-action="leave-run">Leave run</button>` : '';
  const body = `${active}<h3>Camp runs</h3><ul class="trade">${runs}</ul><h3>Daily bounties</h3><ul class="trade">${bounties || '<li>No contracts today.</li>'}</ul><h3>Camp jobs</h3>${job}<h3>Auction</h3><p class="speech">List a stack from your bags, or buy what the board still holds. Prices follow the same trade purse as every merchant.</p><button type="button" data-action="list-lot">List first stack</button><ul class="trade">${lots || '<li>The board is quiet.</li>'}</ul>`;
  return windowHtml('camp', 'Camp', 'Short runs, daily contracts, jobs, and the auction.', body);
}

function welcomeHtml(state: GameState): string {
  const lines = state.phone?.welcome?.lines ?? [];
  const body = lines.length
    ? `<ul class="trade">${lines.map((line) => `<li><span>${escapeHtml(line.text)}</span></li>`).join('')}</ul><button type="button" data-action="dismiss-welcome">Continue</button>`
    : '<p class="speech">Nothing new came in while you were away.</p><button type="button" data-action="dismiss-welcome">Continue</button>';
  return windowHtml('welcome', 'Welcome back', 'What finished while you were away.', body);
}

function runEndHtml(state: GameState): string {
  return windowHtml(
    'runend',
    state.ui.title ?? 'Camp clear',
    'A short run, finished.',
    `<p class="speech">${escapeHtml(state.ui.body ?? 'The camp is quiet.')}</p><button type="button" data-action="leave-run">Return</button>`,
  );
}

function inspectHtml(state: GameState): string {
  return windowHtml(
    'inspect',
    state.ui.title ?? 'Sign',
    '',
    `<p class="parchment-kicker">Written on the board</p><p class="speech">${escapeHtml(state.ui.body ?? '')}</p>`,
    'parchment',
  );
}

function canDragAssign(): boolean {
  return window.innerWidth >= 700 || window.matchMedia('(pointer: fine)').matches;
}

function bindBookDrag(panel: HTMLElement, api: GameApi, onDrag: () => void): void {
  let drag: { kind: 'ability' | 'loadout'; ability: string; slot: number; x: number; y: number; moved: boolean } | null = null;
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.hidden = true;
  document.body.appendChild(ghost);
  panel.addEventListener('pointerdown', (event) => {
    if (!canDragAssign() || event.button !== 0) return;
    const source = (event.target as HTMLElement).closest<HTMLElement>('[data-drag="ability"], [data-drag="loadout"]');
    if (!source || (event.target as HTMLElement).closest('[data-action="book-clear"]')) return;
    const ability = source.dataset.ability ?? '';
    if (!ability && source.dataset.drag !== 'loadout') return;
    drag = {
      kind: source.dataset.drag === 'loadout' ? 'loadout' : 'ability',
      ability,
      slot: Number(source.dataset.slot ?? -1),
      x: event.clientX,
      y: event.clientY,
      moved: false,
    };
    ghost.textContent = source.getAttribute('aria-label') || source.textContent || '';
  });
  panel.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
    drag.moved = true;
    onDrag();
    ghost.hidden = false;
    ghost.style.left = `${event.clientX + 8}px`;
    ghost.style.top = `${event.clientY + 8}px`;
  });
  const end = (event: PointerEvent) => {
    if (!drag) return;
    const current = drag;
    drag = null;
    ghost.hidden = true;
    if (!current.moved) return;
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop="slot"]');
    if (!hit) return;
    const index = Number(hit.dataset.slot);
    if (!Number.isFinite(index)) return;
    const live = api.getState().loadout;
    const slots = Array.from({ length: LOADOUT_CAP }, (_, slot) => live[slot] ?? '');
    if (current.kind === 'loadout' && current.slot >= 0) {
      const next = slots[index] ?? '';
      slots[index] = slots[current.slot] ?? '';
      slots[current.slot] = next;
      pushIntent({ type: 'setLoadout', slots });
      return;
    }
    if (!current.ability) return;
    const from = slots.indexOf(current.ability);
    const prev = slots[index] ?? '';
    if (from >= 0 && from !== index) slots[from] = prev;
    slots[index] = current.ability;
    pushIntent({ type: 'setLoadout', slots });
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', () => {
    drag = null;
    ghost.hidden = true;
  });
}

function controlsHtml(): string {
  const body = `<ul class="controls-list">
      <li>Move with the stick or the D-pad. WASD and the arrow keys do the same. Tap the ground only when Tap to move is on.</li>
      <li>Pinch the map, use the mouse wheel, or drag the Zoom slider in Settings. The zoom you choose stays on this device.</li>
      <li>Next cycles targets. Interact talks or reads a sign. ATK swings. The five orbs are your abilities. 1 through 5 use them on a keyboard.</li>
      <li>The book under Bags opens Abilities. The pack opens bags. The globe opens maps. Menu holds the journal, controls, and settings.</li>
      <li>The padlock sits just left of the camera corner. It locks the windows. Reset, under it, puts them back. Drag a handle to move a window. It stays out of the camera corner and off the movement controls.</li>
      <li>Outdoor ground changes zone when you step on an open edge. You arrive at the matching place on the far side. A wall only lets you through its gap.</li>
    </ul>`;
  return windowHtml('controls', 'Controls', 'How to walk, fight, and find the windows.', body);
}

const HELP_TABS = [
  { id: 'controls', label: 'Controls & Movement' },
  { id: 'combat', label: 'Combat & Abilities' },
  { id: 'world', label: 'World & Cities' },
  { id: 'saves', label: 'Saves & Tips' },
] as const;

let helpTab: (typeof HELP_TABS)[number]['id'] = 'controls';

function helpHtml(state: GameState, api: GameApi): string {
  const caster = state.maxMana > 0;
  const tabs = HELP_TABS.map(
    (tab) => `<button type="button" class="help-tab" data-action="help-tab" data-tab="${tab.id}" aria-pressed="${helpTab === tab.id ? 'true' : 'false'}">${tab.label}</button>`,
  ).join('');
  const cards: Record<(typeof HELP_TABS)[number]['id'], string> = {
    controls: `<ul class="help-list">
      <li>Walk with the stick or the D-pad. WASD and the arrow keys do the same. Tap the ground only when Tap to move is on.</li>
      <li>Rivers, lakes, and shallows can be swum, slower than walking. You cannot sit or fight in the water. Deep water stays closed, so a ferry is still the way across the sea.</li>
      <li>Pinch the map, use the mouse wheel, or drag Zoom in Settings. The zoom you choose stays indoors, across zones, and after you reopen the app.</li>
      <li>Settings swaps Stick and D-pad, and holds Tap to move, Auto-move to target, and the layout lock.</li>
    </ul>`,
    combat: `<ul class="help-list">
      <li>Tap a foe to mark it, then ATK. Swings land on their own timer. Sit rests you. Walking, swinging, casting, or being hit stands you up.</li>
      <li>The action bar holds five abilities. Level 1 arts are already learned. Later arts are bought from your guild trainer. Hold a slot to read it.</li>
      <li>A rogue can cut from the front when fighting alone. Behind, sneak, evade, or a stun adds a flank bonus.</li>
      <li>Charm holds a regular foe at or below your level. Named foes and bosses will not take it. A warning comes when the hold is about to break.</li>
      <li>${caster ? 'Casters spend mana. Sit to recover it faster between fights.' : 'Melee arts spend rage or guile, then come back as you fight or rest.'}</li>
      <li>A wolf, an ember, or a charmed foe uses Attack, Back Off, Follow, Guard, Sit, and Hold.</li>
    </ul>`,
    world: `<ul class="help-list">
      <li>You wake where your people start. The road climbs, zone by zone, to level 50.</li>
      <li>Town doors open halls, shops, and houses. Walk out the same door to return to the street.</li>
      <li>City gates stay open by day. After dark the watch bars them, and a postern still lets townsfolk through.</li>
      <li>Saltmere and Eldenmoor keep a ferry to Sunder Landing. Harbor masters charter other coastal boats for coin.</li>
      <li>The globe opens maps you have bought. Indoor maps stay on the town you entered from.</li>
    </ul>`,
    saves: `<ul class="help-list">
      <li>The hero is saved as you play. Older heroes still load.</li>
      <li>Fall in combat and you wake at your bind. Interact with a binder to set a new one.</li>
      <li>Menu holds Journal, Camp, Controls, Spells, Help, and Settings.</li>
      <li>The padlock unlocks the HUD so you can move windows. Reset puts them back.</li>
      <li>Show Help button on HUD is off until you turn it on in Settings. Then the ? mark can be moved like the other windows.</li>
    </ul>`,
  };
  const body = `<div class="help-tabs" role="tablist">${tabs}</div>
    <div class="help-card">${cards[helpTab]}</div>`;
  const foot = `<button type="button" data-action="reload">Return to the title</button>`;
  void api;
  return windowHtml('help', 'Help', 'Four short cards. Pick a tab.', body, '', '', foot);
}

function zoomSlider(state: GameState): string {
  const band = zoomBand(window.innerWidth, window.innerHeight);
  const current = clampZoomForView(state.cameraZoom ?? defaultZoom(window.innerWidth, window.innerHeight), window.innerWidth, window.innerHeight);
  const steps = Math.round((band.max - band.min) / 0.25);
  return `<label class="slider"><span class="slider-head">Zoom <span data-zoom-readout>${current.toFixed(2)}</span></span><input type="range" min="${band.min}" max="${band.max}" step="0.25" value="${current}" data-zoom="camera" aria-label="Zoom" aria-valuemin="${band.min}" aria-valuemax="${band.max}" aria-valuenow="${current}" data-steps="${steps}"></label>`;
}

function bugFormHtml(): string {
  const bug = bugStatus();
  const tone = bug.status === 'sent' ? 'is-sent' : bug.status === 'failed' ? 'is-failed' : '';
  return `<section class="settings-group" id="bug-report">
      <h3>Report a bug</h3>
      <form class="bug-form" data-bug="form" action="#" onsubmit="return false">
        <label class="slider">What happened <textarea data-bug="body" maxlength="2000" placeholder="What you did, and what you expected."></textarea></label>
        <label class="slider">Screenshots or recordings
          <input type="file" data-bug="files" accept="image/*,video/mp4,video/quicktime,video/*" multiple />
        </label>
        <p class="bug-files" data-bug="file-names"></p>
        <div class="settings"><button type="button" data-action="bug-send">Send report</button></div>
        <p class="bug-note ${tone}" data-bug="note">${escapeHtml(bug.note)}</p>
      </form>
    </section>`;
}

function settingsHtml(state: GameState, api: GameApi): string {
  const hotbar = effectiveHotbar();
  const names = readSetting('aldmoor-slot-names', '0') === '1';
  const locked = layoutCtl?.isLocked() ?? true;
  const fill = fillEnabled();
  const move = readSetting('aldmoor-move', 'stick') === 'dpad' ? 'dpad' : 'stick';
  const muted = api.audio.muted;
  const audio = api.audio.prefs;
  const prefs = state.uiPrefs ?? defaultUi(state.raceId);
  const raceDefault = racePresetId(state.raceId);
  const windows = ['vitals', 'target', 'hotbar-a', 'log', 'dps', 'menu', 'book', 'settings', 'pack', 'journal']
    .map((id) => `<option value="${id}">${id}</option>`)
    .join('');
  const aaOff = state.autoAttackOffOnKill;
  const dpsOn = dpsEnabled();
  return windowHtml(
    'settings',
    'Settings',
    'Colors travel with this hero. Layout and audio stay on this device.',
    `<section class="settings-group">
      <h3>Build</h3>
      <p class="build-readout">${escapeHtml(BUILD_LABEL)}</p>
      <div class="settings">
        <button type="button" data-action="toggle-show-build" aria-pressed="${readPlayToggle(SHOW_BUILD_KEY) ? 'true' : 'false'}">Always show build number</button>
      </div>
    </section>
    <section class="settings-group">
      <h3>Controls &amp; Combat</h3>
      <div class="settings">
        <button type="button" data-action="open-controls">Controls</button>
        <button type="button" data-action="set-move" data-value="stick" aria-pressed="${move === 'stick' ? 'true' : 'false'}">Stick</button>
        <button type="button" data-action="set-move" data-value="dpad" aria-pressed="${move === 'dpad' ? 'true' : 'false'}">D-pad</button>
        <button type="button" data-action="toggle-tap-move" aria-pressed="${state.tapToMove ? 'true' : 'false'}">Tap to move</button>
        <button type="button" data-action="toggle-auto-move" aria-pressed="${state.autoMoveTarget ? 'true' : 'false'}">Auto-move to target</button>
        <button type="button" data-action="toggle-aa-kill" aria-pressed="${aaOff ? 'true' : 'false'}">Auto-attack off on kill</button>
        <button type="button" data-action="toggle-easy" aria-pressed="${readPlayToggle(EASY_MODE_KEY) ? 'true' : 'false'}">Easy mode</button>
        <button type="button" data-action="toggle-motion" aria-pressed="${reduceMotion() ? 'true' : 'false'}">Reduce motion</button>
      </div>
    </section>
    <section class="settings-group">
      <h3>UI &amp; Layout</h3>
      <div class="settings">
        <button type="button" data-action="set-hotbar" data-value="bar" aria-pressed="${hotbar === 'bar' ? 'true' : 'false'}">Stone &amp; iron</button>
        <button type="button" data-action="set-hotbar" data-value="arc" aria-pressed="${hotbar === 'arc' ? 'true' : 'false'}">Thumb arc</button>
        <button type="button" data-action="set-names" aria-pressed="${names ? 'true' : 'false'}">Ability names</button>
        <button type="button" data-action="toggle-lock" aria-pressed="${locked ? 'true' : 'false'}">${locked ? 'Unlock layout' : 'Lock layout'}</button>
        <button type="button" data-action="reset-layout">Reset layout</button>
        <button type="button" data-action="set-fill" aria-pressed="${fill ? 'true' : 'false'}">Fill the screen</button>
        <button type="button" data-action="toggle-dps" aria-pressed="${dpsOn ? 'true' : 'false'}">DPS meter</button>
        <button type="button" data-action="toggle-help-hud" aria-pressed="${readPlayToggle(SHOW_HELP_KEY) ? 'true' : 'false'}">Show Help button on HUD</button>
      </div>
    </section>
    <section class="settings-group">
      <h3>Display</h3>
      ${zoomSlider(state)}
      <label class="slider">Window opacity <input type="range" min="45" max="100" value="${Math.round(prefs.opacity * 100)}" data-ui="opacity"></label>
      <label class="slider">UI scale <input type="range" min="85" max="135" value="${Math.round(prefs.scale * 100)}" data-ui="scale"></label>
      <label class="slider">One window <select data-ui="win-id">${windows}</select></label>
      <label class="slider">That window's opacity <input type="range" min="45" max="100" value="100" data-ui="win-opacity"></label>
    </section>
    <section class="settings-group" id="audio-settings">
      <h3>Audio</h3>
      <div class="settings">
        <button type="button" data-action="toggle-mute" aria-pressed="${muted ? 'true' : 'false'}">${muted ? 'Sound off' : 'Sound on'}</button>
      </div>
      ${audioSlider('Master', 'master', audio.master)}
      ${audioSlider('SFX', 'sfx', audio.sfx)}
      ${audioSlider('Ambience', 'ambience', audio.ambience)}
      ${audioSlider('Music', 'music', audio.music)}
      <p class="credits-note">Secret Catacombs by Eric Matyas, www.soundimage.org. Village Consort, Lord of the Land, Clash Defiant, Drums of the Deep, Dark Times, Ossuary 5 – Rest, and Temple of the Manes by Kevin MacLeod (incompetech.com), CC BY 4.0. The Old Tower Inn by RandomMind, CC0.</p>
    </section>
    <section class="settings-group">
      <h3>Theme &amp; Colors</h3>
      <div class="settings">
        ${UI_PRESETS.map((preset) => `<button type="button" class="theme-swatch" data-action="ui-preset" data-value="${preset.id}" data-fit-keep="text" aria-pressed="${prefs.mode === 'custom' && prefs.preset === preset.id ? 'true' : 'false'}">${preset.name}</button>`).join('')}
        <button type="button" class="theme-swatch" data-action="ui-race" data-fit-keep="text" aria-pressed="${prefs.mode === 'race' ? 'true' : 'false'}">Reset to race default (${raceDefault})</button>
      </div>
      <label class="slider">Accent <input type="color" value="${prefs.accent || '#e6c15a'}" data-ui="accent"></label>
      <label class="slider">Window color <input type="color" value="${prefs.window || '#2a211c'}" data-ui="window"></label>
    </section>
    ${gmSettingsHtml(state)}
    ${bugFormHtml()}
    <p class="empty">Unlock layout to drag and resize. Reset layout puts every window back. The padlock at the top corner does the same if Menu is covered. Fill the screen is on until you turn it off. Text stays dark on a light window and light on a dark one. Tap to move and Auto-move to target stay off until you turn them on, and that choice stays on this device. Auto-attack off on kill is on until you turn it off. The DPS meter starts hidden.</p>`,
    '',
    '',
    '<button type="button" class="sheet-done" data-action="close">Done</button>',
  );
}

function gmSettingsHtml(state: GameState): string {
  const unlocked = readGmAuth();
  const on = readGmOn();
  if (!unlocked) {
    return `<section class="settings-group" id="gm-settings">
      <h3>Game Master</h3>
      <p class="empty">A password keeps these tools locked on this device.</p>
      <form class="gm-lock" data-gm="unlock" autocomplete="off" novalidate>
        <label class="slider">Password <input type="password" data-gm="password" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Game master password"></label>
        <div class="settings"><button type="submit" data-action="gm-unlock">Unlock</button></div>
        <p class="gm-lock-note" data-gm="lock-note"></p>
      </form>
    </section>`;
  }
  return `<section class="settings-group" id="gm-settings">
    <h3>Game Master</h3>
    <div class="settings">
      <button type="button" data-action="gm-toggle" aria-pressed="${on ? 'true' : 'false'}">${on ? 'GM on' : 'GM off'}</button>
      ${on ? '<button type="button" data-action="gm-open">GM panel</button>' : ''}
    </div>
    <p class="empty">Unlocked on this device. Turning it off puts your hero back as they were.</p>
  </section>`;
}

function gmHtml(state: GameState, api: GameApi): string {
  const gm = state.gm;
  const speeds = [1, 2, 3, 4, 6, 8];
  const speedButtons = speeds
    .map((speed) => `<button type="button" data-action="gm-speed" data-value="${speed}" aria-pressed="${gm.speed === speed ? 'true' : 'false'}">${speed}×</button>`)
    .join('');
  const zones = Object.values(api.zones)
    .filter((map) => map.zoneId && map.zoneId !== 'test')
    .sort((a, b) => a.townName.localeCompare(b.townName) || a.zoneId.localeCompare(b.zoneId));
  const zoneOptions = zones
    .map((map) => {
      const spawn = map.spawns.find((entry) => entry.kind === 'spawn');
      const x = Math.round(spawn?.x ?? map.bind.x);
      const y = Math.round(spawn?.y ?? map.bind.y);
      return `<option value="${escapeHtml(map.zoneId)}|${x}|${y}">${escapeHtml(map.townName)} · ${escapeHtml(map.zoneId)}</option>`;
    })
    .join('');
  const portOptions = PORTS.map((port) => {
    const map = api.zones[port.zoneId];
    const dock = port.docks[0];
    let x = Math.round(map?.bind.x ?? 0);
    let y = Math.round(map?.bind.y ?? 0);
    if (map && dock) {
      const anchor = dock.anchor;
      const spawn =
        anchor.kind === 'sign'
          ? map.spawns.find((entry) => entry.kind === 'sign' && entry.name === anchor.name)
          : map.spawns.find((entry) => entry.kind === 'door' && entry.name === anchor.name && entry.toZone === anchor.toZone);
      if (spawn) {
        x = Math.round(spawn.x);
        y = Math.round(spawn.y);
      }
    }
    return `<option value="${escapeHtml(port.zoneId)}|${x}|${y}">${escapeHtml(port.name)} harbor</option>`;
  }).join('');
  const flag = (id: 'invulnerable' | 'noclip' | 'reveal' | 'overlay', label: string) =>
    `<button type="button" data-action="gm-flag" data-flag="${id}" aria-pressed="${gm[id] ? 'true' : 'false'}">${label}</button>`;
  return windowHtml(
    'gm',
    'Game Master',
    'These changes are not saved. Turning GM off restores your hero.',
    `<section class="settings-group">
      <h3>Go</h3>
      <label class="slider">Zone or harbor <select data-gm="dest">${zoneOptions}${portOptions}</select></label>
      <div class="settings"><button type="button" data-action="gm-go">Teleport</button></div>
    </section>
    <section class="settings-group">
      <h3>Hero</h3>
      <div class="settings">
        ${flag('invulnerable', 'Invulnerable')}
        ${flag('noclip', 'No-clip')}
        ${flag('reveal', 'Reveal map')}
        ${flag('overlay', 'Debug overlay')}
        <button type="button" data-action="gm-kill">Kill target</button>
        <button type="button" data-action="gm-reset">Reset quests</button>
      </div>
      <p class="empty">Speed</p>
      <div class="settings">${speedButtons}</div>
      <label class="slider">Level <input type="number" min="1" max="${api.content.tuning.levelCap}" step="1" value="${state.level}" data-gm="level" aria-label="Level"></label>
      <div class="settings"><button type="button" data-action="gm-level">Set level</button></div>
    </section>
    <section class="settings-group">
      <h3>Spawn item</h3>
      <label class="slider">Search <input type="search" data-gm="find" autocomplete="off" aria-label="Search items"></label>
      <ul class="trade gm-results" data-gm="results"></ul>
    </section>`,
  );
}

function audioSlider(label: string, bus: 'master' | 'sfx' | 'ambience' | 'music', value: number): string {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return `<label class="slider"><span class="slider-head">${label} <span data-audio-readout="${bus}">${pct}%</span></span><input type="range" min="0" max="100" step="1" value="${pct}" data-audio="${bus}" aria-label="${label} volume"></label>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
