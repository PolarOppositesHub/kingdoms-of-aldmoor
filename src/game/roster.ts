import { defaultCharacterName, validateCharacterName, type NameVerdict } from '../sim/names';
import { migrateSave, type CharacterSave } from '../sim/save';

export const MAX_SLOTS = 8;

export interface RosterSlot {
  id: string;
  save: CharacterSave;
}

export interface RosterFile {
  activeId: string | null;
  slots: RosterSlot[];
}

export function newSlotId(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function slotFrom(raw: unknown): RosterSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Partial<RosterSlot>;
  if (!row.id || typeof row.id !== 'string') return null;
  const save = migrateSave(row.save);
  if (!save) return null;
  return { id: row.id, save };
}

/** Fill missing, rejected, or duplicate names. A typed name that still passes is kept. */
export function assignNames(slots: RosterSlot[]): void {
  const taken: string[] = [];
  for (const slot of slots) {
    const verdict = slot.save.name ? validateCharacterName(slot.save.name, taken) : null;
    if (verdict?.ok) {
      slot.save.name = verdict.name;
      taken.push(verdict.name);
      continue;
    }
    const generated = defaultCharacterName(slot.save.raceId, slot.save.classId, taken);
    slot.save.name = generated;
    taken.push(generated);
  }
}

/** Turn a stored roster, or the old single-character save, into the slot file. */
export function buildRoster(rosterRaw: unknown, legacyRaw: unknown): RosterFile {
  if (rosterRaw && typeof rosterRaw === 'object') {
    const file = rosterRaw as Partial<RosterFile>;
    const slots = Array.isArray(file.slots) ? file.slots.map(slotFrom).filter((slot): slot is RosterSlot => slot !== null).slice(0, MAX_SLOTS) : [];
    if (slots.length || Array.isArray(file.slots)) {
      const activeId = typeof file.activeId === 'string' && slots.some((slot) => slot.id === file.activeId) ? file.activeId : slots[0]?.id ?? null;
      assignNames(slots);
      return { activeId, slots };
    }
  }
  const legacy = migrateSave(legacyRaw);
  if (!legacy) return { activeId: null, slots: [] };
  const id = 'migrated';
  const slots = [{ id, save: legacy }];
  assignNames(slots);
  return { activeId: id, slots };
}

export function renameInRoster(file: RosterFile, id: string, raw: string): (NameVerdict & { ok: true; file: RosterFile }) | { ok: false; error: string } {
  const slots = file.slots.map((slot) => ({ id: slot.id, save: { ...slot.save } }));
  const slot = slots.find((entry) => entry.id === id);
  if (!slot) return { ok: false, error: 'That hero is not on this device.' };
  const taken = slots.filter((entry) => entry.id !== id).map((entry) => entry.save.name);
  const verdict = validateCharacterName(raw, taken);
  if (!verdict.ok) return verdict;
  slot.save.name = verdict.name;
  return { ok: true, name: verdict.name, file: { activeId: file.activeId, slots } };
}
