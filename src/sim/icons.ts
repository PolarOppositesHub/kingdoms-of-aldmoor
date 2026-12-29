const ICON_ALIAS: Record<string, string> = {
  ash_shortbow: 'wood_bow',
  greenreach_longbow: 'wood_bow',
  mistwood_recurve: 'wood_bow',
  ashfall_warbow: 'wood_bow',
  elder_horn_bow: 'wood_bow',
  corded_wraps: 'hand_wraps',
  iron_knuckles: 'hand_wraps',
  bronze_cestus: 'hand_wraps',
  ash_cestus: 'hand_wraps',
  elder_cestus: 'hand_wraps',
  brass_lantern: 'torch',
  hooded_lantern: 'torch',
  everburning_torch: 'torch',
  frost_runestone: 'torch',
  ember_runestone: 'torch',
  wyrm_lantern: 'torch',
};

function aliasIcon(itemId: string): string | null {
  if (ICON_ALIAS[itemId]) return ICON_ALIAS[itemId];
  if (itemId.startsWith('ring_')) return 'wolf_tooth';
  if (itemId.startsWith('charm_')) return 'cracked_fang';
  if (itemId.includes('bow')) return 'wood_bow';
  if (itemId.includes('cestus') || itemId.includes('wraps') || itemId.includes('knuckles')) return 'hand_wraps';
  if (itemId.startsWith('scale_') && itemId.endsWith('_secondary')) return 'rusty_iron_shield';
  if (itemId.endsWith('_hands') || itemId.includes('_trail')) return 'cracked_leather_gloves';
  if (itemId.endsWith('_legs')) return 'cracked_leather_pants';
  if (itemId.endsWith('_feet') || itemId.includes('_stride')) return 'cracked_leather_boots';
  if (itemId.endsWith('_secondary') || itemId.includes('_bastion')) return 'rusty_iron_shield';
  if (itemId.includes('_wall') || itemId.includes('_heart') || itemId.includes('_hymn')) return 'cracked_leather_tunic';
  if (itemId.includes('_well')) return 'wolf_helm';
  if (itemId.includes('_spark')) return 'ash_staff';
  if (itemId.includes('_edge') || itemId.includes('_swift') || itemId.includes('_hook')) return 'worn_axe';
  return null;
}

/** Sheet key for an item picture. The id is the key; unknown ids have no picture. */
export function itemIconKey(itemId: string, frames: Readonly<Record<string, unknown>>): string | null {
  if (!itemId) return null;
  if (Object.prototype.hasOwnProperty.call(frames, itemId)) return itemId;
  const alias = aliasIcon(itemId);
  if (alias && Object.prototype.hasOwnProperty.call(frames, alias)) return alias;
  return null;
}
