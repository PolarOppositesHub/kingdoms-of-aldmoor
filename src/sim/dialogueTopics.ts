import type { ContentDb, DialogueChoice, DialogueNode } from './types';
import topicsJson from '../content/dialogue-topics.json';

interface FolkBeat {
  key: string;
  ask: string;
  answer: string;
}

interface ServiceBeat extends FolkBeat {
  on: string;
  back: string;
}

interface TopicFile {
  folk: Record<string, FolkBeat[]>;
  service: Record<string, ServiceBeat[]>;
}

const topics = topicsJson as TopicFile;

function leave(label: 'Fair road.' | 'Another time.'): DialogueChoice {
  return { label, action: 'close' };
}

/** Two replies that answer the greeting, plus an explicit farewell. */
export function folkDialogue(folk: { id: string; talk: string }): Record<string, DialogueNode> {
  const beats = topics.folk[folk.id];
  if (!beats || beats.length < 2) throw new Error(`missing folk lines for ${folk.id}`);
  const [first, second] = beats;
  return {
    start: {
      text: folk.talk,
      choices: [
        { label: first.ask, next: first.key },
        { label: second.ask, next: second.key },
        leave('Fair road.'),
      ],
    },
    [first.key]: {
      text: first.answer,
      choices: [
        { label: second.ask, next: second.key },
        leave('Fair road.'),
      ],
    },
    [second.key]: {
      text: second.answer,
      choices: [
        { label: first.ask, next: first.key },
        leave('Fair road.'),
      ],
    },
  };
}

export function cloneDialogue(src: ContentDb['dialogue']): ContentDb['dialogue'] {
  const out: ContentDb['dialogue'] = {};
  for (const [id, tree] of Object.entries(src)) {
    const next: Record<string, DialogueNode> = {};
    for (const [nodeId, node] of Object.entries(tree)) {
      next[nodeId] = { text: node.text, choices: node.choices.map((choice) => ({ ...choice })) };
    }
    out[id] = next;
  }
  return out;
}

/** Insert a real question ahead of the farewell. Existing trade, train, and quest buttons stay in order. */
export function applyServiceTopics(dialogue: ContentDb['dialogue']): void {
  for (const [id, beats] of Object.entries(topics.service)) {
    const tree = dialogue[id];
    if (!tree) throw new Error(`service lines for missing dialogue ${id}`);
    for (const beat of beats) {
      if (tree[beat.key]) throw new Error(`${id}.${beat.key} already exists`);
      const node = tree[beat.on];
      if (!node) throw new Error(`${id} has no ${beat.on}`);
      tree[beat.key] = {
        text: beat.answer,
        choices: [
          { label: beat.back, next: beat.on },
          leave('Another time.'),
        ],
      };
      const closeAt = node.choices.findIndex((choice) => choice.action === 'close');
      const ask: DialogueChoice = { label: beat.ask, next: beat.key };
      if (closeAt >= 0) node.choices.splice(closeAt, 0, ask);
      else node.choices.push(ask);
    }
  }
}
