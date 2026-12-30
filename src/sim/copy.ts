/** Combat and loot lines. Names that already start with The keep one article. */

export function titledName(name: string, article: 'the' | 'The'): string {
  if (/^the\s+/i.test(name)) return article === 'The' ? name.replace(/^the/i, 'The') : name.replace(/^The\b/, 'the');
  return `${article} ${name}`;
}

const PAIR_NOUN = /\b(gloves|boots|pants|trousers|leggings|greaves|sabatons|shoes|mittens|wraps)\b/i;

/** "a wolf pelt" stays; plural kit reads "ridge gloves". */
export function rewardPhrase(name: string): string {
  if (!name) return name;
  if (/^(a|an|the)\s+/i.test(name)) return name;
  if (PAIR_NOUN.test(name)) return name;
  return /^[aeiou]/i.test(name) ? `an ${name}` : `a ${name}`;
}
