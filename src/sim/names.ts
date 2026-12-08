/**
 * Character names. Typed names stay short and App Store safe.
 * Heroes saved before names existed receive "Race Class", which may be longer
 * than a typed name and may contain a space. Those can be renamed.
 */

export const NAME_MIN = 3;
export const NAME_MAX = 15;

const NAME_RE = /^\p{Script=Latin}+(?:['-]\p{Script=Latin}+)*$/u;

const RACE_LABEL: Record<string, string> = {
  barbarian: 'Barbarian',
  human: 'Human',
  dwarf: 'Dwarf',
  high_elf: 'High Elf',
  wood_elf: 'Wood Elf',
  dark_elf: 'Dark Elf',
  troll: 'Troll',
  ogre: 'Ogre',
  halfling: 'Halfling',
  zasarizian: 'Zasarizian',
};

const CLASS_LABEL: Record<string, string> = {
  warrior: 'Warrior',
  shaman: 'Shaman',
  rogue: 'Rogue',
  berserker: 'Berserker',
  warden: 'Warden',
  wizard: 'Wizard',
  cleric: 'Cleric',
  enchanter: 'Enchanter',
  paladin: 'Paladin',
  magician: 'Magician',
  druid: 'Druid',
  ranger: 'Ranger',
};

/** Whole-token bans. Short words stay out of the substring list so Cassian and Peacock still fit. */
const TOKEN_BAN = new Set([
  'ass',
  'arse',
  'anal',
  'anus',
  'bastard',
  'bitch',
  'biatch',
  'blowjob',
  'bollocks',
  'boner',
  'bullshit',
  'chink',
  'clit',
  'cock',
  'coon',
  'crap',
  'cum',
  'cunt',
  'damn',
  'dick',
  'dildo',
  'dipshit',
  'dyke',
  'fag',
  'faget',
  'faggot',
  'fags',
  'fuck',
  'fucker',
  'fucking',
  'fuk',
  'fuq',
  'goddamn',
  'gook',
  'hell',
  'hitler',
  'homo',
  'horny',
  'jackass',
  'jizz',
  'kike',
  'kunt',
  'milf',
  'motherfucker',
  'nazi',
  'negro',
  'nigga',
  'niggah',
  'niggas',
  'niggaz',
  'nigger',
  'niggers',
  'niggr',
  'nude',
  'orgasm',
  'penis',
  'phuck',
  'phuk',
  'piss',
  'porn',
  'prick',
  'pussy',
  'rape',
  'rapist',
  'retard',
  'retarded',
  'sex',
  'sexy',
  'shit',
  'shithead',
  'shitty',
  'shyt',
  'slut',
  'spic',
  'tit',
  'tits',
  'tranny',
  'twat',
  'vagina',
  'wank',
  'wanker',
  'wetback',
  'whore',
]);

/** Distinctive words matched inside a longer string, allowing repeated letters (fuuuck). */
const CONTAINS_BAN = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'whore',
  'slut',
  'porn',
  'pussy',
  'penis',
  'vagina',
  'asshole',
  'arsehole',
  'bastard',
  'wanker',
  'bollocks',
  'faggot',
  'nigger',
  'nigga',
  'retard',
  'hitler',
  'nazi',
  'kike',
  'chink',
  'wetback',
  'tranny',
  'rapist',
  'jackass',
  'bullshit',
  'dickhead',
  'cockhead',
];

const ORDINAL = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

type Sex = 'male' | 'female';

const POOLS: Record<string, Record<Sex, readonly string[]>> = {
  barbarian: {
    male: ['Bjorn', 'Haldor', 'Sten', 'Leif', 'Ragnar', 'Ulfric', 'Torben', 'Gunnar'],
    female: ['Brynja', 'Sigrid', 'Ylva', 'Astrid', 'Ingrid', 'Ragnhild', 'Svea', 'Kelda'],
  },
  human: {
    male: ['Cedric', 'Harlan', 'Owen', 'Corin', 'Pellin', 'Rowan', 'Darian', 'Alden'],
    female: ['Elspeth', 'Isolde', 'Lysa', 'Maude', 'Dara', 'Elaine', 'Rosamund', 'Catrin'],
  },
  dwarf: {
    male: ['Bromli', 'Durgan', 'Kazrin', 'Orsik', 'Bruni', 'Keld', 'Harbek', 'Oskan'],
    female: ['Dagna', 'Helga', 'Karga', 'Disa', 'Fjori', 'Torra', 'Brina', 'Audra'],
  },
  high_elf: {
    male: ['Aelion', 'Caelith', 'Vaelor', 'Thalos', 'Ithrin', 'Lethos', 'Sylas', 'Elandor'],
    female: ['Liriel', 'Sylvara', 'Ithriel', 'Serenya', 'Miriel', 'Elowen', 'Vaelis', 'Aeris'],
  },
  wood_elf: {
    male: ['Faelan', 'Orin', 'Talan', 'Caelum', 'Leth', 'Briar', 'Alder', 'Fenn'],
    female: ['Nessa', 'Elowyn', 'Sylwen', 'Wren', 'Lirael', 'Moss', 'Brielle', 'Syla'],
  },
  dark_elf: {
    male: ['Veyrik', 'Draven', 'Kelth', 'Zyreth', 'Vorin', 'Nyzar', 'Selyth', 'Xareth'],
    female: ['Veyra', 'Nyssa', 'Izzara', 'Nyxara', 'Sable', 'Vespera', 'Drayla', 'Xyra'],
  },
  troll: {
    male: ['Grakh', 'Throk', 'Brok', 'Uzul', 'Ruk', 'Krunk', 'Vash', 'Snag'],
    female: ['Mogra', 'Groma', 'Tharga', 'Snagga', 'Rukka', 'Broga', 'Vasha', 'Krusha'],
  },
  ogre: {
    male: ['Grok', 'Krag', 'Mog', 'Urg', 'Zog', 'Thul', 'Brokk', 'Gruk'],
    female: ['Murgha', 'Ogga', 'Gruma', 'Brokka', 'Varga', 'Kragga', 'Ugra', 'Zogra'],
  },
  halfling: {
    male: ['Willet', 'Merrin', 'Cobb', 'Hob', 'Ludo', 'Bramble', 'Alf', 'Tam'],
    female: ['Tansy', 'Posy', 'Daisy', 'Lila', 'Willa', 'Poppy', 'Nen', 'Merryn'],
  },
  zasarizian: {
    male: ['Sszeth', 'Zorath', 'Azrakh', 'Kessh', 'Zorul', 'Vashka', 'Khaz', 'Ssyr'],
    female: ['Ssira', 'Vyssha', 'Khazra', 'Ssarin', 'Zyssa', 'Azsha', 'Vessh', 'Syrris'],
  },
};

const SYLLABLES: Record<string, readonly string[]> = {
  barbarian: ['Bjorn', 'Hild', 'Sten', 'Ulf', 'Ragn', 'Sigr', 'Gyn', 'Kel'],
  human: ['Ald', 'Ced', 'Har', 'Row', 'Els', 'Mar', 'Ow', 'Lyn'],
  dwarf: ['Brom', 'Dur', 'Kaz', 'Ors', 'Dag', 'Hel', 'Keld', 'Brun'],
  high_elf: ['Ael', 'Cael', 'Thal', 'Ith', 'Syl', 'Mir', 'El', 'Aer'],
  wood_elf: ['Fae', 'Orin', 'Tal', 'Bri', 'Nes', 'Wren', 'Syl', 'Leth'],
  dark_elf: ['Vey', 'Dray', 'Kel', 'Zyr', 'Nyx', 'Xar', 'Sel', 'Vor'],
  troll: ['Grok', 'Throk', 'Brok', 'Mog', 'Ruk', 'Snag', 'Krak', 'Uzul'],
  ogre: ['Grok', 'Krag', 'Mog', 'Thul', 'Brok', 'Grum', 'Urg', 'Zog'],
  halfling: ['Wil', 'Mer', 'Hob', 'Tan', 'Pos', 'Bram', 'Pop', 'Lil'],
  zasarizian: ['Ssz', 'Zor', 'Azr', 'Kess', 'Vys', 'Khaz', 'Ssar', 'Zys'],
};

export type NameVerdict = { ok: true; name: string } | { ok: false; error: string };

export function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function titleFromId(id: string): string {
  const words = id
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
  return words.join(' ') || 'Hero';
}

export function normalizeCharacterName(raw: string): string {
  return raw
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/[–—−]/g, '-');
}

function lettersOnly(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z]/g, '');
}

function flexPattern(word: string): RegExp {
  return new RegExp(word.split('').map((ch) => `${ch}+`).join(''), 'i');
}

export function isProfane(raw: string): boolean {
  const name = normalizeCharacterName(raw);
  const squashed = lettersOnly(name);
  const tokens = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  const folded = (token: string) => token.replace(/(.)\1+/g, '$1');
  if (tokens.some((token) => TOKEN_BAN.has(token) || TOKEN_BAN.has(folded(token)))) return true;
  if (TOKEN_BAN.has(squashed) || TOKEN_BAN.has(folded(squashed))) return true;
  return CONTAINS_BAN.some((word) => flexPattern(word).test(squashed));
}

function isTaken(name: string, taken: readonly string[]): boolean {
  const key = nameKey(name);
  return taken.some((entry) => nameKey(entry) === key);
}

export function validateCharacterName(raw: string, taken: readonly string[] = [], current?: string): NameVerdict {
  const name = normalizeCharacterName(raw);
  if (!name) return { ok: false, error: 'Enter a name.' };
  const length = [...name].length;
  if (length < NAME_MIN || length > NAME_MAX) return { ok: false, error: 'Use 3 to 15 characters.' };
  if (!NAME_RE.test(name)) return { ok: false, error: 'Use letters, with an apostrophe or hyphen between them.' };
  if (isProfane(name)) return { ok: false, error: 'Choose another name.' };
  if (current && nameKey(name) === nameKey(current)) return { ok: true, name };
  if (isTaken(name, taken)) return { ok: false, error: 'Another hero on this device already has that name.' };
  return { ok: true, name };
}

/** A readable stand-in for a save that never stored a name. Not held to the typed-name rules. */
export function defaultCharacterName(raceId: string, classId: string, taken: readonly string[] = []): string {
  const race = RACE_LABEL[raceId] ?? titleFromId(raceId);
  const cls = CLASS_LABEL[classId] ?? titleFromId(classId);
  const base = `${race} ${cls}`.replace(/\s+/g, ' ').trim();
  if (!isTaken(base, taken)) return base;
  for (const mark of ORDINAL) {
    const candidate = `${base} ${mark}`;
    if (!isTaken(candidate, taken)) return candidate;
  }
  for (let n = ORDINAL.length + 2; n < 40; n += 1) {
    const candidate = `${base} ${n}`;
    if (!isTaken(candidate, taken)) return candidate;
  }
  return base;
}

export function namesForRace(raceId: string, sex: Sex): readonly string[] {
  const pool = POOLS[raceId] ?? POOLS.human;
  return pool?.[sex] ?? POOLS.human[sex];
}

function mintedName(raceId: string, random: () => number): string {
  const bits = SYLLABLES[raceId] ?? SYLLABLES.human;
  const list = bits ?? SYLLABLES.human ?? ['Ald'];
  const a = list[Math.floor(random() * list.length)] ?? 'Ald';
  const b = list[Math.floor(random() * list.length)] ?? 'rin';
  const stem = `${a}${b.charAt(0).toUpperCase()}${b.slice(1)}`;
  const clipped = [...stem].slice(0, NAME_MAX).join('');
  return clipped.charAt(0).toUpperCase() + clipped.slice(1);
}

/** A name that fits the race. `random` returns a number in [0, 1). The caller supplies it. */
export function randomFantasyName(raceId: string, sex: Sex, random: () => number, taken: readonly string[] = []): string {
  const primary = namesForRace(raceId, sex);
  const other = namesForRace(raceId, sex === 'female' ? 'male' : 'female');
  const bag = [...primary, ...other];
  if (bag.length) {
    const start = Math.floor(random() * bag.length) % bag.length;
    for (let i = 0; i < bag.length; i += 1) {
      const pick = bag[(start + i) % bag.length] ?? bag[0];
      if (!pick) continue;
      if (validateCharacterName(pick, taken).ok) return pick;
    }
  }
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const coined = mintedName(raceId, random);
    if (validateCharacterName(coined, taken).ok) return coined;
  }
  const fallback = defaultCharacterName(raceId, 'warrior', taken);
  const compact = fallback.replace(/[^A-Za-z'-]/g, '').slice(0, NAME_MAX);
  if (validateCharacterName(compact, taken).ok) return compact;
  return sex === 'female' ? 'Sera' : 'Alden';
}
