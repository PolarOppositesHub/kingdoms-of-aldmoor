/** First-pelt merchant hint. Hoffender keeps Brenna; every other home city names its own shop. */

const HOME_SHOP: Record<string, string> = {
  hoffender: "Pelts sell at Brenna's — the stall with the red awning.",
  thornhaven: "Pelts sell at Wynn Linden's cloth counter in Thornhaven.",
  brightforge: "Pelts sell at Lightbrune Stores — Henge Ash keeps the counter.",
  eldenmoor: "Pelts sell at Linden Goods — Tael Linden keeps the counter.",
  canipure: "Pelts sell at Bough Stores — Moss Linden keeps the counter.",
  grokthul: "Pelts sell at Ugga's Stores in Grokthul Hold.",
  bramblebrook: "Pelts sell at Berry's Stores in Bramblebrook.",
  illindral: "Pelts sell at Night Stores — Vell Lantern keeps the counter.",
  gloomreach: "Pelts sell at Rot Stores — Gnat keeps the counter.",
  zasar: "Pelts sell at Kesh's Stores in Zasar.",
};

const HALL_CITY: Record<string, string> = {
  shop: 'hoffender',
  inn: 'hoffender',
  elden_shop: 'eldenmoor',
  elden_inn: 'eldenmoor',
  bright_shop: 'brightforge',
  can_shop: 'canipure',
  grok_shop: 'grokthul',
  bram_shop: 'bramblebrook',
  ill_shop: 'illindral',
  rot_shop: 'gloomreach',
  zas_shop: 'zasar',
};

export function shopCityOf(zoneId: string, bindZone: string, exitZone?: string): string {
  if (HOME_SHOP[zoneId]) return zoneId;
  if (HALL_CITY[zoneId]) return HALL_CITY[zoneId]!;
  if (zoneId.startsWith('elden_')) return 'eldenmoor';
  if (zoneId.startsWith('bright_')) return 'brightforge';
  if (zoneId.startsWith('can_')) return 'canipure';
  if (zoneId.startsWith('grok_')) return 'grokthul';
  if (zoneId.startsWith('bram_')) return 'bramblebrook';
  if (zoneId.startsWith('ill_')) return 'illindral';
  if (zoneId.startsWith('rot_')) return 'gloomreach';
  if (zoneId.startsWith('zas_')) return 'zasar';
  if (zoneId.startsWith('room_thornhaven_')) return 'thornhaven';
  if (zoneId === 'house' || zoneId.startsWith('room_')) {
    const city = exitZone && HOME_SHOP[exitZone] ? exitZone : bindZone;
    return HOME_SHOP[city] ? city : bindZone;
  }
  if (exitZone && HOME_SHOP[exitZone]) return exitZone;
  return HOME_SHOP[bindZone] ? bindZone : 'hoffender';
}

export function peltSaleTip(zoneId: string, bindZone: string, exitZone?: string): string {
  const city = shopCityOf(zoneId, bindZone, exitZone);
  return HOME_SHOP[city] ?? 'Pelts sell at the town shop.';
}
