import type { GameApi } from '../game/api';
import { controls, pushIntent } from '../game/controls';
import { conColor, conLabel, formatCoin, xpProgress } from '../sim/formulas';
import { isSafe, isSwimming, placeName, tileOf } from '../sim/map';
import { tileColor } from '../sim/mapColors';
import { EQUIP_SLOTS, LOADOUT_CAP, type EquipSlot, type GameState, type ItemDef, type PetCommand, type QuestDef } from '../sim/types';
import { bindHudLayout, resolveHotbarStyle, type HudLayoutCtl } from './hudLayout';
import { itemIconKey } from '../sim/icons';
import { armorLabel, classListLabel, gripLabel, inspectGear, SLOT_LABEL, wearRefusal } from '../sim/wear';
import { askPrice, knownAbilities } from '../sim/systems';
import { dockById, fareOf, levelWarning, portById, routesForBoard } from '../sim/sea';
import { countItem, firstConsumable } from '../sim/bags';
import { readDps } from '../sim/dps';
import { bodySprite, playerVisuals, raceScale } from '../sim/appearance';
import iconsUrl from '../assets/icons.png?url';
import iconMeta from '../assets/icons.json';
import actorsUrl from '../assets/actors.png?url';
import portraitUrl from '../assets/portrait.png?url';
import atlas from '../assets/atlas.json';
import { UI_PRESETS, applyTheme, defaultUi, racePresetId, type UiPrefs } from './theme';
import { FILL_KEY, fillFromStored } from './fill';
import { JOURNAL_FOLD_KEY, parseJournalFolds, serializeJournalFolds, type JournalFolds } from './journalFolds';
import { AUTO_MOVE_KEY, TAP_MOVE_KEY, writePlayToggle } from '../game/playSettings';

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

type ItemFocus = {
  itemId: string;
  source: 'worn' | 'bag' | 'shop';
  bag?: number;
  slot?: number;
  equipSlot?: EquipSlot;
};
type PanelFocus = ItemFocus | { emptySlot: EquipSlot } | null;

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
  return {
    itemId,
    source,
    bag: bag !== undefined && bag !== '' ? Number(bag) : undefined,
    slot: slot !== undefined && slot !== '' ? Number(slot) : undefined,
    equipSlot,
  };
}

function inspectHost(target: EventTarget | null): HTMLElement | null {
  const node = target instanceof HTMLElement ? target : null;
  if (!node || node.closest('.qty-ctl, .qty-input, [data-action="close"], [data-action="clear-inspect"]')) return null;
  return node.closest<HTMLElement>('[data-inspect], [data-action="inspect"], [data-action="focus-item"], [data-action="focus-slot"]');
}

export function mountHud(api: GameApi): void {
  const root = document.getElementById('hud');
  const panel = document.getElementById('panel');
  const toast = document.getElementById('toast');
  if (!root || !panel || !toast) return;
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
    <section class="vitals hud-widget" data-hud="vitals">
      ${dragHandle('Move player bars')}
      <div class="vitals-top">
        <span id="who">Warrior</span>
        <span id="coin">0c</span>
      </div>
      <div id="place" class="place">Hoffender</div>
      <div class="bar hp" aria-label="Health"><span id="hp-fill"></span><em id="hp-num">HP 1/1</em></div>
      <div class="mana-line" id="mana-line" hidden>
        <div class="bar mana" aria-label="Mana"><span id="mana-fill"></span><em id="mana-num"></em></div>
      </div>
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
    <button type="button" id="help" class="help-btn" aria-label="Help">?</button>
    <div class="menu-row hud-widget" data-hud="menu">
      ${dragHandle('Move menu')}
      <button type="button" id="menu-open" aria-expanded="false" aria-haspopup="menu" aria-label="Menu"><span class="hamburger" aria-hidden="true"><i></i><i></i><i></i></span><span class="menu-word">Menu</span></button>
    </div>
    <div id="game-menu" class="game-menu" hidden>
      <div class="game-menu-card" role="menu" aria-label="Menu">
        <button type="button" id="journal">Journal</button>
        <button type="button" id="book">Spells</button>
        <button type="button" id="settings">Settings</button>
        <button type="button" id="menu-characters">Character Select</button>
        <button type="button" id="menu-logout">Log Out</button>
        <p id="menu-confirm" hidden></p>
      </div>
    </div>
    <div id="death" class="death" hidden>The cold takes you.</div>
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
  `;
  document.getElementById('app')?.appendChild(tools);
  const failsafe = document.createElement('div');
  failsafe.className = 'hud-failsafe';
  failsafe.innerHTML = `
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
    openBag = 0;
    pushIntent({ type: 'openPack' });
  });
  root.querySelectorAll<HTMLButtonElement>('.atk').forEach((button) => {
    button.addEventListener('click', () => pushIntent({ type: 'toggleAutoAttack' }));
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
  root.querySelector('#settings')!.addEventListener('click', () => {
    closeGameMenu();
    pushIntent({ type: 'openSettings' });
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
  menuOpen.addEventListener('click', () => {
    const open = gameMenu.hidden;
    if (!open) closeGameMenu();
    else {
      gameMenu.hidden = false;
      menuOpen.setAttribute('aria-expanded', 'true');
      const book = root.querySelector<HTMLButtonElement>('#book');
      if (book) book.textContent = api.getState().maxMana > 0 ? 'Spells' : 'Abilities';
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
  root.querySelector('#help')!.addEventListener('click', () => pushIntent({ type: 'openHelp' }));
  let detail: PanelFocus = null;
  let suppressUntil = 0;
  let abandonId = '';
  let journalFolds: JournalFolds = parseJournalFolds(readSetting(JOURNAL_FOLD_KEY, ''));
  let bookPick = '';
  let openBag = 0;
  let dragged = false;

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

  panel.addEventListener('click', (event) => {
    if (dragged || performance.now() < suppressUntil) {
      dragged = false;
      return;
    }
    const button = (event.target as HTMLElement).closest('button');
    if (!button || button.classList.contains('resize-handle') || button.classList.contains('drag-handle')) return;
    const action = button.dataset.action;
    if (action === 'close') {
      detail = null;
      abandonId = '';
      pushIntent({ type: 'close' });
    } else if (action === 'choice') pushIntent({ type: 'choice', index: Number(button.dataset.index) });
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
    else if (action === 'use') pushIntent({ type: 'use', bag: Number(button.dataset.bag), slot: Number(button.dataset.slot) });
    else if (action === 'equip') pushIntent({ type: 'equip', bag: Number(button.dataset.bag), slot: Number(button.dataset.slot) });
    else if (action === 'open-bag') openBag = Number(button.dataset.holder);
    else if (action === 'unequip') pushIntent({ type: 'unequip', slot: (button.dataset.equipSlot ?? 'head') as EquipSlot });
    else if (action === 'focus-item' || action === 'focus-slot' || action === 'inspect') detail = readFocus(button);
    else if (action === 'clear-inspect') detail = null;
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
      button.textContent = muted ? 'Sound off' : 'Sound on';
    }
    else if (action === 'toggle-dps') {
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
    }
    else if (action === 'toggle-lock') layoutCtl?.setLocked(!(layoutCtl?.isLocked() ?? true));
    else if (action === 'reset-layout') layoutCtl?.reset();
    else if (action === 'ui-preset') {
      const id = button.dataset.value ?? 'frost';
      const base = defaultUi(api.getState().raceId);
      pushIntent({ type: 'setUi', prefs: { ...base, mode: 'custom', preset: id, accent: '', window: '', windows: { ...api.getState().uiPrefs.windows } } });
    } else if (action === 'ui-race') {
      pushIntent({ type: 'setUi', prefs: defaultUi(api.getState().raceId) });
    }
    panelKey = '';
  });

  let panelKey = '';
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
  });
  bindBookDrag(panel, api, () => {
    dragged = true;
  });

  const showToast = (text: string) => {
    toast.textContent = text;
    toast.hidden = false;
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
    }, 4200);
  };
  panel.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    if (target.classList.contains('qty-input')) {
      const max = Number(target.max) || 1;
      const next = Math.max(1, Math.min(max, Math.floor(Number(target.value) || 1)));
      sellQty.set(`${target.dataset.bag}:${target.dataset.slot}`, next);
      const button = target.closest('li')?.querySelector<HTMLButtonElement>('[data-action="sell"]');
      const unit = Number(target.dataset.unit) || 0;
      if (button) button.textContent = `Sell ${formatCoin(unit * next)}`;
      return;
    }
    const audioBus = target.dataset.audio;
    if (audioBus === 'master' || audioBus === 'sfx' || audioBus === 'ambience') {
      api.audio.setVolume(audioBus, Number(target.value) / 100);
      const readout = target.closest('.slider')?.querySelector('[data-audio-readout]');
      if (readout) readout.textContent = `${Math.round(Number(target.value))}%`;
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
    if (target.dataset.audio !== 'master' && target.dataset.audio !== 'sfx' && target.dataset.audio !== 'ambience') return;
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
    paintVitals(root, state, api);
    paintDps(root, state);
    const focusKey = detail && 'itemId' in detail ? `${detail.source}:${detail.itemId}:${detail.bag ?? ''}:${detail.slot ?? ''}:${detail.equipSlot ?? ''}` : detail && 'emptySlot' in detail ? detail.emptySlot : '';
    const key = `${panelSignature(state)}|${focusKey}|${abandonId}|${journalFolds.active ? 1 : 0}${journalFolds.done ? 1 : 0}|${bookPick}|${openBag}`;
    if (key !== panelKey) {
      panelKey = key;
      paintPanel(panel, state, api, detail, abandonId, journalFolds, bookPick, openBag);
    }
    if (!hintedFight && state.ui.panel === 'none' && !isSafe(api.map, getXY(state).x, getXY(state).y)) {
      hintedFight = true;
      if (state.maxMana > 0) showToast('Tap a wolf, then Shard. Rime slows a pack. The blue bar is mana.');
      else showToast('Tap a wolf, then ATK. The button fills between swings.');
    }
    const items = countQty(state);
    if (!hintedSell && items > startItems) {
      hintedSell = true;
      showToast("Pelts sell at Brenna's — the stall with the red awning.");
    }
    if (state.level > lastLevel) {
      lastLevel = state.level;
      showLevelUp(state.level);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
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
    button.style.setProperty('--cd', String(Math.round(frac * 100)));
    button.setAttribute('aria-pressed', state.autoAttack ? 'true' : 'false');
    button.setAttribute('aria-label', wet ? "Can't fight in the water" : ranged ? 'Shoot' : 'Attack');
    button.classList.toggle('is-selected', state.autoAttack);
    button.classList.toggle('is-wet', wet);
    if (button.classList.contains('util-atk')) button.textContent = ranged ? 'SHOT' : 'ATK';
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
    if (name) name.textContent = '';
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
  if (art) art.setAttribute('style', iconStyle(id) ?? '');
  if (timer) timer.textContent = cooling ? `${Math.ceil(cd / 1000)}s` : '';
  if (pip) pip.textContent = cost > 0 ? String(cost) : '';
  if (name) name.textContent = ability.short ?? ability.name;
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
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('.spell');
    if (!button || !root.contains(button)) return;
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
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left + rect.width / 2 - width / 2));
  tip.style.left = `${left}px`;
  tip.style.width = `${width}px`;
  const top = Math.max(8, rect.top - tip.offsetHeight - 8);
  tip.style.top = `${top}px`;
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
  if (bookBtn) bookBtn.textContent = api.content.classes[state.classId]?.resource === 'mana' ? 'Spells' : 'Abilities';
  place.textContent = placeName(api.map, player.x, player.y);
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
  const xpText = progress.capped ? `Lv ${state.level} XP max` : `Lv ${state.level} XP ${Math.floor(progress.ratio * 100)}%`;
  root.querySelectorAll<HTMLElement>('.xp-readout').forEach((node) => {
    node.textContent = xpText;
  });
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
    if (label) label.textContent = state.sitting ? 'UP' : 'SIT';
  });
  actions.dataset.spells = '5';
  paintPet(root, state, api, petPanel);

  const food = firstConsumable(state, api.content);
  if (!food) {
    item.textContent = 'No food';
    item.disabled = true;
  } else {
    const stack = state.bags[food.bag]?.slots[food.slot];
    item.disabled = !stack;
    item.textContent = stack ? `${api.content.items[stack.itemId].name} ×${stack.qty}` : 'No food';
  }

  const target = state.actors.find((actor) => actor.id === state.targetId && actor.alive);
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
      button.textContent = state.petAway ? 'Call' : 'Dismiss';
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
  const spot = state.ui.panel === 'maps' && player ? `${state.zoneId}:${Math.floor(player.x / 16)}:${Math.floor(player.y / 16)}` : '';
  return `${player?.name ?? ''}|${state.ui.panel}|${state.ui.nodeId}|${state.ui.npcId}|${state.ui.title}|${state.level}|${state.copper}|${worn}|${bag}|${quest}|${state.loadout.join(',')}|${state.learned.join(',')}|${state.charts.join(',')}|${state.petOrder}|${state.petStance}|${state.dead ? 1 : 0}|${state.autoAttackOffOnKill ? 1 : 0}|${state.tapToMove ? 1 : 0}|${state.autoMoveTarget ? 1 : 0}|${spot}`;
}

function paintPanel(
  panel: HTMLElement,
  state: GameState,
  api: GameApi,
  focus: PanelFocus,
  abandonId: string,
  journalFolds: JournalFolds,
  bookPick: string,
  openBag: number,
): void {
  if (state.ui.panel === 'none') {
    panel.hidden = true;
    panel.innerHTML = '';
    delete panel.dataset.kind;
    return;
  }
  const samePanel = panel.dataset.panel === state.ui.panel;
  const scrollTops = samePanel ? [...panel.querySelectorAll<HTMLElement>('.sheet, .sheet-body')].map((node) => node.scrollTop) : [];
  panel.hidden = false;
  panel.dataset.panel = state.ui.panel;
  panel.dataset.kind = state.ui.panel === 'pack' ? 'paper' : '';
  if (state.ui.panel === 'dialogue') panel.innerHTML = dialogueHtml(state, api);
  else if (state.ui.panel === 'voyage') panel.innerHTML = voyageHtml(state, api);
  else if (state.ui.panel === 'merchant') panel.innerHTML = merchantHtml(state, api, focus);
  else if (state.ui.panel === 'pack') panel.innerHTML = inventoryHtml(state, api, focus, openBag);
  else if (state.ui.panel === 'maps') {
    panel.innerHTML = mapsHtml(state, api);
    paintCharts(panel, state, api);
  }
  else if (state.ui.panel === 'journal') panel.innerHTML = journalHtml(state, api, abandonId, journalFolds);
  else if (state.ui.panel === 'book') panel.innerHTML = bookHtml(state, api, bookPick);
  else if (state.ui.panel === 'inspect') panel.innerHTML = inspectHtml(state);
  else if (state.ui.panel === 'settings') panel.innerHTML = settingsHtml(state, api);
  else panel.innerHTML = helpHtml(state, api);
  const sheet = panel.querySelector<HTMLElement>('.sheet');
  if (sheet) layoutCtl?.mountSheet(sheet, state.ui.panel);
  const restoreScroll = () => {
    const card = panel.querySelector('.gear-inspect');
    if (!samePanel) return;
    panel.querySelectorAll<HTMLElement>('.sheet, .sheet-body').forEach((node, index) => {
      if (card && node.classList.contains('sheet-body')) {
        node.scrollTop = 0;
        return;
      }
      const top = scrollTops[index];
      if (top) node.scrollTop = top;
    });
  };
  restoreScroll();
  requestAnimationFrame(restoreScroll);
}

function windowHtml(title: string, sub: string, body: string, kind = '', pin = ''): string {
  const classes = ['sheet', kind, pin ? 'has-pin' : ''].filter(Boolean).join(' ');
  const pinned = pin ? `<div class="sheet-pin">${pin}</div>` : '';
  return `<div class="${classes}">
    <header class="sheet-bar">
      <div class="sheet-titles"><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>
      <button type="button" class="sheet-x" data-action="close" aria-label="Close"><span aria-hidden="true">×</span></button>
    </header>
    ${pinned}
    <div class="sheet-body">${body}</div>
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
    caster ? 'Spell Book' : 'Abilities',
    hint,
    rows ? `<ul class="trade">${rows}</ul>` : '<p class="empty">Nothing learned yet. Your guild trainer sells the first drills.</p>',
    '',
    `<div class="book-slots">${slots}</div>`,
  );
}

function voyageHtml(state: GameState, api: GameApi): string {
  const port = portById(state.ui.nodeId);
  if (!port) return windowHtml('Harbor', '', '<p class="empty">No boats are tied.</p>');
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
          <small>${kind} · ${escapeHtml(fromDock)} to ${escapeHtml(toDock)} · ${route.leagues} leagues · ${price}</small>
          <small>${escapeHtml(route.note)}</small>
          ${warn ? `<small class="warn">${escapeHtml(warn)}</small>` : ''}
        </span>
        <button type="button" data-action="sail" data-route="${escapeHtml(route.id)}" ${afford ? '' : 'disabled'}>${escapeHtml(label)}</button>
      </li>`;
    })
    .join('');
  const coin = formatCoin(state.copper, api.content.economy);
  return windowHtml(port.name, `Your coin: ${coin}`, `<p class="speech">${escapeHtml(port.blurb)}</p><ul class="trade voyage-list">${rows}</ul>`);
}

function dialogueHtml(state: GameState, api: GameApi): string {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const def = npc ? api.content.npcs[npc.defId] : undefined;
  const node = def && state.ui.nodeId ? api.content.dialogue[def.dialogue]?.[state.ui.nodeId] : undefined;
  if (!def || !node) return windowHtml('Conversation', '', '<p class="empty">They have nothing to say.</p>');
  const choices = node.choices
    .map((choice, index) => `<button type="button" data-action="choice" data-index="${index}">${escapeHtml(choice.label)}</button>`)
    .join('');
  return windowHtml(def.name, def.title, `<p class="speech">${escapeHtml(node.text)}</p><div class="choice-list">${choices}</div>`);
}

function gearHint(item: ItemDef): string {
  if (item.kind === 'weapon' || item.kind === 'armor') {
    const type = item.armorType ? armorLabel(item.armorType) : item.grip ? gripLabel(item.grip) : item.kind === 'weapon' ? 'Weapon' : 'Armor';
    return `${item.slot ? SLOT_LABEL[item.slot] : 'Gear'} · ${type}`;
  }
  return item.blurb;
}

function merchantHtml(state: GameState, api: GameApi, focus: PanelFocus): string {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const vendor = api.content.merchant.vendors.find((entry) => entry.npcId === npc?.defId);
  const known = new Set(knownAbilities(state, api.content));
  const groups = new Map<string, string[]>();
  for (const row of vendor?.stock ?? []) {
    const item = api.content.items[row.itemId];
    if (!item) continue;
    if (row.races && !row.races.includes(state.raceId)) continue;
    const taught = item.teaches ? api.content.abilities[item.teaches] : undefined;
    const locked = Boolean(taught && state.level < taught.level);
    const already = Boolean(taught && known.has(taught.id));
    const key = item.armorType ? armorLabel(item.armorType) : item.teaches ? 'Training' : item.kind === 'weapon' ? 'Weapons' : 'Goods';
    const who = taught ? classListLabel(api.content, taught.id) : '';
    const note = locked ? `Requires level ${taught?.level}` : gearHint(item);
    const selected = Boolean(focus && 'itemId' in focus && focus.source === 'shop' && focus.itemId === item.id);
    const button = locked
      ? `<button type="button" disabled>Requires level ${taught?.level}</button>`
      : already
        ? `<button type="button" disabled>Known</button>`
        : `<button type="button" data-action="buy" data-item="${item.id}">${formatCoin(askPrice(npc?.defId ?? '', row.price), api.content.economy)}</button>`;
    const line = `<li class="${locked ? 'is-locked' : ''}${selected ? ' is-on' : ''}" data-inspect="${item.id}" data-source="shop">
        <button type="button" class="inspect-name" data-action="inspect" data-item="${item.id}" data-source="shop" data-inspect="${item.id}" aria-pressed="${selected ? 'true' : 'false'}" aria-label="Inspect ${escapeHtml(item.name)}">${iconHtml(item.id)}<span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(note)}</small>${who ? `<small class="class-line">${escapeHtml(who)}</small>` : ''}</span></button>
        ${button}</li>`;
    const list = groups.get(key) ?? [];
    list.push(line);
    groups.set(key, list);
  }
  const stock = [...groups.entries()].map(([name, rows]) => `<h3>${escapeHtml(name)}</h3><ul class="trade">${rows.join('')}</ul>`).join('');
  const hint = 'Tap an item to inspect it. Hold a row on a touch screen.';
  return windowHtml(vendor?.title ?? 'Goods', `Your coin: ${formatCoin(state.copper, api.content.economy)}`, `${focusCard(state, api, focus)}<p class="empty">${hint}</p>${stock}<h3>Your pack</h3>${bagRows(state, api, true, focus)}`);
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

const DOLL_SCALE = 2;
const portrait = (atlas as { portrait?: { frameW: number; frameH: number; dirs: string[]; framesPerDir: number; rows: Record<string, number> } }).portrait;

function actorLayerStyle(rowName: string): string {
  const sheet = portrait ?? { ...atlas.actors, rows: atlas.actors.rows as Record<string, number> };
  const row = sheet.rows[rowName] ?? 0;
  const frameW = sheet.frameW * DOLL_SCALE;
  const frameH = sheet.frameH * DOLL_SCALE;
  const cols = sheet.dirs.length * sheet.framesPerDir;
  const sheetW = cols * frameW;
  const sheetH = Object.keys(sheet.rows).length * frameH;
  const frameY = row * frameH;
  const url = portrait ? portraitUrl : actorsUrl;
  return `--frame-y:-${frameY}px;--step:${frameW}px;width:${frameW}px;height:${frameH}px;background-image:url(${url});background-size:${sheetW}px ${sheetH}px;`;
}

function dollFigure(state: GameState, api: GameApi): string {
  const body = bodySprite(state.raceId, state.sex);
  const layers = playerVisuals(state, api.content)
    .map((visual) => `<span class="doll-layer" style="${actorLayerStyle(visual.row)}"></span>`)
    .join('');
  const scale = Math.min(1.45, raceScale(api.content, state.raceId));
  return `<div class="doll-stage" style="transform:scale(${scale});transform-origin:bottom center">
    <span class="doll-shadow"></span>
    <span class="doll-layer doll-body" style="${actorLayerStyle(body)}"></span>
    ${layers}
  </div>`;
}

function slotButton(state: GameState, api: GameApi, slot: EquipSlot, focus: PanelFocus): string {
  const id = state.equipment[slot];
  const item = id ? api.content.items[id] : undefined;
  const selected =
    (focus && 'itemId' in focus && focus.source === 'worn' && focus.equipSlot === slot) ||
    (focus && 'emptySlot' in focus && !id && focus.emptySlot === slot);
  return `<button type="button" class="slot-frame slot-${slot}${selected ? ' is-on' : ''}" data-action="focus-slot" data-source="worn" data-equip-slot="${slot}" data-item="${id ?? ''}" data-inspect="${id ?? ''}" aria-pressed="${selected ? 'true' : 'false'}" aria-label="${SLOT_LABEL[slot]}${item ? `, ${item.name}` : ', empty'}">
    <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
    <small>${SLOT_LABEL[slot]}</small>
  </button>`;
}

function inventoryHtml(state: GameState, api: GameApi, focus: PanelFocus, openBag: number): string {
  const holders = state.bags
    .map((bag, index) => {
      const item = bag ? api.content.items[bag.itemId] : undefined;
      const on = index === openBag ? ' is-on' : '';
      return `<button type="button" class="slot-frame holder${on}" data-action="open-bag" data-holder="${index}" data-drag="bag" data-drop="bag" aria-label="${item ? item.name : 'Empty bag slot'}">
        <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
        <small>${item ? item.slots ?? bag?.slots.length : 'Bag'}</small>
      </button>`;
    })
    .join('');
  const held = state.bags[openBag];
  const cells = held
    ? held.slots
        .map((stack, index) => {
          const item = stack ? api.content.items[stack.itemId] : undefined;
          const selected = Boolean(item && focus && 'itemId' in focus && focus.source === 'bag' && focus.bag === openBag && focus.slot === index);
          return `<button type="button" class="slot-frame bag-cell${selected ? ' is-on' : ''}" data-action="focus-item" data-source="bag" data-item="${item?.id ?? ''}" data-inspect="${item?.id ?? ''}" data-bag="${openBag}" data-slot="${index}" data-drag="item" data-drop="item" aria-label="${item ? `${item.name}, ${stack?.qty}` : 'Empty'}">
            <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
            <small>${stack ? `×${stack.qty}` : ''}</small>
          </button>`;
        })
        .join('')
    : '<p class="empty">This holder is empty. Bags from Brenna or Signe sit here.</p>';
  const hero = state.actors.find((actor) => actor.id === state.playerId);
  const heroName = hero?.name?.trim() || 'Hero';
  const raceName = api.content.roster.races.find((entry) => entry.id === state.raceId)?.name ?? state.raceId;
  const className = api.content.classes[state.classId]?.name ?? state.classId;
  return windowHtml(heroName, `Inventory · Level ${state.level} ${raceName} ${className} · ${formatCoin(state.copper, api.content.economy)}`, `
    ${focusCard(state, api, focus)}
    <p class="empty">Tap a slot or an item. Hold it on a touch screen.</p>
    <p class="doll-caption">${escapeHtml(heroName)}</p>
    <div class="paper-doll">
      ${slotButton(state, api, 'head', focus)}
      ${slotButton(state, api, 'chest', focus)}
      ${dollFigure(state, api)}
      ${slotButton(state, api, 'hands', focus)}
      ${slotButton(state, api, 'legs', focus)}
      ${slotButton(state, api, 'feet', focus)}
      ${slotButton(state, api, 'primary', focus)}
      ${slotButton(state, api, 'secondary', focus)}
    </div>
    <h3>Bags</h3>
    <p class="empty">Eight holders. Drag a bag or an item. Weight-light bags are not sold yet.</p>
    <div class="holder-row">${holders}</div>
    <div class="bag-grid">${cells}</div>`, 'paper');
}

function findHeld(state: GameState, itemId: string): { bag: number; slot: number } | null {
  for (let bag = 0; bag < state.bags.length; bag++) {
    const held = state.bags[bag];
    if (!held) continue;
    for (let slot = 0; slot < held.slots.length; slot++) {
      if (held.slots[slot]?.itemId === itemId) return { bag, slot };
    }
  }
  return null;
}

function shopAsk(state: GameState, api: GameApi, itemId: string): number | null {
  if (state.ui.panel !== 'merchant') return null;
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const vendor = npc ? api.content.merchant.vendors.find((entry) => entry.npcId === npc.defId) : undefined;
  const row = vendor?.stock.find((entry) => entry.itemId === itemId);
  if (!row) return null;
  return askPrice(npc?.defId ?? '', row.price);
}

function focusCard(state: GameState, api: GameApi, focus: PanelFocus): string {
  if (!focus) return '';
  if ('emptySlot' in focus) {
    return `<article class="item-card gear-inspect">
      <header><div><h3>${SLOT_LABEL[focus.emptySlot]}</h3><p class="inspect-kicker">Empty</p></div>
      <button type="button" class="inspect-x" data-action="clear-inspect" aria-label="Close item details"><span aria-hidden="true">×</span></button></header>
      <p>Nothing is worn here.</p>
    </article>`;
  }
  const item = api.content.items[focus.itemId];
  if (!item) return '';
  return itemCard(state, api, item, focus);
}

function itemCard(state: GameState, api: GameApi, item: ItemDef, focus: ItemFocus): string {
  const wornId = item.slot ? state.equipment[item.slot] : null;
  const worn = wornId ? api.content.items[wornId] : undefined;
  const wearing = focus.source === 'worn' && wornId === item.id;
  const view = inspectGear(state, item, worn ?? null, wearing);
  const flag = !view.canEquip ? 'is-no' : wearing ? 'is-worn' : 'is-yes';
  const lines = view.lines
    .map((line) => {
      const value = line.label === 'Value' ? formatCoin(Number(line.value), api.content.economy) : line.value;
      return `<div><dt>${escapeHtml(line.label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
    })
    .join('');
  const taught = item.teaches ? classListLabel(api.content, item.teaches) : '';
  const teach = taught ? `<p class="class-line"><strong>${escapeHtml(taught)}</strong></p>` : '';
  const heal = item.heal ? `<p><strong>Health.</strong> Restores ${item.heal}</p>` : '';
  const compare = view.compareTitle
    ? `<section class="inspect-compare"><h4>${escapeHtml(view.compareTitle)}</h4>${
        view.compare.length
          ? `<ul>${view.compare
              .map(
                (row) =>
                  `<li class="is-${row.tone}"><span>${escapeHtml(row.label)}</span><span>${escapeHtml(row.change)}</span><em>${escapeHtml(row.delta)}</em></li>`,
              )
              .join('')}</ul>`
          : ''
      }</section>`
    : '';
  const loc = focus.bag !== undefined && focus.slot !== undefined ? { bag: focus.bag, slot: focus.slot } : findHeld(state, item.id);
  const refusal = wearRefusal(state, item);
  const ask = focus.source === 'shop' ? shopAsk(state, api, item.id) : null;
  const actions = [
    wearing && focus.equipSlot ? `<button type="button" data-action="unequip" data-equip-slot="${focus.equipSlot}">Unequip</button>` : '',
    focus.source === 'bag' && item.slot && loc && !refusal ? `<button type="button" data-action="equip" data-bag="${loc.bag}" data-slot="${loc.slot}">Equip</button>` : '',
    focus.source === 'bag' && item.kind === 'consumable' && loc ? `<button type="button" data-action="use" data-bag="${loc.bag}" data-slot="${loc.slot}">Use</button>` : '',
    ask !== null ? `<button type="button" data-action="buy" data-item="${item.id}">Buy ${formatCoin(ask, api.content.economy)}</button>` : '',
  ].join('');
  return `<article class="item-card gear-inspect">
    <header>${iconHtml(item.id)}<div><h3>${escapeHtml(view.name)}</h3><p class="inspect-kicker">${escapeHtml(view.kicker)}</p></div>
      <button type="button" class="inspect-x" data-action="clear-inspect" aria-label="Close item details"><span aria-hidden="true">×</span></button></header>
    <p class="equip-flag ${flag}" role="status">${escapeHtml(view.banner)}</p>
    <div class="row-actions inspect-actions">${actions}</div>
    <p>${escapeHtml(view.blurb)}</p>
    <dl class="inspect-grid">${lines}</dl>
    ${teach}${heal}
    ${compare}
  </article>`;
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
  return `<article class="quest-card${progress.stage === 'done' ? ' is-done' : ' is-active'}" data-quest="${escapeHtml(quest.id)}">
    <header><h3>${escapeHtml(quest.name)}</h3><p>${progress.stage === 'done' ? 'Completed' : 'Active'}</p></header>
    <p><strong>Giver.</strong> ${escapeHtml(quest.giver)}</p>
    <p>${escapeHtml(quest.description)}</p>
    <p><strong>Objective.</strong> ${escapeHtml(quest.objective)} — ${shown}/${quest.need}</p>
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
  return windowHtml('Quest Journal', 'Active quests first. Completed quests stay tucked until you open them.', body);
}

function packHtml(state: GameState, api: GameApi, selling: boolean): string {
  return windowHtml('Pack', `${api.content.items[state.equipment.primary ?? '']?.name ?? 'Empty hands'} · ${formatCoin(state.copper, api.content.economy)}`, bagRows(state, api, selling, null));
}

function bagRows(state: GameState, api: GameApi, selling: boolean, focus: PanelFocus): string {
  const rows: string[] = [];
  state.bags.forEach((bag, bagIndex) => {
    if (!bag) return;
    const bagItem = api.content.items[bag.itemId];
    const empty = bag.slots.every((slot) => !slot);
    if (selling && empty && bagItem) {
      rows.push(`<li><span><strong>${escapeHtml(bagItem.name)}</strong><small>Empty bag</small></span><span class="row-actions"><button type="button" data-action="sell-bag" data-holder="${bagIndex}">Sell ${formatCoin(bagItem.value, api.content.economy)}</button></span></li>`);
    }
    bag.slots.forEach((stack, slot) => {
      if (!stack) return;
      const item = api.content.items[stack.itemId];
      if (!item) return;
      const total = countItem(state, item.id);
      const shown = chosenSellQty(bagIndex, slot, total);
      const buttons = [
        item.kind === 'consumable' ? `<button type="button" data-action="use" data-bag="${bagIndex}" data-slot="${slot}">Use</button>` : '',
        item.kind === 'weapon' || item.kind === 'armor' ? `<button type="button" data-action="equip" data-bag="${bagIndex}" data-slot="${slot}">Equip</button>` : '',
        selling
          ? `<span class="qty-ctl"><span class="qty-label">Qty</span><button type="button" data-action="qty" data-dir="-1" data-bag="${bagIndex}" data-slot="${slot}" aria-label="Fewer">−</button><input class="qty-input" type="number" inputmode="numeric" min="1" max="${total}" value="${shown}" data-bag="${bagIndex}" data-slot="${slot}" data-unit="${item.value}" aria-label="Qty"><button type="button" data-action="qty" data-dir="1" data-bag="${bagIndex}" data-slot="${slot}" aria-label="More">+</button></span><button type="button" data-action="sell" data-bag="${bagIndex}" data-slot="${slot}">Sell ${formatCoin(item.value * shown, api.content.economy)}</button>`
          : '',
      ].join('');
      const selected = Boolean(focus && 'itemId' in focus && focus.source === 'bag' && focus.bag === bagIndex && focus.slot === slot);
      rows.push(`<li class="${selected ? 'is-on' : ''}" data-inspect="${item.id}" data-source="bag" data-bag="${bagIndex}" data-slot="${slot}"><button type="button" class="inspect-name" data-action="inspect" data-item="${item.id}" data-inspect="${item.id}" data-source="bag" data-bag="${bagIndex}" data-slot="${slot}" aria-pressed="${selected ? 'true' : 'false'}" aria-label="Inspect ${escapeHtml(item.name)}">${iconHtml(item.id)}<span><strong>${escapeHtml(item.name)} ×${stack.qty}</strong><small>${escapeHtml(gearHint(item))}</small></span></button><span class="row-actions">${buttons}</span></li>`);
    });
  });
  if (!rows.length) return `<p class="empty">Nothing in the bags.</p>`;
  return `<ul class="trade">${rows.join('')}</ul>`;
}

function paintCharts(panel: HTMLElement, state: GameState, api: GameApi): void {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  for (const canvas of panel.querySelectorAll<HTMLCanvasElement>('canvas[data-chart]')) {
    const chart = api.content.maps[canvas.dataset.chart ?? ''];
    const zone = chart ? api.zones[chart.zone] : undefined;
    if (!chart || !zone) continue;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    const scale = Math.max(1, Math.min(4, Math.floor(280 / Math.max(chart.w, 1))));
    canvas.width = chart.w * scale;
    canvas.height = chart.h * scale;
    for (let ty = 0; ty < chart.h; ty++) {
      for (let tx = 0; tx < chart.w; tx++) {
        const gx = chart.x + tx;
        const gy = chart.y + ty;
        const id = gx >= 0 && gy >= 0 && gx < zone.width && gy < zone.height ? zone.ground[gy * zone.width + gx] : 0;
        ctx.fillStyle = tileColor(id);
        ctx.fillRect(tx * scale, ty * scale, scale, scale);
      }
    }
    if (!player || state.zoneId !== chart.zone) continue;
    const here = tileOf(zone, player.x, player.y);
    if (here.tx < chart.x || here.ty < chart.y || here.tx >= chart.x + chart.w || here.ty >= chart.y + chart.h) continue;
    const px = (here.tx - chart.x) * scale + scale / 2;
    const py = (here.ty - chart.y) * scale + scale / 2;
    const arm = Math.max(3, scale + 1);
    ctx.fillStyle = '#1c1418';
    ctx.fillRect(px - 1, py - arm - 1, 3, arm * 2 + 3);
    ctx.fillRect(px - arm - 1, py - 1, arm * 2 + 3, 3);
    ctx.fillStyle = '#ff3355';
    ctx.fillRect(px, py - arm, 1, arm * 2 + 1);
    ctx.fillRect(px - arm, py, arm * 2 + 1, 1);
  }
}

function mapsHtml(state: GameState, api: GameApi): string {
  if (!state.charts.length) {
    return windowHtml(
      'Maps',
      '',
      '<p class="speech">You have no charts. Sefa Chart, in the Frosthearth Inn, sells Hoffender, the near roads, and the bay. Nils Reed, north of the gate, sells the deep wilds. Kara Holm, at Hearthpass in Frostfang Reach, sells the highlands. None of them sells every map.</p>',
    );
  }
  const cards = state.charts
    .map((id) => {
      const chart = api.content.maps[id];
      if (!chart) return '';
      return `<article class="quest-card map-card" data-map="${chart.id}">
        <header><h3>${escapeHtml(chart.name)}</h3></header>
        <canvas class="map-canvas" data-chart="${chart.id}" width="160" height="120" aria-label="${escapeHtml(chart.name)}"></canvas>
        <p>${escapeHtml(chart.blurb)}</p>
      </article>`;
    })
    .join('');
  return windowHtml('Maps', `${state.charts.length} chart${state.charts.length === 1 ? '' : 's'}`, cards);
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
    }, 460);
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
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-drop]');
    if (!hit) return;
    if (current.kind === 'bag' && hit.dataset.drop === 'bag') {
      pushIntent({ type: 'moveBag', from: current.bag, to: Number(hit.dataset.holder) });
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

function inspectHtml(state: GameState): string {
  return windowHtml(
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

function helpHtml(state: GameState, api: GameApi): string {
  const caster = state.maxMana > 0;
  const spells = (api.content.classes[state.classId]?.abilities ?? [])
    .map((id) => api.content.abilities[id])
    .filter((ability) => ability?.blurb)
    .map((ability) => `<li>${escapeHtml(ability!.name)}. ${escapeHtml(ability!.blurb!)}</li>`)
    .join('');
  const body = `<ul class="help-list">
      <li>Stick or D-pad walks. Tap the ground walks only when Tap to move is on. Rivers, lakes, and the shallows can be swum, slower than walking. You cannot sit or fight there. Deep water and the edge of the map stay closed, so a ferry is still the way across the sea. Settings swaps Stick and D-pad, and holds Tap to move, Auto-move to target, and the layout lock. Audio has a mute switch and sliders for master, effects, and ambience. Those stay on this device. WASD works on a keyboard. Pinch the map, or use the mouse wheel, to zoom. The zoom you choose stays when you go indoors, change zones, or reopen the app.</li>
      <li>Tap a wolf to mark it, then ATK. The target window sits under your health. Swings land on their own timer. Sit rests you. A companion mends out of a fight, and faster while you sit. Walking, swinging, casting, or being hit stands you up.</li>
      ${caster ? spells : '<li>Kick is immediate, then it needs a breath.</li>'}
      <li>Interact talks to a person. On a sign it opens the writing. The pack icon opens bags and worn gear. The globe opens maps you have bought. Journal lists active quests in an open section and completed quests in a closed one. Those sections stay as you left them. Abandon drops an active quest, and the one who gave it will offer it again.</li>
      <li>The action bar holds five abilities. You start with your level 1 spells and drills already learned. Anything past level 1 is bought from your guild trainer. Hold a slot to read it. Spells, or Abilities for a melee hero, lists everything you know. Tap one, then a slot, to place it. On a larger screen you can drag. Clear empties a slot. The bar is saved with the hero. A bow shows SHOT instead of ATK and looses an arrow. A wolf, an ember, or a charmed foe uses one window: Attack, Back Off, Follow, Guard, Sit, and Hold. Attack sends it at your target once. It stops when that foe falls, or when you press Back Off, and it does not pick the next one. Follow and Guard step in only when you attack, or when something attacks you or the pet. Hold will not. Sit rests it. Dismiss sends a wolf or ember away, and Call brings it back.</li>
      <li>Settings holds the hotbar style, ability names, the layout lock, and Fill the screen. Phones start on the thumb arc until you pick Stone &amp; iron or Thumb arc. Fill is on until you turn it off, so a wide screen has no black side bars. Turning it off brings the letterbox back. On a larger screen Fill also enters full screen when the browser allows it. The layout lock is on while you play, so nothing slides under your thumb. The padlock at the top corner unlocks it if Menu is covered, and Reset sits under that padlock while the layout is unlocked. Unlock it and the windows grow an outline, a handle, and a corner. Drag to move, right up to the screen edge. Drag the corner to resize. Every window has a close mark in the top corner. The choice is remembered on this device.</li>
      <li>You wake where your people start. The road from there climbs, zone by zone, to level 50. Saltmere and Eldenmoor each keep a ferry to Sunder Landing, on Vescara. Harbor masters, dock hands, and the pier signs charter other coastal boats for coin. A crossing plays for a few seconds, and a tap brings you ashore. The Dread March and Morzul are walked, not sailed. Zasar is the Zasarizian circle. Fall in combat and you wake at your bind. Spells and drills are bought, and they say the level they ask.</li>
    </ul>
    <button type="button" data-action="reload">Return to the title</button>`;
  return windowHtml('How to move', '', body);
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
  const presets = UI_PRESETS.map((preset) => `<button type="button" data-action="ui-preset" data-value="${preset.id}" aria-pressed="${prefs.mode === 'custom' && prefs.preset === preset.id ? 'true' : 'false'}">${preset.name}</button>`).join('');
  const windows = ['vitals', 'target', 'hotbar-a', 'log', 'dps', 'menu', 'book', 'settings', 'pack', 'journal']
    .map((id) => `<option value="${id}">${id}</option>`)
    .join('');
  const aaOff = state.autoAttackOffOnKill;
  const dpsOn = dpsEnabled();
  return windowHtml(
    'Settings',
    'Colors travel with this hero. Layout and audio stay on this device.',
    `<section class="settings-group">
      <h3>Controls &amp; Combat</h3>
      <div class="settings">
        <button type="button" data-action="set-move" data-value="stick" aria-pressed="${move === 'stick' ? 'true' : 'false'}">Stick</button>
        <button type="button" data-action="set-move" data-value="dpad" aria-pressed="${move === 'dpad' ? 'true' : 'false'}">D-pad</button>
        <button type="button" data-action="toggle-tap-move" aria-pressed="${state.tapToMove ? 'true' : 'false'}">Tap to move</button>
        <button type="button" data-action="toggle-auto-move" aria-pressed="${state.autoMoveTarget ? 'true' : 'false'}">Auto-move to target</button>
        <button type="button" data-action="toggle-aa-kill" aria-pressed="${aaOff ? 'true' : 'false'}">Auto-attack off on kill</button>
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
      </div>
    </section>
    <section class="settings-group">
      <h3>Display</h3>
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
    </section>
    <section class="settings-group">
      <h3>Theme &amp; Colors</h3>
      <div class="settings">
        ${presets}
        <button type="button" data-action="ui-race" aria-pressed="${prefs.mode === 'race' ? 'true' : 'false'}">Reset to race default (${raceDefault})</button>
      </div>
      <label class="slider">Accent <input type="color" value="${prefs.accent || '#e6c15a'}" data-ui="accent"></label>
      <label class="slider">Window color <input type="color" value="${prefs.window || '#2a211c'}" data-ui="window"></label>
    </section>
    <p class="empty">Unlock layout to drag and resize. Reset layout puts every window back. The padlock at the top corner does the same if Menu is covered. Fill the screen is on until you turn it off. Text stays dark on a light window and light on a dark one. Tap to move and Auto-move to target stay off until you turn them on, and that choice stays on this device. Auto-attack off on kill is on until you turn it off. The DPS meter starts hidden.</p>`,
  );
}

function audioSlider(label: string, bus: 'master' | 'sfx' | 'ambience', value: number): string {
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
