import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOWN_FOLK } from '../../tools/town-folk.mjs';
import { loadContent } from './content';
import { auditDialogue, isGoodbyeLabel } from './dialogueAudit';
import type { DialogueNode } from './types';

const content = loadContent();

describe('npc dialogue', () => {
  it('rejects a non-goodbye line whose only reply is a goodbye, and orphan or dead-end nodes', () => {
    const problems = Object.entries(content.dialogue).flatMap(([id, tree]) => auditDialogue(id, tree));
    expect(problems).toEqual([]);
  });

  it('gives every NPC a greeting and a way to leave', () => {
    for (const npc of Object.values(content.npcs)) {
      const tree = content.dialogue[npc.dialogue];
      expect(tree?.start?.text.length, npc.id).toBeGreaterThan(0);
      expect(tree.start.choices.length, npc.id).toBeGreaterThan(0);
      const problems = auditDialogue(npc.dialogue, tree);
      expect(problems, npc.id).toEqual([]);
    }
  });

  it('answers Pell Net instead of offering only a farewell', () => {
    const tree = content.dialogue.pell_net;
    expect(tree.start.text).toMatch(/mud flats/);
    expect(tree.start.text).toMatch(/south lane/);
    expect(tree.more).toBeUndefined();
    const labels = tree.start.choices.map((choice) => choice.label);
    expect(labels).toContain('Fair road.');
    expect(labels.filter((label) => !isGoodbyeLabel(label)).length).toBeGreaterThanOrEqual(2);
    const nets = tree.start.choices.find((choice) => /flat|net|fish/i.test(choice.label));
    expect(nets?.next).toBeTruthy();
    const answer = tree[nets!.next!];
    expect(answer.text).toMatch(/mended/i);
    expect(answer.choices.some((choice) => !isGoodbyeLabel(choice.label))).toBe(true);
    expect(answer.choices.some((choice) => choice.action === 'close')).toBe(true);
  });

  it('keeps wandering townsfolk on their own lines, not a shared bark', () => {
    for (const folk of TOWN_FOLK) {
      const tree = content.dialogue[folk.id];
      expect(tree.start.text, folk.id).toBe(folk.talk);
      const asks = tree.start.choices.filter((choice) => choice.next);
      expect(asks.length, folk.id).toBeGreaterThanOrEqual(2);
      expect(asks.length, folk.id).toBeLessThanOrEqual(3);
      for (const ask of asks) {
        expect(tree[ask.next!].text, `${folk.id} ${ask.label}`).not.toBe(folk.barks[0]);
        expect(isGoodbyeLabel(ask.label), ask.label).toBe(false);
      }
    }
  });

  it('keeps authored trade, training, bind, and quest buttons in order', () => {
    const dir = join(process.cwd(), 'src', 'content');
    for (const file of readdirSync(dir)) {
      if (!file.includes('dialogue') || !file.endsWith('.json') || file === 'dialogue-topics.json') continue;
      const authored = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, Record<string, DialogueNode>>;
      for (const [id, tree] of Object.entries(authored)) {
        const live = content.dialogue[id];
        expect(live, `${file} ${id}`).toBeTruthy();
        for (const [nodeId, node] of Object.entries(tree)) {
          const liveNode = live[nodeId];
          expect(liveNode?.text, `${id}.${nodeId}`).toBe(node.text);
          const liveMarks = liveNode.choices.map((choice) => choice.action ?? `next:${choice.next}`);
          const oldMarks = node.choices.map((choice) => choice.action ?? `next:${choice.next}`);
          let index = 0;
          for (const mark of liveMarks) {
            if (mark === oldMarks[index]) index += 1;
          }
          expect(index, `${id}.${nodeId}`).toBe(oldMarks.length);
        }
      }
    }
  });

  it('still offers every quest and every shop', () => {
    for (const quest of content.quests) {
      let accept = false;
      let turnIn = false;
      for (const tree of Object.values(content.dialogue)) {
        for (const node of Object.values(tree)) {
          for (const choice of node.choices) {
            if (choice.quest !== quest.id) continue;
            if (choice.action === 'acceptQuest') accept = true;
            if (choice.action === 'turnIn') turnIn = true;
          }
        }
      }
      expect(accept, quest.id).toBe(true);
      expect(turnIn, quest.id).toBe(true);
    }
    for (const vendor of content.merchant.vendors) {
      const npc = content.npcs[vendor.npcId];
      const tree = content.dialogue[npc.dialogue];
      const sells = Object.values(tree).some((node) => node.choices.some((choice) => choice.action === 'merchant'));
      expect(sells, vendor.npcId).toBe(true);
    }
  });
});
