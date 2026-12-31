# Kingdoms of Aldmoor

A top-down 16-bit RPG set in Aldmoor, built first as a web game you can install on an iPhone home screen. Milestone 1 is the core feel of Hoffender, the barbarian starter town: walk, talk, trade, and fight wolves.

The design doc in `docs/design-doc-v0.2.md` is the source of truth. This milestone is the first playable slice, not the whole v1 zone.

## Play it

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173) and use a phone-sized window, or the device toolbar in the browser.

Production build:

```bash
npm run build
npm run preview
```

### iPhone home screen

1. Open the site in Safari.
2. Share → Add to Home Screen.
3. Launch Aldmoor from the icon. It runs standalone, portrait or landscape.

After this branch is merged, GitHub Pages can host a test build. The workflow is `.github/workflows/pages.yml`. In the repo settings, set Pages → Build and deployment → **GitHub Actions** once. The test URL will be:

https://polaroppositeshub.github.io/kingdoms-of-aldmoor/

Pages is not enabled on the repo yet.

## What M1 includes

One map: Hoffender, a snowy fjord hold, and the Frostmere Wilds outside its north gate. The town's look is still provisional (see open questions). Who rules it is not: Jarl Freya Halvarddottir.

- Touch movement: virtual pad, tap or drag the ground, and WASD or arrows on a keyboard.
- Tap a person to walk up and talk. Jarl Freya Halvarddottir stands outside the mead hall. Soren keeps the gate and answers to her word. Hilda runs the Frosthearth Inn, Torvald has a word about the north, and Brenna buys and sells.
- The place name follows you. Inside the palisade it reads Hoffender. Step through the gate and it reads Frostmere Wilds. Those names are also painted on the map.
- One merchant. Sell pelts and teeth. Buy bandages, trail rations, and a faster handaxe, then equip it from the pack.
- Young wolves on the Frostmere Wilds road, wolves in the pines, and frost wolves farther north. Wolves assist nearby kin. The palisade is safe; they will not chase you inside.
- Character creation at the gate. The roster lists every planned race and class. Barbarian can be a warrior, shaman, rogue, berserker, or warden, and starts in Hoffender. High Elf can be a wizard, cleric, enchanter, paladin, or magician, and starts in Eldenmoor. Dwarf can be a warrior, cleric, paladin, rogue, or berserker, and starts in Brightforge. Wood Elf starts in Canipure. Ogre starts in Grokthul Hold. Valdorian Human starts in Thornhaven and can be any class except shaman, enchanter, and warden. Six bonus points go into the stats. The choice is remembered on this device.
- Warrior combat: real-time auto-attack on a weapon delay, plus Kick on a cooldown. Tap a wolf, then ATK.
- Wizard combat: a mana bar, Shardbolt at range, and Rimefield, which slows every wolf near your target. The staff still swings if a wolf gets close.
- Pinch the map, or use the mouse wheel, to zoom. The Pad button swaps the stick for a D-pad. Interact talks to someone or reads a sign.
- Eirik Stonehand, inside the warrior guild, trades four wolf pelts for coin, a little experience, and your choice of a wolf-head helm or a wolf-hide jerkin. Both show on the hero.
- Worn armor, helms, gloves, boots, and the weapon in your hand are drawn on the hero in every facing. Hand-wraps show as wrapped fists. Townsfolk use the same model; barbarians stand taller than humans.
- Most guild folk stand inside their halls. Ivar works an outdoor forge and sometimes will not look up; Marta, inside, sells the same armor at the listed price. Buy from Ivar when he will talk and the price is lower.
- The pack is eight bag holders. Bags of four, six, and eight slots are sold by Brenna and by Signe. Drag items between pockets. The pack button sits with the map button, off the action bar.
- The action bar holds five abilities. Journal, Spells (Abilities on a melee hero), and Settings sit in a compact menu so the combat buttons stay clear. Tap a spell, then a slot, to place it. Clear empties a slot. The bar is saved with the hero. A trainer's list names the classes that can use each spell. Settings can fill the screen; the black side bars stay until you turn that on. Every window has a close mark in the top corner. A warden's wolf follows, attacks the current target, and takes Attack, Back off, Stay, and Follow.
- You start with no maps. Sefa, in the inn, sells Hoffender and the road. Nils, north of the gate, sells the deep wilds and the Barrow. Neither sells every chart.
- Common creatures return after at least five minutes, plus a random wait. Named creatures in the Frostmere Wilds take longer.
- Loot and coin. Copper, silver, gold, and platinum, at 10 to 1. Drops land on the snow and are picked up when you step close.
- If you fall, you wake in the inn yard. Experience loss follows the locked table (none below level 5). Gear stays with you. A corpse you have to run back to is Milestone 2.
- Layout refits when the window changes: a tall phone keeps the controls under the map; a wide or near-square window puts them in side panels.

## Controls

| Action | Touch | Keyboard |
| --- | --- | --- |
| Move | Pad, or tap/drag the ground | WASD or arrows |
| Target | Tap a creature, or Next | Tab |
| Auto-attack | ATK | F |
| Abilities | The five slots on the bar | 1 through 5 |
| Interact | Interact, a person, or a sign | E |
| Zoom | Pinch the map | Mouse wheel |
| Pack | The pack icon, top left | I |
| Maps | The globe icon, top left | M |
| Quest journal | Journal | — |
| Spell book | Spells, or Abilities | B |
| Settings | Settings | — |
| Use a ration | The food button | — |
| Close a panel | The × in the window header | Esc |

## Checks

```bash
npm test
npm run playtest
npm run build
```

`npm test` and `npm run playtest` run the same full suite: simulation checks plus the browser playtests. The simulation covers movement, combat, trade, social wolves, and map loads on a fixed tick with a seeded RNG. Every change a player makes is an intent (`move`, `attack`, `buy`, …). That is the seam a later co-op server can sit on. Content lives in `src/content/*.json`. The map is Tiled JSON at `src/assets/hoffender.tmj`.

`npm run playtest:e2e` runs only the new browser playtests in `src/playtest`. Those walk title and saves, movement, every interior, shops, combat, quests, maps, Help, and HUD health at 390×844, 844×390, and 1280×800. Bug screenshots land in `test-results/playtest/`.

`node tools/build-art.mjs` redraws the original tiles, sprites, and map. `node tools/feel-check.mjs` (with `npm run preview` already running) walks the phone-sized loop in a browser.

## Art and licenses

Sprites, tiles, and dialogue are original. Sound effects are synthesized by `tools/build-audio.mjs`. Ambience is CC0 field recordings. Music is licensed separately and listed in `CREDITS.md`. Both are fetched when you enter that kind of place. No font files are bundled. Nothing here is taken from EverQuest or any other game.

## Not in this milestone

The full equipment paper-doll, corpse runs, a broader inventory, leveling to 10 as a designed climb, the grayed-out races and classes, other zones, and co-op. One pelt quest is in this slice. A refresh keeps the hero you created.

## Open questions for Josh

These do not block M1. The build uses a provisional answer so there is something to feel.

1. Hoffender's look. This build is a snowy fjord village: log houses, a palisade, and ice along the east shore. The other options were a mountain longhouse hold or a frozen coastal port.
2. The camp boss, for a later milestone: bandit chief, alpha frost wolf, or something else.
3. Which of the grayed-out races and classes should open next. A barbarian can already be a wizard. Warden is the beast-pet class, still unbuilt.
4. Coin is 10 copper = 1 silver, 10 silver = 1 gold, 10 gold = 1 platinum. Say if that rate should change.

Settled for this slice: the wilds outside the gate are the Frostmere Wilds. Jarl Freya Halvarddottir rules Hoffender from the mead hall. The town guards answer to her word. She cares more about trade and alliances than war.
