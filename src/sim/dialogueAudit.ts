import type { DialogueChoice, DialogueNode } from './types';

/** Nodes the game can open directly, besides start and outsider. */
export const QUEST_ENTRY_NODES: Record<string, readonly string[]> = {
  durgan: ['slate_active', 'slate_ready', 'done'],
  sella: ['wolves_active', 'wolves_ready', 'after_wolves', 'kragg_active', 'kragg_ready', 'done'],
  brynn: [
    'ash_active', 'ash_ready', 'after_ash', 'korrag_active', 'korrag_ready', 'after_korrag',
    'skreeva_active', 'skreeva_ready', 'after_skreeva', 'elder_active', 'elder_ready', 'done',
  ],
  eirik: ['active', 'done'],
  ivar: ['busy'],
  sigrun: [
    'teeth_active', 'after_teeth', 'scout_active', 'scout_ready', 'after_scout',
    'cairns_active', 'after_cairns', 'rime_active', 'rime_ready', 'after_rime', 'road_active', 'done',
  ],
  brand: ['quest'],
  yrsa: ['reward', 'after'],
  kara: [
    'road_ready', 'wolves_active', 'wolves_ready', 'after_wolves', 'scouts_active', 'scouts_ready',
    'after_scouts', 'toll_active', 'toll_ready', 'after_toll', 'after_tarn', 'skarn_active', 'skarn_ready',
    'after_skarn', 'fang_active', 'fang_ready', 'after_fang', 'mouth_active', 'after_mouth', 'vault_ready', 'done',
  ],
  orm: ['offer', 'tarn_active', 'tarn_ready', 'after'],
  vaela: ['hart_active', 'hart_ready', 'done'],
  sylven: ['wolves_active', 'wolves_ready', 'after_wolves', 'puck_active', 'puck_ready', 'done'],
  edric: ['marrow_active', 'marrow_ready', 'done'],
  oswin: ['wolves_active', 'wolves_ready', 'after_wolves', 'rusk_active', 'rusk_ready', 'done'],
  grukka: ['wolves_active', 'wolves_ready', 'after_wolves', 'brug_active', 'brug_ready', 'done'],
  skaal: ['drakes_active', 'drakes_ready', 'after_drakes', 'maw_active', 'maw_ready', 'done'],
  odda: ['boars_active', 'boars_ready', 'after_boars', 'hask_active', 'hask_ready', 'done'],
  osric: ['road_active', 'road_ready', 'after_road', 'malrek_active', 'malrek_ready', 'done'],
  sere: ['wolves_active', 'wolves_ready', 'after_wolves', 'lark_active', 'lark_ready', 'done'],
  halden: ['hart_active', 'hart_ready', 'done'],
  anwen: ['mouth_active', 'mouth_ready', 'offer_gallery', 'gallery_active', 'gallery_ready', 'offer_vault', 'vault_active', 'after'],
  aldric: ['hares_active', 'hares_ready', 'after_hares', 'wolves_active', 'wolves_ready', 'done'],
};

const GOODBYE_LABEL = /^(fair road|farewell|good-?bye|another time|i will remember|i'll remember(?: that)?|safe travels|until next time|be well|walk on|good road|fare thee well)\.?$/i;

const LEAVE = new Set(['close', 'merchant', 'acceptQuest', 'turnIn', 'bind', 'sellAll']);

export function isGoodbyeLabel(label: string): boolean {
  return GOODBYE_LABEL.test(label.trim());
}

/** A line that is itself the farewell, so a single goodbye reply is allowed. */
export function isGoodbyeLine(text: string): boolean {
  return /^(farewell|fair road|goodbye|safe travels)[.!]?$/i.test(text.trim());
}

export function isGoodbyeReply(choice: DialogueChoice): boolean {
  return isGoodbyeLabel(choice.label) && (choice.action === 'close' || !choice.next);
}

export function entryNodes(id: string, tree: Record<string, DialogueNode>): string[] {
  const roots = new Set<string>();
  if (tree.start) roots.add('start');
  if (tree.outsider) roots.add('outsider');
  for (const nodeId of QUEST_ENTRY_NODES[id] ?? []) {
    if (tree[nodeId]) roots.add(nodeId);
  }
  return [...roots];
}

function leavesConversation(choice: DialogueChoice): boolean {
  if (!choice.next) return true;
  return Boolean(choice.action && LEAVE.has(choice.action));
}

export interface DialogueProblem {
  tree: string;
  node: string;
  kind: 'goodbye-only' | 'unreachable' | 'dead-end' | 'missing-next';
  detail: string;
}

export function auditDialogue(id: string, tree: Record<string, DialogueNode>): DialogueProblem[] {
  const problems: DialogueProblem[] = [];
  const roots = entryNodes(id, tree);
  if (roots.length === 0) {
    problems.push({ tree: id, node: '(none)', kind: 'dead-end', detail: 'no entry node' });
    return problems;
  }

  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const nodeId = queue.pop()!;
    if (seen.has(nodeId)) continue;
    const node = tree[nodeId];
    if (!node) {
      problems.push({ tree: id, node: nodeId, kind: 'missing-next', detail: 'entry node is missing' });
      continue;
    }
    seen.add(nodeId);
    for (const choice of node.choices) {
      if (choice.next) {
        if (!tree[choice.next]) {
          problems.push({ tree: id, node: nodeId, kind: 'missing-next', detail: `missing ${choice.next}` });
        } else queue.push(choice.next);
      }
    }
  }

  for (const nodeId of Object.keys(tree)) {
    if (!seen.has(nodeId)) {
      problems.push({ tree: id, node: nodeId, kind: 'unreachable', detail: 'not reached from an entry' });
    }
  }

  const canLeave = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const nodeId of seen) {
      if (canLeave.has(nodeId)) continue;
      const node = tree[nodeId];
      const ok = node.choices.some((choice) => {
        if (leavesConversation(choice)) return true;
        return Boolean(choice.next && canLeave.has(choice.next));
      });
      if (ok) {
        canLeave.add(nodeId);
        changed = true;
      }
    }
  }

  for (const nodeId of seen) {
    const node = tree[nodeId];
    if (node.choices.length === 0 || !canLeave.has(nodeId)) {
      problems.push({ tree: id, node: nodeId, kind: 'dead-end', detail: 'no way to leave the conversation' });
    }
    const stuck = node.choices.length > 0 && node.choices.every(isGoodbyeReply) && !isGoodbyeLine(node.text);
    if (stuck) {
      problems.push({
        tree: id,
        node: nodeId,
        kind: 'goodbye-only',
        detail: node.choices.map((choice) => choice.label).join(' | '),
      });
    }
  }

  return problems;
}
