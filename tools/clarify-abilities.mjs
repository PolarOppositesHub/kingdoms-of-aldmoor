/**
 * Rewrite every ability blurb into a concrete line: what it does, to whom,
 * for how long, at what cost, cooldown, and range.
 * Idempotent. Run: node tools/clarify-abilities.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const file = join(root, 'src/content/abilities.json');
const abilities = JSON.parse(readFileSync(file, 'utf8'));
const classRows = JSON.parse(readFileSync(join(root, 'src/content/classes.json'), 'utf8'));
const resourceOf = Object.fromEntries(classRows.map((row) => [row.id, row.resource]));

const BUFF = {
  evade: 'You have a chance to slip the next blows',
  sneak: 'Enemies lose sight of you past a few steps, and current hate drops',
  power: 'Your hits deal 3 more damage',
  aegis: 'You take about 30% less damage',
  anchor: 'If you would die, you stay up with some health instead',
  flow: 'Your mana regenerates half again as fast',
};

function secs(ms) {
  if (!ms) return '';
  const s = ms / 1000;
  return Number.isInteger(s) ? `${s}s` : `${s.toFixed(1)}s`;
}

function dice(d) {
  if (!d || (!d.n && !d.bonus)) return '';
  if (!d.n) return `${d.bonus}`;
  return `${d.n}d${d.sides}${d.bonus ? `+${d.bonus}` : ''}`;
}

function rangeOf(a) {
  if (!a.range) return 'on yourself';
  if (a.range <= 36) return `melee (range ${a.range})`;
  return `range ${a.range}`;
}

function cost(a) {
  const n = a.mana ?? 0;
  if (!n) return 'Costs nothing';
  const ids = a.classes?.length ? a.classes : a.classId ? [a.classId] : [];
  const kinds = [...new Set(ids.map((id) => resourceOf[id] ?? 'mana').filter((kind) => kind && kind !== 'none'))];
  const name = kinds.length === 1 ? kinds[0] : 'resource';
  return `Costs ${n} ${name}`;
}

function describe(a) {
  const kind = a.kind ?? 'strike';
  const bits = [];
  const dmg = dice(a.damage);
  if (kind === 'heal') {
    bits.push(`Heals you for ${a.heal ?? 8}`);
    if (a.hotMs) bits.push(`then ${a.hotAmount ?? 2} more health over ${secs(a.hotMs)}`);
  } else if (kind === 'summon') {
    bits.push('Calls your companion to your side');
  } else if (kind === 'conjure') {
    const qty = a.conjure?.qty ?? 1;
    bits.push(`Puts ${qty} ${a.conjure?.itemId?.replaceAll('_', ' ') ?? 'ration'} in your pack`);
  } else if (kind === 'charm') {
    bits.push(`The targeted foe follows you for ${secs(a.buffMs ?? 16000)}`);
  } else if (kind === 'ward' || (kind !== 'strike' && kind !== 'bolt' && kind !== 'backstab' && kind !== 'dot' && kind !== 'field' && kind !== 'stun' && a.buff && !dmg)) {
    bits.push(BUFF[a.buff] ?? 'A buff on you');
    if (a.buffMs) bits.push(`for ${secs(a.buffMs)}`);
  } else if (kind === 'field') {
    bits.push(`Hits every foe within ${a.radius ?? 48} of your target that you can see`);
    if (dmg) bits.push(`for ${dmg} damage`);
  } else if (kind === 'backstab') {
    bits.push(`From behind only, deals ${dmg || 'weapon'} damage at ${rangeOf(a)}`);
  } else if (kind === 'dot') {
    if (dmg) bits.push(`Deals ${dmg} damage at ${rangeOf(a)}`);
    bits.push(`then ${a.dotAmount ?? 2} more damage over ${secs(a.dotMs ?? 5000)}`);
  } else if (dmg) {
    const how = kind === 'bolt' ? 'a ranged spell' : kind === 'stun' ? 'a stunning blow' : 'a blow';
    bits.push(`Deals ${dmg} with ${how} at ${rangeOf(a)}`);
  }
  if (a.buff && kind !== 'ward' && kind !== 'charm') {
    const line = BUFF[a.buff];
    if (line) bits.push(`${line}${a.buffMs ? ` for ${secs(a.buffMs)}` : ''}`);
  }
  if (a.slowMs) bits.push(`Slows the target to ${Math.round((a.slowFactor ?? 0.5) * 100)}% speed for ${secs(a.slowMs)}`);
  if (a.stunMs || kind === 'stun') bits.push(`Stuns for ${secs(a.stunMs ?? a.buffMs ?? 3000)}`);
  if (a.vsUndead) bits.push(`Deals ${a.vsUndead} extra damage to undead`);
  if (kind === 'bolt' || kind === 'field') bits.push('Needs a clear line');
  if (!bits.length) bits.push(a.blurb || a.name);
  return `${bits.join('. ')}. ${cost(a)}. Cooldown ${secs(a.cooldownMs)}. Level ${a.level}.`;
}

for (const ability of abilities) ability.blurb = describe(ability);
writeFileSync(file, `${JSON.stringify(abilities, null, 2)}\n`);
console.log(`clarified ${abilities.length} abilities`);
