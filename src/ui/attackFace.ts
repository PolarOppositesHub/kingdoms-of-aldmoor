/** How the attack buttons read. Off keeps ATK or SHOT. On is a short, obvious label. */

export function attackFace(auto: boolean, ranged: boolean, wet: boolean): { label: string; aria: string; on: boolean } {
  if (wet) return { label: ranged ? 'SHOT' : 'ATK', aria: "Can't fight in the water", on: false };
  if (auto) return { label: 'ON', aria: ranged ? 'Auto attack on. Shoot' : 'Auto attack on. Attack', on: true };
  return { label: ranged ? 'SHOT' : 'ATK', aria: ranged ? 'Shoot' : 'Attack', on: false };
}
