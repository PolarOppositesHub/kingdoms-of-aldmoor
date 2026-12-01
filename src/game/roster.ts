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

/** Turn a stored roster, or the old single-character save, into the slot file. */
export function buildRoster(rosterRaw: unknown, legacyRaw: unknown): RosterFile {
  if (rosterRaw && typeof rosterRaw === 'object') {
    const file = rosterRaw as Partial<RosterFile>;
    const slots = Array.isArray(file.slots) ? file.slots.map(slotFrom).filter((slot): slot is RosterSlot => slot !== null).slice(0, MAX_SLOTS) : [];
    if (slots.length || Array.isArray(file.slots)) {
      const activeId = typeof file.activeId === 'string' && slots.some((slot) => slot.id === file.activeId) ? file.activeId : slots[0]?.id ?? null;
      return { activeId, slots };
    }
  }
  const legacy = migrateSave(legacyRaw);
  if (!legacy) return { activeId: null, slots: [] };
  const id = 'migrated';
  return { activeId: id, slots: [{ id, save: legacy }] };
}
