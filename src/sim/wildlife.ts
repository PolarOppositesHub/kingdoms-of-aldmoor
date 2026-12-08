/** Harmless animals. They never start a fight. The words are matched on id, name, and social group. */
const WILDLIFE = /\b(deer|stag|stags|fawn|fawns|doe|does|buck|bucks|elk|elks|rabbit|rabbits|hare|hares|bunny|bunnies|bird|birds|gull|gulls|crow|crows|raven|ravens|sparrow|sparrows|dove|doves|duck|ducks|goose|geese|pigeon|pigeons|chick|chicks|fowl|wren|wrens|heron|herons|crane|cranes|squirrel|squirrels)\b/;

export function isHarmlessWildlife(mob: { id: string; name: string; social?: string }): boolean {
  const text = `${mob.id} ${mob.name} ${mob.social ?? ''}`.toLowerCase().replaceAll('_', ' ');
  return WILDLIFE.test(text);
}
