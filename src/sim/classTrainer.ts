import type { ContentDb, GameState } from './types';

/** The classes this hero is right now. An optional classes list follows a multi-class save. */
export function activeClassIds(state: Pick<GameState, 'classId'> & { classes?: readonly string[] }): string[] {
  const ids: string[] = [];
  const push = (id: string) => {
    if (id && !ids.includes(id)) ids.push(id);
  };
  push(state.classId);
  if (Array.isArray(state.classes)) {
    for (const id of state.classes) if (typeof id === 'string') push(id);
  }
  return ids;
}

/**
 * Classes this NPC trains. A title such as "cleric trainer" wins.
 * A trainer whose title is not a class name, such as "mercenary trainer",
 * trains the class of the drills they sell.
 */
export function classTrainerIds(content: ContentDb, npc: { id: string; title: string }): string[] {
  const title = npc.title.trim().toLowerCase();
  if (!title.endsWith('trainer')) return [];
  for (const cls of Object.values(content.classes)) {
    const name = cls.name.toLowerCase();
    const id = cls.id.replaceAll('_', ' ');
    if (title === `${name} trainer` || title === `${id} trainer`) return [cls.id];
  }
  const vendor = content.merchant.vendors.find((entry) => entry.npcId === npc.id);
  const taught: string[] = [];
  for (const row of vendor?.stock ?? []) {
    const item = content.items[row.itemId];
    if (!item?.teaches) continue;
    const classId = content.abilities[item.teaches]?.classId;
    if (classId && !taught.includes(classId)) taught.push(classId);
  }
  return taught;
}

/** A line when this trainer will not speak to these classes. Null when they will, or when they are not a class trainer. */
export function trainerRefusal(content: ContentDb, npc: { id: string; name: string; title: string }, classIds: readonly string[]): string | null {
  const trained = classTrainerIds(content, npc);
  if (!trained.length) return null;
  if (trained.some((id) => classIds.includes(id))) return null;
  const who = trained
    .map((id) => content.classes[id]?.name ?? id)
    .map((name) => (name.endsWith('s') ? name : `${name}s`))
    .join(' and ');
  return `${npc.name} trains ${who} only.`;
}
