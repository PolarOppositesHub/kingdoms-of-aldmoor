import { applySave, captureSave, type CharacterSave } from '../sim/save';
import { ensurePhone, resolveOffline } from '../sim/phoneLoop';
import type { ContentDb, GameState, MapData } from '../sim/types';
import { buildRoster, MAX_SLOTS, newSlotId, renameInRoster, type RosterFile, type RosterSlot } from './roster';
import type { NameVerdict } from '../sim/names';
import { setZoomSlot, writeCameraZoom } from './zoomStore';

const ROSTER_KEY = 'aldmoor-roster';
const LEGACY_KEY = 'aldmoor-save';

let making = false;

function readRaw(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persist(file: RosterFile): void {
  try {
    localStorage.setItem(ROSTER_KEY, JSON.stringify(file));
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* private mode or a full disk */
  }
}

export function loadRoster(): RosterFile {
  const hadRoster = (() => {
    try {
      return localStorage.getItem(ROSTER_KEY);
    } catch {
      return null;
    }
  })();
  const file = buildRoster(readRaw(ROSTER_KEY), readRaw(LEGACY_KEY));
  if (!hadRoster && file.slots.length) persist(file);
  return file;
}

export function listSlots(): RosterSlot[] {
  return loadRoster().slots;
}

export function readSave(): CharacterSave | null {
  const file = loadRoster();
  return file.slots.find((slot) => slot.id === file.activeId)?.save ?? file.slots[0]?.save ?? null;
}

export function selectSlot(id: string): void {
  const file = loadRoster();
  if (!file.slots.some((slot) => slot.id === id)) return;
  file.activeId = id;
  making = false;
  persist(file);
  setZoomSlot(file.activeId);
}

export function renameSlot(id: string, raw: string): NameVerdict {
  const file = loadRoster();
  const result = renameInRoster(file, id, raw);
  if (!result.ok) return result;
  persist(result.file);
  return { ok: true, name: result.name };
}

export function deleteSlot(id: string): void {
  const file = loadRoster();
  file.slots = file.slots.filter((slot) => slot.id !== id);
  if (file.activeId === id) file.activeId = file.slots[0]?.id ?? null;
  persist(file);
  setZoomSlot(file.activeId);
}

export function beginNewSlot(): void {
  making = true;
  setZoomSlot(null);
}

export function cancelNewSlot(): void {
  making = false;
  setZoomSlot(loadRoster().activeId);
}

export function canCreate(): boolean {
  return loadRoster().slots.length < MAX_SLOTS;
}

export function writeSave(state: GameState): void {
  const file = loadRoster();
  const save = captureSave(state, Date.now());
  const current = file.slots.find((slot) => slot.id === file.activeId);
  if (making || !current) {
    if (file.slots.length >= MAX_SLOTS) return;
    const id = newSlotId();
    file.slots.push({ id, save });
    file.activeId = id;
    making = false;
  } else {
    current.save = save;
  }
  persist(file);
  setZoomSlot(file.activeId);
  if (state.cameraZoom != null) writeCameraZoom(state.cameraZoom, file.activeId);
}

export function clearSave(): void {
  const file = loadRoster();
  if (!file.activeId) return;
  deleteSlot(file.activeId);
}

export function restoreSave(state: GameState, content: ContentDb, map: MapData, save: CharacterSave): string | null {
  const note = applySave(state, content, map, save);
  if (note === null) return null;
  ensurePhone(state, content, Date.now());
  const welcome = resolveOffline(state, content, Date.now(), save.savedAt || state.phone.lastSeenAt);
  if (welcome?.lines.length) {
    state.ui = { panel: 'welcome', npcId: null, nodeId: null, title: 'Welcome back', body: welcome.lines.map((line) => line.text).join(' ') };
  }
  return note;
}

export function requestPersistentStorage(): void {
  const storage = navigator.storage;
  if (!storage?.persist) return;
  void storage.persist();
}
