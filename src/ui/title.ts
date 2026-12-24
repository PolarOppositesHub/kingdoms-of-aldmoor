import type { GameApi } from '../game/api';
import { canCreate, cancelNewSlot, deleteSlot, listSlots, loadRoster, renameSlot, selectSlot } from '../game/storage';
import { validateCharacterName } from '../sim/names';
import type { CharacterSave } from '../sim/save';
import { bodySprite, gearRowForSex, raceGearRow, raceScale } from '../sim/appearance';
import { setButtonLabel } from './fitButtons';
import { obsidianUi, applyTheme } from './theme';
import { FILL_KEY, fillFromStored } from './fill';
import { SHOW_BUILD_KEY, readPlayToggle, writePlayToggle } from '../game/playSettings';
import { BUILD_LABEL } from '../game/buildId';
import { latestPatchNote } from '../content/patchNotes';
import { syncBuildChip } from './buildChip';
import { paintUpdateNotes, toggleNoteFold } from './updateNotes';
import atlas from '../assets/atlas.json';
import portraitUrl from '../assets/portrait.png?url';
import { paintRosterScene } from './rosterScene';

const STATS = ['str', 'sta', 'agi', 'dex', 'wis', 'int', 'cha'] as const;
const KIT: Record<string, string[]> = {
  warrior: ['chest_plate', 'weapon_axe'],
  shaman: ['chest_fur', 'weapon_staff'],
  rogue: ['chest_leather', 'weapon_blade'],
  berserker: ['chest_leather', 'weapon_axe'],
  warden: ['chest_cloth', 'hands_wrap'],
  wizard: ['chest_cloth', 'weapon_staff'],
  cleric: ['chest_plate', 'weapon_staff'],
  enchanter: ['chest_cloth', 'weapon_staff'],
  paladin: ['chest_plate', 'weapon_blade'],
  magician: ['chest_cloth', 'weapon_staff'],
  druid: ['chest_cloth', 'weapon_staff'],
  ranger: ['chest_leather', 'weapon_bow'],
};

function layerStyle(rowName: string): string {
  const portrait = atlas.portrait;
  const rows = portrait?.rows as Record<string, number> | undefined;
  const row = rows?.[rowName] ?? 0;
  const frameW = (portrait?.frameW ?? 48) * 2;
  const frameH = (portrait?.frameH ?? 80) * 2;
  const cols = (portrait?.dirs.length ?? 1) * (portrait?.framesPerDir ?? 2);
  const sheetW = cols * frameW;
  const sheetH = Object.keys(rows ?? { x: 0 }).length * frameH;
  return `--frame-y:-${row * frameH}px;--step:${frameW}px;width:${frameW}px;height:${frameH}px;background-image:url(${portraitUrl});background-size:${sheetW}px ${sheetH}px;`;
}

function doll(save: CharacterSave): string {
  const layers = (KIT[save.classId] ?? [])
    .map((part) => `<span class="doll-layer" style="${layerStyle(raceGearRow(save.raceId, gearRowForSex(part, save.sex)))}"></span>`)
    .join('');
  return `<div class="stand"><div class="pedestal"><div class="doll-stage">
    <span class="doll-shadow"></span>
    <span class="doll-layer doll-body" style="${layerStyle(bodySprite(save.raceId, save.sex))}"></span>
    ${layers}
  </div><span class="hero-ring" aria-hidden="true"></span></div></div>`;
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function show(id: string): void {
  for (const screen of ['title-screen', 'roster-screen', 'settings-screen', 'notes-screen', 'create-screen']) {
    const node = document.getElementById(screen);
    if (node) node.hidden = screen !== id;
  }
}

export function mountTitle(api: GameApi, hooks: { play: (save: CharacterSave) => void; openCreate: () => void }): void {
  const playBtn = document.getElementById('play-btn');
  const rosterBtn = document.getElementById('roster-btn');
  const newBtn = document.getElementById('new-btn') as HTMLButtonElement | null;
  const settingsBtn = document.getElementById('title-settings-btn');
  const notesBtn = document.getElementById('title-notes-btn');
  const list = document.getElementById('roster-list');
  const preview = document.getElementById('roster-preview');
  const enter = document.getElementById('enter-world') as HTMLButtonElement | null;
  const create = document.getElementById('roster-create') as HTMLButtonElement | null;
  const remove = document.getElementById('roster-delete') as HTMLButtonElement | null;
  const rename = document.getElementById('roster-rename') as HTMLButtonElement | null;
  const renameForm = document.getElementById('rename-form');
  const renameInput = document.getElementById('rename-input') as HTMLInputElement | null;
  const renameError = document.getElementById('rename-error');
  const confirm = document.getElementById('delete-confirm');
  let selected = loadRoster().activeId;

  const paintPlay = () => {
    const slots = listSlots();
    if (playBtn instanceof HTMLButtonElement) setButtonLabel(playBtn, slots.length ? 'Continue' : 'Play');
    if (newBtn) newBtn.disabled = !canCreate();
    if (create) create.disabled = !canCreate();
  };

  const paintRoster = () => {
    const slots = listSlots();
    if (!slots.some((slot) => slot.id === selected)) selected = slots[0]?.id ?? null;
    if (list) {
      const rows = slots.map((slot, index) => {
        const race = api.content.roster.races.find((entry) => entry.id === slot.save.raceId)?.name ?? slot.save.raceId;
        const cls = api.content.classes[slot.save.classId]?.name ?? slot.save.classId;
        const zone = api.zones[slot.save.zoneId]?.townName ?? slot.save.zoneId;
        const pressed = slot.id === selected;
        const name = slot.save.name || `${race} ${cls}`;
        return `<li><button type="button" data-slot="${slot.id}" aria-pressed="${pressed ? 'true' : 'false'}">
          <span class="slot-index">${index + 1}</span>
          <span class="slot-copy"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(race)} ${escapeHtml(cls)} · Lv ${slot.save.level} · ${escapeHtml(zone)}</small></span>
        </button></li>`;
      });
      list.innerHTML = rows.join('');
    }
    const slot = slots.find((entry) => entry.id === selected);
    if (preview) {
      if (!slot) {
        preview.innerHTML = '<p class="empty">No hero stands here yet.</p>';
      } else {
        const race = api.content.roster.races.find((entry) => entry.id === slot.save.raceId)?.name ?? slot.save.raceId;
        const cls = api.content.classes[slot.save.classId]?.name ?? slot.save.classId;
        const zone = api.zones[slot.save.zoneId]?.townName ?? slot.save.zoneId;
        const stats = STATS.map((key) => `<li><span>${key.toUpperCase()}</span><strong>${slot.save.baseStats[key]}</strong></li>`).join('');
        const gear = (['head', 'chest', 'hands', 'legs', 'feet', 'primary', 'secondary'] as const)
          .map((id) => slot.save.equipment[id])
          .filter((id): id is string => Boolean(id))
          .map((id) => api.content.items[id]?.name ?? id);
        const name = slot.save.name || `${race} ${cls}`;
        preview.innerHTML = `${doll(slot.save)}
          <div class="preview-copy stage-caption">
            <h2>${escapeHtml(name)}</h2>
            <p class="cap-race">${escapeHtml(race)} ${escapeHtml(cls)}</p>
            <p class="cap-level">Level ${slot.save.level}</p>
            <p class="cap-place">${escapeHtml(zone)}</p>
          </div>`;
        const scene = document.getElementById('roster-scene');
        if (scene instanceof HTMLCanvasElement) paintRosterScene(scene, { raceId: slot.save.raceId, classId: slot.save.classId });
        const sheet = document.getElementById('roster-sheet-body');
        if (sheet) {
          sheet.innerHTML = `<h2>${escapeHtml(name)}</h2><ul class="preview-stats">${stats}</ul><ul class="preview-gear">${gear.length ? gear.map((entry) => `<li>${escapeHtml(entry)}</li>`).join('') : '<li>Traveling light</li>'}</ul>`;
        }
      }
    }
    if (enter) enter.disabled = !slot;
    if (remove) remove.disabled = !slot;
    if (rename) rename.disabled = !slot;
    list?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    if (confirm) confirm.hidden = true;
    if (renameForm) renameForm.hidden = true;
    paintPlay();
  };

  const paintTitleBuild = () => {
    const line = document.getElementById('title-build-line');
    if (!line) return;
    const latest = latestPatchNote();
    line.textContent = BUILD_LABEL.startsWith(latest.version) ? BUILD_LABEL : `${latest.version} · ${BUILD_LABEL}`;
  };

  const paintNotes = () => {
    const screen = document.getElementById('notes-screen');
    if (screen) paintUpdateNotes(screen, undefined, BUILD_LABEL);
    const scroll = document.getElementById('notes-scroll');
    if (scroll) scroll.scrollTop = 0;
  };

  const paintSettings = () => {
    const move = document.querySelector<HTMLButtonElement>('[data-title-move="stick"]');
    const dpad = document.querySelector<HTMLButtonElement>('[data-title-move="dpad"]');
    const fill = document.getElementById('title-fill');
    const sound = document.getElementById('title-sound');
    let stored = 'stick';
    let filled = true;
    try {
      stored = localStorage.getItem('aldmoor-move') === 'dpad' ? 'dpad' : 'stick';
      filled = fillFromStored(localStorage.getItem(FILL_KEY));
    } catch {
      stored = 'stick';
      filled = true;
    }
    move?.setAttribute('aria-pressed', stored === 'stick' ? 'true' : 'false');
    dpad?.setAttribute('aria-pressed', stored === 'dpad' ? 'true' : 'false');
    fill?.setAttribute('aria-pressed', filled ? 'true' : 'false');
    sound?.setAttribute('aria-pressed', api.audio.muted ? 'true' : 'false');
    if (sound instanceof HTMLButtonElement) setButtonLabel(sound, api.audio.muted ? 'Sound off' : 'Sound on');
    const build = document.getElementById('title-build');
    if (build) build.textContent = BUILD_LABEL;
    const showBuild = document.getElementById('title-show-build');
    showBuild?.setAttribute('aria-pressed', readPlayToggle(SHOW_BUILD_KEY) ? 'true' : 'false');
    syncBuildChip();
    const prefs = api.audio.prefs;
    for (const bus of ['master', 'sfx', 'ambience', 'music'] as const) {
      const input = document.querySelector<HTMLInputElement>(`#title-audio [data-audio="${bus}"]`);
      const readout = document.querySelector<HTMLElement>(`#title-audio [data-audio-readout="${bus}"]`);
      const pct = Math.round(prefs[bus] * 100);
      if (input && document.activeElement !== input) input.value = String(pct);
      if (readout) readout.textContent = `${pct}%`;
    }
  };

  const title = () => {
    cancelNewSlot();
    applyTheme(obsidianUi(), 'barbarian');
    show('title-screen');
    paintPlay();
    paintTitleBuild();
  };

  playBtn?.addEventListener('click', () => {
    const file = loadRoster();
    const slot = file.slots.find((entry) => entry.id === file.activeId) ?? file.slots[0];
    if (!slot) {
      hooks.openCreate();
      show('create-screen');
      return;
    }
    selectSlot(slot.id);
    hooks.play(slot.save);
  });
  rosterBtn?.addEventListener('click', () => {
    paintRoster();
    show('roster-screen');
    requestAnimationFrame(() => {
      const scene = document.getElementById('roster-scene');
      const slot = listSlots().find((entry) => entry.id === selected);
      if (scene instanceof HTMLCanvasElement) paintRosterScene(scene, slot ? { raceId: slot.save.raceId, classId: slot.save.classId } : null);
    });
  });
  newBtn?.addEventListener('click', () => {
    if (!canCreate()) return;
    hooks.openCreate();
    show('create-screen');
  });
  settingsBtn?.addEventListener('click', () => {
    paintSettings();
    show('settings-screen');
  });
  notesBtn?.addEventListener('click', () => {
    paintNotes();
    show('notes-screen');
  });
  const stepHero = (dir: number) => {
    const slots = listSlots();
    if (!slots.length) return;
    const index = Math.max(0, slots.findIndex((slot) => slot.id === selected));
    const next = slots[(index + dir + slots.length) % slots.length];
    if (!next) return;
    selected = next.id;
    selectSlot(next.id);
    paintRoster();
  };
  document.getElementById('roster-prev')?.addEventListener('click', () => stepHero(-1));
  document.getElementById('roster-next')?.addEventListener('click', () => stepHero(1));
  document.getElementById('roster-details')?.addEventListener('click', () => {
    const sheet = document.getElementById('roster-sheet');
    if (sheet) sheet.hidden = false;
  });
  document.getElementById('roster-sheet-close')?.addEventListener('click', () => {
    const sheet = document.getElementById('roster-sheet');
    if (sheet) sheet.hidden = true;
  });
  const stage = document.getElementById('roster-stage');
  let swipeX = 0;
  stage?.addEventListener('pointerdown', (event) => {
    swipeX = event.clientX;
  });
  stage?.addEventListener('pointerup', (event) => {
    const dx = event.clientX - swipeX;
    if (Math.abs(dx) < 36) return;
    stepHero(dx < 0 ? 1 : -1);
  });
  window.addEventListener('resize', () => {
    const screen = document.getElementById('roster-screen');
    const scene = document.getElementById('roster-scene');
    if (!screen || screen.hidden || !(scene instanceof HTMLCanvasElement)) return;
    const slot = listSlots().find((entry) => entry.id === selected);
    paintRosterScene(scene, slot ? { raceId: slot.save.raceId, classId: slot.save.classId } : null);
  });
  document.getElementById('roster-back')?.addEventListener('click', title);
  document.getElementById('settings-back')?.addEventListener('click', title);
  document.getElementById('notes-back')?.addEventListener('click', title);
  document.getElementById('create-back')?.addEventListener('click', title);
  document.getElementById('notes-list')?.addEventListener('click', (event) => {
    toggleNoteFold(event.target);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const notes = document.getElementById('notes-screen');
    if (!notes || notes.hidden) return;
    event.preventDefault();
    title();
  });
  list?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const id = button?.dataset.slot;
    if (id === 'new') {
      if (!canCreate()) return;
      hooks.openCreate();
      show('create-screen');
      return;
    }
    if (!id) return;
    selected = id;
    selectSlot(id);
    paintRoster();
  });
  enter?.addEventListener('click', () => {
    if (!selected) return;
    const slot = listSlots().find((entry) => entry.id === selected);
    if (!slot) return;
    selectSlot(slot.id);
    hooks.play(slot.save);
  });
  create?.addEventListener('click', () => {
    if (!canCreate()) return;
    hooks.openCreate();
    show('create-screen');
  });
  const showRenameError = (message: string) => {
    if (!renameError) return;
    renameError.hidden = !message;
    renameError.textContent = message;
  };
  rename?.addEventListener('click', () => {
    const slot = listSlots().find((entry) => entry.id === selected);
    if (!slot || !renameForm || !renameInput) return;
    if (confirm) confirm.hidden = true;
    renameInput.value = slot.save.name;
    const others = listSlots().filter((entry) => entry.id !== slot.id).map((entry) => entry.save.name);
    const verdict = validateCharacterName(slot.save.name, others);
    showRenameError(verdict.ok ? '' : 'This stand-in can be replaced. Use 3 to 15 letters.');
    renameForm.hidden = false;
    renameInput.focus();
    window.setTimeout(() => renameInput.scrollIntoView({ block: 'center', inline: 'nearest' }), 60);
  });
  document.getElementById('rename-cancel')?.addEventListener('click', () => {
    if (renameForm) renameForm.hidden = true;
    showRenameError('');
  });
  const commitRename = () => {
    if (!selected || !renameInput) return;
    const result = renameSlot(selected, renameInput.value);
    if (!result.ok) {
      showRenameError(result.error);
      return;
    }
    if (renameForm) renameForm.hidden = true;
    paintRoster();
  };
  document.getElementById('rename-save')?.addEventListener('click', commitRename);
  renameInput?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    commitRename();
  });
  renameInput?.addEventListener('input', () => showRenameError(''));
  remove?.addEventListener('click', () => {
    if (renameForm) renameForm.hidden = true;
    if (confirm) confirm.hidden = false;
  });
  document.getElementById('delete-no')?.addEventListener('click', () => {
    if (confirm) confirm.hidden = true;
  });
  document.getElementById('delete-yes')?.addEventListener('click', () => {
    if (!selected) return;
    deleteSlot(selected);
    selected = loadRoster().activeId;
    paintRoster();
  });
  document.getElementById('settings-screen')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest('button');
    const move = button?.dataset.titleMove;
    if (move === 'stick' || move === 'dpad') {
      try {
        localStorage.setItem('aldmoor-move', move);
      } catch {
        /* private mode */
      }
      paintSettings();
      return;
    }
    if (button?.id === 'title-fill') {
      const on = button.getAttribute('aria-pressed') !== 'true';
      try {
        localStorage.setItem(FILL_KEY, on ? '1' : '0');
      } catch {
        /* private mode */
      }
      document.documentElement.dataset.fill = on ? '1' : '0';
      window.dispatchEvent(new Event('resize'));
      paintSettings();
      return;
    }
    if (button?.id === 'title-sound') {
      api.audio.toggleMute();
      paintSettings();
      return;
    }
    if (button?.id === 'title-show-build') {
      writePlayToggle(SHOW_BUILD_KEY, !readPlayToggle(SHOW_BUILD_KEY));
      paintSettings();
    }
  });
  document.getElementById('title-audio')?.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement;
    const bus = target.dataset.audio;
    if (bus !== 'master' && bus !== 'sfx' && bus !== 'ambience' && bus !== 'music') return;
    api.audio.unlock();
    api.audio.setVolume(bus, Number(target.value) / 100);
    const readout = target.closest('.slider')?.querySelector('[data-audio-readout]');
    if (readout) readout.textContent = `${Math.round(Number(target.value))}%`;
  });
  document.getElementById('title-audio')?.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement;
    if (!target.dataset.audio) return;
    api.audio.unlock();
    api.audio.play('ui');
  });

  title();
}
