/**
 * Named townsfolk. Each one is a real NPC record so a later build can hang a quest on them.
 * They wander. They do not give quests yet.
 */

const LOOK = {
  barbarian: ['folk_barb_guard', 'folk_barb_folk', 'folk_barb_merchant', 'folk_barb_elder'],
  human: ['folk_human_guard', 'folk_human_folk', 'folk_human_merchant', 'folk_human_elder'],
  high_elf: ['folk_elf_guard', 'folk_elf_folk', 'folk_elf_merchant', 'folk_elf_elder'],
  wood_elf: ['folk_wood_guard', 'folk_wood_folk', 'folk_wood_merchant', 'folk_wood_elder'],
  dwarf: ['folk_dwarf_guard', 'folk_dwarf_folk', 'folk_dwarf_merchant', 'folk_dwarf_elder'],
  ogre: ['folk_ogre_guard', 'folk_ogre_folk', 'folk_ogre_merchant', 'folk_ogre_elder'],
  halfling: ['folk_halfling_guard', 'folk_halfling_folk', 'folk_halfling_merchant', 'folk_halfling_elder'],
  dark_elf: ['folk_dark_elf_guard', 'folk_dark_elf_folk', 'folk_dark_elf_merchant', 'folk_dark_elf_elder'],
  troll: ['folk_troll_guard', 'folk_troll_folk', 'folk_troll_merchant', 'folk_troll_elder'],
  zasarizian: ['folk_zasarizian_guard', 'folk_zasarizian_folk', 'folk_zasarizian_merchant', 'folk_zasarizian_elder'],
};

const ROLE = ['guard', 'townsfolk', 'merchant', 'elder'];

function pack(town, race, rows) {
  return rows.map((row, index) => {
    const [id, name, title, x, y, talk, barkA, barkB] = row;
    return {
      town,
      id,
      name,
      title,
      race,
      sprite: town === 'tavern' ? `drinker_${race}` : LOOK[race][index % LOOK[race].length],
      role: ROLE[index % ROLE.length],
      x,
      y,
      talk,
      barks: [barkA, barkB],
    };
  });
}

export const TOWN_FOLK = [
  ...pack('hoffender', 'barbarian', [
    ['holm_venn', 'Holm Venn', 'yard guard', 108, 149, 'Holm Venn. I walk the yard so the gate is not the only pair of eyes. The wilds start the moment the palisade stops.', 'The wind is off the fjord.', 'Freya wants the road clear, not a war.'],
    ['runa_keel', 'Runa Keel', 'mead runner', 136, 149, 'Runa Keel. I carry cups from the mead hall to whoever is still standing. Sit if you are not.', 'The mead is hot.', 'Do not block the hall door.'],
    ['torsten_ash', 'Torsten Ash', 'fur buyer', 150, 142, 'Torsten Ash. I buy pelts when Brenna is busy, and I do not haggle in the street. The hall has the real counter.', 'Good fur year.', 'Keep the door clear.'],
    ['elda_frost', 'Elda Frost', 'elder', 102, 158, 'Elda Frost. I have watched this yard since the palisade was new timber. The cold is a neighbor. Treat it like one.', 'The yard remembers.', 'North is wolves. South is mud.'],
    ['bram_salt', 'Bram Salt', 'fisher', 140, 158, 'Bram Salt. The bay still gives fish if you do not shout at it. The dock is west of the gate. A coaster there runs to Thornhaven.', 'Tide is turning.', 'Salt on the wind.'],
    ['sif_reed', 'Sif Reed', 'townsfolk', 124, 146, 'Sif Reed. I grew up between the halls. If you are lost, the inn door is the one with the fire, and the wilds are north.', 'Mind the cart.', 'The children know every door.'],
  ]),
  ...pack('thornhaven', 'human', [
    ['tamsin_quay', 'Tamsin Quay', 'dock hand', 36, 128, 'Tamsin Quay. This is Thornhaven harbor, not the golden route. That ship leaves Valdoria. Tova charters the coaster, north to Hoffender and south around the cape to Saltmere.', 'The quay holds.', 'Tova counts the ropes.'],
    ['pell_net', 'Pell Net', 'fisher', 40, 142, 'Pell Net. The mud flats feed us. The south lane, east of this castle, is where the young learn to swing. Hares first.', 'Nets are mended.', 'Stay off the south lane if you are not ready for a hare.'],
    ['oda_salt', 'Oda Salt', 'net mender', 28, 150, 'Oda Salt. I mend nets and listen to the tide. King Aldric is in the Thornhaven castle yard, not out on the quay.', 'Salt in the thread.', 'The king does not fish.'],
    ['ned_cooper', 'Ned Cooper', 'cooper', 48, 124, 'Ned Cooper. Barrels for the harbor and the hold. If a door is shut to you, it is only because nobody has named the room yet.', 'Staves are straight.', 'A barrel is not a chair.'],
    ['cira_venn', 'Cira Venn', 'court guard', 100, 40, 'Cira Venn. I keep the Graymoor yard for Odda. King Aldric rules from Thornhaven, the coastal castle west of here.', 'The yard is safe.', 'The south lane is the young road.'],
    ['martin_ash', 'Martin Ash', 'banner bearer', 148, 36, 'Martin Ash. The blue and gold is Valdoria. Thornhaven is the capital, and the king rules from that castle. This hold is Graymoor.', 'Hold the banner high.', 'Gold thread frays in the mud.'],
    ['lise_gold', 'Lise Gold', 'cloth seller', 112, 78, 'Lise Gold. Cloth, thread, and a rumor. The real vendors are the ones with counters. I only walk and talk.', 'Blue sells.', 'Do not stand in the stall.'],
    ['ena_page', 'Ena Page', 'king\'s page', 160, 58, 'Ena Page. If you are new to the kingdom, King Aldric is in Thornhaven, west of Graymoor. The south lane is hares, then wolves, then the harder fields.', 'The king is in Thornhaven.', 'I run messages, not errands for bandits.'],
  ]),
  ...pack('valdoria', 'human', [
    ['aden_pine', 'Aden Pine', 'tower guard', 184, 100, 'Aden Pine. Blackpine Tower answers to King Aldric, and Osric answers for the tower. I answer for this stretch of cobble.', 'The pines are close.', 'Brigands like the road.'],
    ['nessa_loom', 'Nessa Loom', 'townsfolk', 208, 136, 'Nessa Loom. The court is safe. The pines are not a garden. If you came up from Thornhaven, you already know the difference.', 'Looms need light.', 'The dock is east.'],
    ['corin_bale', 'Corin Bale', 'merchant', 160, 152, 'Corin Bale. I sell nothing from my hands. The clothier keeps the counter. I keep the gossip, and the gossip says Malrek is still east.', 'Prices hold.', 'Mind the crate.'],
    ['ilda_ward', 'Ilda Ward', 'elder', 170, 124, 'Ilda Ward. I remember when this tower was a clearing. The free-passage ring of the wood elves is older than my name. Be polite if you meet them.', 'The ring holds.', 'Osric is fair.'],
    ['joss_keel', 'Joss Keel', 'dock watcher', 210, 150, 'Joss Keel. The east dock is the golden trade route. The ship goes to Eldenmoor. You do not walk the water.', 'Ship is due.', 'The dock is not a road.'],
    ['tam_court', 'Tam Court', 'court guard', 158, 118, 'Tam Court. Doors in this castle open. If a room is empty, it is waiting on a name, not on a lock.', 'Step aside.', 'The yard is watched.'],
  ]),
  ...pack('wyrmrest', 'human', [
    ['hed_holt', 'Hed Holt', 'court guard', 88, 100, 'Hed Holt. Wyrmrest is the king\'s castle under the peaks. The dragons are awake. That is why the guard is thick and the small talk is thin.', 'Eyes on the north gate.', 'The west road is Hoffender.'],
    ['mira_ash', 'Mira Ash', 'townsfolk', 140, 120, 'Mira Ash. I live in the court because the moors burned my cousin\'s camp. Brynn has the chain. I have the walking.', 'The cobbles are warm.', 'Do not block a trainer.'],
    ['os_vend', 'Os Vend', 'pack merchant', 156, 160, 'Os Vend. Rations walk better than rumors. Vess has the real steel. I have stories about the elder and no wish to meet him.', 'Pack light.', 'The north climb is not a stroll.'],
    ['bren_old', 'Bren Old', 'elder', 90, 150, 'Bren Old. I saw the peaks when they were only graves. They are nests again. Sit the fire if you mean to fall here.', 'The cold is thinner.', 'Ysolde\'s winter ended.'],
    ['kal_gate', 'Kal Gate', 'west guard', 170, 100, 'Kal Gate. West is the Frostmere road. East, if you find it, is the Grokthul. They fight the dragons. They are not the highland ogres.', 'Gate is clear.', 'Name yourself if you linger.'],
    ['pia_lamp', 'Pia Lamp', 'lamp tender', 120, 90, 'Pia Lamp. I light the court so the trainers can see their lists. The rooms off the yard are quiet. Someone will name them later.', 'Lamps are fed.', 'Watch the step.'],
  ]),
  ...pack('ironhollow', 'human', [
    ['ren_hollen', 'Ren Hollen', 'house guard', 120, 82, 'Ren Hollen. Lord Edric keeps this keep for King Aldric. I keep the court from becoming a pasture. The hills south are the harder road.', 'The lord is in.', 'West is Blackpine.'],
    ['sal_mead', 'Sal Mead', 'townsfolk', 168, 104, 'Sal Mead. Ironhollow is a castle, not a camp. The forest road on the north runs to the wood elves if you stay on it.', 'Good cobble.', 'The hills bite.'],
    ['wim_cart', 'Wim Cart', 'carter', 140, 116, 'Wim Cart. I haul grain between the keep and the tower. I do not haul heroes. The gate is wide enough if you do not stand in it.', 'Cart is loaded.', 'Mind the wheel.'],
    ['etta_hill', 'Etta Hill', 'elder', 110, 108, 'Etta Hill. Edric is a careful lord. Old Marrow, out in the hills, is not. Learn the difference before you leave the court.', 'The court is the safe ground.', 'Bessa has the charts.'],
    ['nils_post', 'Nils Post', 'gate watch', 170, 90, 'Nils Post. North road, both ways. West to Blackpine, east into the Greenreach. I have said it until the stones know it.', 'Road is open.', 'Do not wander the hills at level one.'],
    ['calla_reed', 'Calla Reed', 'gardener', 130, 124, 'Calla Reed. Even a castle needs a garden. The fence is there so the boars do not vote on the herbs.', 'Herbs are up.', 'Shut the garden gate.'],
  ]),
  ...pack('eldenmoor', 'high_elf', [
    ['sira_dawn', 'Sira Dawn', 'court guard', 100, 164, 'Sira Dawn. The outer court is for guests. The halls teach high elves. If a door leads to an empty room, it is a house waiting on a family, not a refusal.', 'The pearl holds.', 'Mind the stair.'],
    ['lisse_aur', 'Lisse Aur', 'townsfolk', 170, 166, 'Lisse Aur. I walk the ring because the city is built in rings and someone should use them. Queen Ellewynn does not stand in the yard. Halden does.', 'Soft stone.', 'The north gate is the weald.'],
    ['quen_lil', 'Quen Lil', 'silk seller', 120, 228, 'Quen Lil. Silk and rumor, and neither from the real counter. Tael has the goods. I have the walking.', 'Pearl dye holds.', 'Do not brush the banner.'],
    ['elder_ith', 'Ith Alder', 'elder', 80, 180, 'Ith Alder. Eldenmoor was tiers before it was a story. Be quiet in the court. The weald is the place for noise, and for wolves.', 'The tiers remember.', 'High elves are welcome. Others may bind and buy bread.'],
    ['cael_star', 'Cael Star', 'lamp elf', 160, 220, 'Cael Star. I tend the lamps between the halls. The empty rooms are not lost. They are simply not written yet.', 'Lamps are even.', 'The ship dock is east.'],
    ['mira_veil', 'Mira Veil', 'guest guide', 90, 220, 'Mira Veil. If you are not of the city, you may still walk. The halls are particular about who they teach. The streets are not.', 'Welcome, quietly.', 'The castle court is inward.'],
  ]),
  ...pack('brightforge', 'dwarf', [
    ['dorr_keel', 'Dorr Keel', 'hold guard', 108, 62, 'Dorr Keel. Brightforge is Lightbrune ground. King Durgan is in the court. I am the one who tells you not to stand in the anvil door.', 'The hold is shut to the deep.', 'North is Graymoor.'],
    ['fina_ash', 'Fina Ash', 'townsfolk', 150, 66, 'Fina Ash. Short legs, long memory. The slopes south are for the young. The deep doors are not doors. They are seams.', 'Mind the rune.', 'The yard is safe.'],
    ['kem_ore', 'Kem Ore', 'ore buyer', 136, 80, 'Kem Ore. I price rock that Henge will not touch. The real plate is on his counter. I only talk.', 'Good vein gossip.', 'Do not block the stair.'],
    ['olda_flint', 'Olda Flint', 'elder', 100, 90, 'Olda Flint. I remember the pass when it was a goat track. Durgan kept the hold anyway. Ashdeep and Veilspire can wait.', 'Stone remembers.', 'Sit the fire if you mean to fall here.'],
    ['bram_lamp', 'Bram Lamp', 'lamp tender', 160, 96, 'Bram Lamp. Dwarf lamps are not decorations. They are how you find the door you meant. The empty rooms still have lamps.', 'Oil is stocked.', 'Watch your beard on the flame.'],
    ['nessa_rune', 'Nessa Rune', 'rune walker', 124, 88, 'Nessa Rune. I walk the runes so they do not fade. If you can read them, you are welcome. If you cannot, you are still welcome. Just do not lean on them.', 'The rune is bright.', 'Bronze and iron. That is the hold.'],
  ]),
  ...pack('canipure', 'wood_elf', [
    ['len_bough', 'Len Bough', 'bough guard', 168, 96, 'Len Bough. Canipure watches the coast. Wood elves and high elves are taught. Others may bind, buy bread, and keep walking.', 'The bough is watched.', 'West is the Greenreach.'],
    ['silo_leaf', 'Silo Leaf', 'townsfolk', 206, 116, 'Silo Leaf. I live in the leaves and I come down for water. The dock faces Vaelmoor. The city is the trees, not the mud.', 'Leaves are loud today.', 'Do not cut a stair.'],
    ['pemma_seed', 'Pemma Seed', 'seed seller', 184, 132, 'Pemma Seed. Seeds, gossip, and nothing that Moss would call a counter. The real stores are the bough with the sign.', 'Seeds are dry.', 'The rope bridge is a road.'],
    ['orin_root', 'Orin Root', 'elder', 156, 116, 'Orin Root. The Greenreach is the young wood. This city is the old one. Be gentle with both.', 'Roots hold.', 'High elves are guests. The rest are tolerated.'],
    ['ves_moss', 'Ves Moss', 'lamp tender', 190, 108, 'Ves Moss. Lanterns in a tree city are a promise that you can find the door after dark. The empty nests are waiting on names.', 'Wicks are cut.', 'Mind the rope.'],
    ['tae_fern', 'Tae Fern', 'gardener', 170, 148, 'Tae Fern. The garden is moss and patience. The fence is there so a boar does not become a gardener.', 'The moss is thick.', 'Shut the little gate.'],
  ]),
  ...pack('grokthul', 'ogre', [
    ['urg_hold', 'Urg Hold', 'hold guard', 108, 66, 'Urg Hold. Grokthul Hold fights dragons. We are not Vargan\'s ogres. If you are small, the valley south is the young road. The peaks are not.', 'The fire is fed.', 'Do not stand in the pit door.'],
    ['grit_mud', 'Grit Mud', 'townsfolk', 168, 82, 'Grit Mud. I walk because my knees hate sitting. The yard is safe. The mud is the floor. Both are honest.', 'Mud is honest.', 'Big feet. Small doors. Mind them.'],
    ['oga_hide', 'Oga Hide', 'hide seller', 90, 82, 'Oga Hide. Hides, not the real counter. Ugga has the stores. I have opinions and a walk.', 'Hide is curing.', 'The skulls are warnings, not hats.'],
    ['old_grak', 'Old Grak', 'elder', 140, 78, 'Old Grak. I saw the dragons sleep and I have seen them wake. This clan chose a side. Remember which one if you walk north.', 'The peaks are loud.', 'Sit the fire if you fall.'],
    ['bruk_not', 'Dreg Tusk', 'tusk watcher', 100, 90, 'Dreg Tusk. I am not Bruk and I do not sell drills. I watch the yard so the trainers can teach.', 'Tusks up.', 'The valley is south.'],
    ['mag_bone', 'Mag Bone', 'bone keeper', 160, 96, 'Mag Bone. The bones on the lodges are ours, taken fairly. The empty lodges are for kin who have not come home yet.', 'Bones are counted.', 'Leave the doorway clear.'],
  ]),
  ...pack('ashfall', 'dwarf', [
    ['ken_ember', 'Ken Ember', 'scout', 112, 200, 'Ken Ember. Emberwatch is a fire on burned ground. South is the castle. North is worse. I walk the yard so the fire is not the only bright thing.', 'Ash on the wind.', 'The yard is safe.'],
    ['dol_flint', 'Dol Flint', 'townsfolk', 140, 204, 'Dol Flint. I came up with the scouts and I stayed because the walk back is long. Korrag is north. I am not.', 'Heath is hot.', 'Mind the palisade gate.'],
    ['arin_pack', 'Arin Pack', 'pack dwarf', 124, 220, 'Arin Pack. Water and hard bread. The real vendor is not me. I just complain in a useful direction.', 'Pack is light.', 'Do not block the fire.'],
    ['essa_ash', 'Essa Ash', 'elder', 108, 214, 'Essa Ash. I have buried friends in this heath and I am not in a hurry to add myself. Sit if you bind here.', 'The moor remembers.', 'Wyrmrest is south.'],
  ]),
  ...pack('scalded', 'dwarf', [
    ['thorn_rest', 'Thorn Rest', 'waystation guard', 112, 196, 'Thorn Rest. Thane\'s Rest is a ruin we are using again. The yard is safe. The canyon is kobolds. I walk so you can tell the difference.', 'Walls still stand.', 'South is Emberwatch.'],
    ['gret_kiln', 'Gret Kiln', 'townsfolk', 148, 200, 'Gret Kiln. Steam, stone, and a dwarf who refuses to leave. The matriarch is north. I am staying by the fire.', 'Steam lies.', 'The gate faces south.'],
    ['ord_pick', 'Ord Pick', 'tool merchant', 120, 210, 'Ord Pick. Picks, if you ask, and no, I am not a counter. I talk. The canyon does the selling of trouble.', 'Iron is dear.', 'Do not nap in the door.'],
    ['mal_deep', 'Mal Deep', 'elder', 150, 214, 'Mal Deep. This waystation was ours before the dragons hired kobolds. It is ours again in the small way that matters: we can sit.', 'The rest holds.', 'North is not a stroll.'],
  ]),
  ...pack('spires', 'human', [
    ['len_step', 'Len Step', 'last watch', 116, 224, 'Len Step. The Last Step is the safe yard under the roosts. I walk it so nobody mistakes the seal for a door.', 'The step holds.', 'The elder is north.'],
    ['ora_wind', 'Ora Wind', 'townsfolk', 136, 228, 'Ora Wind. Thin air and a thick wall. South is the vale. I would not go north for the view.', 'Wind cuts.', 'Sit if you bind here.'],
    ['cam_oil', 'Cam Oil', 'lamp tender', 124, 220, 'Cam Oil. Lamps at this height are a kindness. The sealed door is not. Leave it.', 'Oil is low.', 'The yard is small. Share it.'],
    ['nes_high', 'Nes High', 'elder', 140, 234, 'Nes High. I came up to see the graves and found nests. I walk because sitting makes the height louder.', 'The peaks are awake.', 'South is the way down.'],
  ]),
  ...pack('grokthul_peaks', 'ogre', [
    ['tuk_watch', 'Tuk Watch', 'tusk watch', 110, 180, 'Tuk Watch. Tuskwatch looks at Wyrmrest and at the peaks. We hunt dragons. Vargan\'s clan is a different mountain.', 'The watch is lit.', 'West is the castle.'],
    ['ogr_ash', 'Ogr Ash', 'townsfolk', 150, 184, 'Ogr Ash. I walk the yard because the peaks are no place to stretch. South is the hold and the young valley.', 'Ash on the tusks.', 'The fire is the safe bit.'],
    ['yag_hide', 'Yag Hide', 'hide talker', 120, 196, 'Yag Hide. No counter here. Skaal has the watch. I have a walk and a warning: Cindermaw is not a pet.', 'Hide smells of smoke.', 'Leave the gate clear.'],
    ['amm_old', 'Amm Old', 'elder', 140, 170, 'Amm Old. I remember the sleep. I do not miss it. This yard is the place you fall back to. Use it.', 'The clan chose.', 'South is home.'],
  ]),
  ...pack('frostfang', 'barbarian', [
    ['kel_holm', 'Kel Holm', 'palisade guard', 118, 194, 'Kel Holm. Hearthpass is Kara\'s fire and Freya\'s patience. I walk the stakes so the ogres remember there is a fence.', 'The ridge is open.', 'South is the wilds.'],
    ['ann_keel', 'Ann Keel', 'townsfolk', 130, 196, 'Ann Keel. A small yard and a long view. Orm scouts. I boil water. Between us the pass stays a pass.', 'Water is hot.', 'Do not block the fire.'],
    ['jor_hide', 'Jor Hide', 'hide mender', 124, 190, 'Jor Hide. I mend what the ridge tears. Kara sells the real goods. I complain about thread.', 'Thread is scarce.', 'The gate faces south.'],
    ['mav_old', 'Mav Old', 'elder', 116, 206, 'Mav Old. I came north when the line opened and I stayed because the walk back is the same walk. Sit if you bind here.', 'The fang is further.', 'This yard is the safe one.'],
  ]),
  ...pack('ashdeep', 'dwarf', [
    ['ash_guard', 'Kern Flint', 'forge guard', 100, 70, 'Kern Flint. Ashdeep is Darkbrune ground. Brightforge is a rival, not an enemy. Keep the court clear.', 'The forge is hot.', 'South is the slope.'],
    ['ash_folk', 'Nessa Coal', 'townsfolk', 140, 80, 'Nessa Coal. I walk the court because the slope is for bandits. Kell has the counter.', 'Mind the glow.', 'The Deeproad is west.'],
    ['ash_merch', 'Pell Ash', 'ore counter', 150, 90, 'Pell Ash. I do not sell. Kell does. I count carts and complain about Brightforge.', 'Ore in, iron out.', 'The gate faces north.'],
    ['ash_elder', 'Old Brenn', 'elder', 110, 96, 'Old Brenn. I remember when the mine door was shut. It is not shut. Sit the fire if you mean to fall here.', 'Stone remembers.', 'Veilspire is south.'],
  ]),
  ...pack('veilspire', 'dwarf', [
    ['mist_guard', 'Venn Rune', 'peak guard', 110, 70, 'Venn Rune. Veilspire watches. The mist is not a welcome. The court is.', 'Runes on the stone.', 'East is the high road.'],
    ['mist_folk', 'Salla Mist', 'townsfolk', 140, 80, 'Salla Mist. I walk because the peak is loud with wind. Mistra sees. I do not.', 'The wind is wet.', 'Ashdeep is north.'],
    ['mist_merch', 'Torin Pale', 'rune counter', 150, 88, 'Torin Pale. No charts from me. The seer keeps the court. I keep a walk.', 'Ink fades up here.', 'The mine is west.'],
    ['mist_elder', 'Old Haze', 'elder', 120, 96, 'Old Haze. I came up when the door opened and the mist did not stop me. Sit if you bind here.', 'The peak remembers.', 'South drops to the coast.'],
  ]),
  ...pack('bramblebrook', 'halfling', [
    ['brook_guard', 'Ned Hedge', 'hedge guard', 112, 80, 'Ned Hedge. Bramblebrook keeps its own rows and King Aldric\'s peace. The green is safe. The rows are not.', 'Mind the round doors.', 'Rats like the south gate.'],
    ['brook_folk', 'Lila Bean', 'townsfolk', 150, 80, 'Lila Bean. I walk the green because the burrows are full of drills and I am full of news, which is mostly beans.', 'Beans are up.', 'Saltmere is south.'],
    ['brook_merch', 'Tam Cooper', 'basket counter', 112, 112, 'Tam Cooper. Berry has the real counter. I have a basket and a warning about Bramblejack.', 'The boar is south.', 'Ironhollow is north.'],
    ['brook_elder', 'Aunt Moss', 'elder', 150, 100, 'Aunt Moss. I remember when the valley was only mud. Posy keeps it now. Sit the fire if you mean to fall here.', 'Small folk, long memory.', 'The wood is east.'],
  ]),
  ...pack('saltmere', 'human', [
    ['salt_guard', 'Captain Renn', 'harbor guard', 100, 70, 'Captain Renn. Lady Maren keeps this castle for King Aldric. I keep the yard. The beach is not the yard.', 'The tide is in.', 'Wreckers like the sand.'],
    ['salt_folk', 'Nia Shore', 'townsfolk', 140, 80, 'Nia Shore. I walk the cobbles because the dock smells of tar and the court smells of banners. I prefer banners.', 'Fair wind.', 'Valdoria is west.'],
    ['salt_merch', 'Col Net', 'net mender', 160, 78, 'Col Net. Pell sells. I mend. The wreckers cut more nets than fish do.', 'Thread is salt.', 'The dock faces south.'],
    ['salt_elder', 'Dessa Keel', 'elder', 110, 96, 'Dessa Keel. I have served this house since Maren was small. The king is Aldric. The coast knows it. Sit if you bind here.', 'The castle holds.', 'Bramblebrook is the river road.'],
  ]),
  ...pack('badlands', 'ogre', [
    ['bad_guard', 'Gorr Watch', 'watch guard', 100, 50, 'Gorr Watch. This yard is Grokthul. The dry ground is Zorvath. Do not mix the names.', 'Tusks in.', 'South is not ours.'],
    ['bad_folk', 'Ukk Ash', 'townsfolk', 150, 60, 'Ukk Ash. I walk the mud because the badlands are a bad place to stretch. Rukka has the watch.', 'The fire is the safe bit.', 'Hold is north.'],
    ['bad_merch', 'Yag Dry', 'hide talker', 110, 80, 'Yag Dry. No counter. Rukka sells the little things. I complain about the Zorvath.', 'Hide cracks in the sun.', 'Peaks are east.'],
    ['bad_elder', 'Old Marr', 'elder', 140, 78, 'Old Marr. I remember when this was only dust. The watch is new. The clan south is not. Sit if you mean to fall here.', 'The Grokthul chose.', 'Zorvath stays down a long while.'],
  ]),
  ...pack('deeproad', 'dwarf', [
    ['deep_guard', 'Harn Lamp', 'tunnel guard', 118, 124, 'Harn Lamp. The station is safe. The tunnels are a mine, not a road for chatting. Dorr keeps the book.', 'Lamp oil.', 'Three holds, one tunnel.'],
    ['deep_folk', 'Sella Deep', 'townsfolk', 136, 132, 'Sella Deep. I walk the station because the dark is for beetles. I have had enough beetles.', 'The glow is enough.', 'North is Brightforge.'],
    ['deep_merch', 'Kern Cart', 'ore counter', 124, 136, 'Kern Cart. I count carts. Dorr sells. Cavegrinder does not pay a toll. It takes one.', 'Ore moves.', 'East is Ashdeep.'],
    ['deep_elder', 'Old Shaft', 'elder', 140, 120, 'Old Shaft. I dug when the doors were shut. They are open. Sit the fire if a fall should bring you back under the stone.', 'Stone remembers.', 'South is Veilspire.'],
  ]),
  ...pack('tavern', 'human', [
    ['drinker_human_a', 'Nia Cup', 'drinker', 0, 0, 'Nia Cup. The mug is mine and the stool is borrowed. Sit if there is room, and do not block the door.', 'To the king.', 'This ale is honest.'],
    ['drinker_human_b', 'Col Tap', 'drinker', 0, 0, 'Col Tap. I came in out of the mud. I will leave when the mug is empty, which is not yet.', 'Another pour.', 'The lane can wait.'],
  ]),
  ...pack('tavern', 'barbarian', [
    ['drinker_barb_a', 'Hek Mead', 'drinker', 0, 0, 'Hek Mead. The hall is warm and the mug is full. That is the whole of my news.', 'Skol.', 'The yard is colder.'],
    ['drinker_barb_b', 'Vig Cup', 'drinker', 0, 0, 'Vig Cup. I drink standing. The stools are for people with less pride and better knees.', 'Cold outside.', 'Leave the keg.'],
  ]),
  ...pack('tavern', 'high_elf', [
    ['drinker_elf_a', 'Siel Cup', 'drinker', 0, 0, 'Siel Cup. The wine is pale and the talk is quieter than the street. Both are on purpose.', 'A small glass.', 'The lamps are kind.'],
    ['drinker_elf_b', 'Aer Tap', 'drinker', 0, 0, 'Aer Tap. I keep a stool by the window. The city is better when you are not walking it.', 'Pearl in the cup.', 'Mind the bar.'],
  ]),
  ...pack('tavern', 'wood_elf', [
    ['drinker_wood_a', 'Bri Cup', 'drinker', 0, 0, 'Bri Cup. Leaf-wine, and a stool that is really a root. I am not in a hurry.', 'The grove is loud.', 'Sit lightly.'],
    ['drinker_wood_b', 'Fen Tap', 'drinker', 0, 0, 'Fen Tap. I drink what the boughs spare. It tastes like rain and a little like pride.', 'Green in the cup.', 'The door is a rope.'],
  ]),
  ...pack('tavern', 'dwarf', [
    ['drinker_dwarf_a', 'Kel Cup', 'drinker', 0, 0, 'Kel Cup. Stone ale. It keeps. So do I, until the mug gives up.', 'To the hold.', 'Mind the anvil door.'],
    ['drinker_dwarf_b', 'Dur Tap', 'drinker', 0, 0, 'Dur Tap. I came up from the yard for one cup and the cup became a visit.', 'Warm stone.', 'The keg is not a seat.'],
  ]),
  ...pack('illindral', 'dark_elf', [
    ['ill_guard', 'Sen Vire', 'house guard', 90, 190, 'Sen Vire. The court is the council\'s, not a queen\'s. I walk so the gates stay doors.', 'The lamps are violet.', 'North is the night road.'],
    ['ill_folk', 'Lira Sable', 'townsfolk', 110, 200, 'Lira Sable. I live above the silk and come down for the lamps. The quarter east is trolls. They are hired, not housed in my stair.', 'Quiet street.', 'Do not block a House door.'],
    ['ill_merch', 'Pell Nocturne', 'silk runner', 150, 196, 'Pell Nocturne. Vell has the counter. I carry bolts of cloth between the Houses. The charts are his.', 'Silk does not shout.', 'The quarter smells of fen.'],
    ['ill_elder', 'Aun Dusk', 'elder', 130, 208, 'Aun Dusk. I have watched three Speakers. Veyra is the one standing. Sit if a fall should bring you back to this court.', 'The Houses remember.', 'Hares are outside, not in the yard.'],
    ['ill_quarter', 'Tok Rot', 'quarter hand', 170, 208, 'Tok Rot. I came from Rotmaw with a pack and a price. Bog sells the axe drills. The road west of the fen is this gate.', 'Coin is coin.', 'The court is not my fire.'],
    ['ill_watch', 'Mira Vire', 'gate watch', 118, 170, 'Mira Vire. North gate. The first things outside are small and not brave. Further north they are.', 'Gate is shut to weather.', 'Dark lands, then ash.'],
  ]),
  ...pack('gloomreach', 'troll', [
    ['rot_guard', 'Buk Jaw', 'camp guard', 48, 118, 'Buk Jaw. Rotmaw fire is safe. The fen is not. Gul is the chief. I am the one who says move.', 'Mud holds.', 'West is the elf city.'],
    ['rot_folk', 'Nig Bog', 'townsfolk', 80, 130, 'Nig Bog. I live by the fire because the water has teeth. Miregullet is the big one. It stays down.', 'The pot is on.', 'Toads at the south gate.'],
    ['rot_merch', 'Pud Net', 'hide scraper', 90, 140, 'Pud Net. Gnat sells. I scrape. The dark elves pay for trolls who can stand in a street.', 'Hide stinks less when dry.', 'Quarter is west.'],
    ['rot_elder', 'Old Maw', 'elder', 70, 112, 'Old Maw. I remember when Rotmaw was a pile of sticks. The council in Illindral pays us and does not rule us. Sit if you bind here.', 'The fen remembers.', 'North climbs out of the mud.'],
  ]),
  ...pack('zasar', 'zasarizian', [
    ['zas_guard', 'Hessk', 'circle guard', 108, 190, 'Hessk. I walk the circle so the gate is not the only pair of eyes. Lizards start the moment the wall stops.', 'The sand is warm.', 'Vessk wants the gate clear.'],
    ['zas_folk', 'Sessra', 'townsfolk', 150, 198, 'Sessra. I live between the halls. If you are lost, the fire is the circle, and the Scalebreak is north.', 'Mind the forge.', 'Skarn does not sell to outsiders.'],
    ['zas_merch', 'Tikk', 'hide scraper', 120, 214, 'Tikk. Kesh has the counter. I scrape hides and listen. The ferry is not in this yard. It is east, at Sunder Landing.', 'Scales dull if you ignore them.', 'North is young work.'],
    ['zas_elder', 'Old Ssk', 'elder', 156, 214, 'Old Ssk. I remember when the circle was a fire and a story about the thing under Morzul. The story is still true. The ferry is new.', 'The vault stays shut.', 'Sit if you bind here.'],
  ]),
  ...pack('sunder', 'zasarizian', [
    ['sun_guard', 'Vekk', 'fort guard', 120, 140, 'Vekk. The fort is safe. The harbor road is not. North pier is Saltmere. The southwest pier is Eldenmoor. The west road is the Scalebreak.', 'The ships are in.', 'Do not block a pier.'],
    ['sun_folk', 'Liss', 'townsfolk', 150, 160, 'Liss. I came down from Zasar to count ropes. Isk counts the ships. I count the people who miss them.', 'Salt on the stone.', 'South is the march.'],
    ['sun_merch', 'Drek', 'chandler', 100, 156, 'Drek. Brask sells from the counter. I sell rumors, and the rumor is that Morzul does not stay dead.', 'Wax is dear.', 'The west road is the Scalebreak.'],
    ['sun_elder', 'Amm', 'elder', 160, 150, 'Amm. I have watched both ferries long enough to know they come back. The Dread March does not get kinder because you waited.', 'Bind in the fort.', 'Crabs on the sand, not on the pier.'],
  ]),
  ...pack('morzul', 'zasarizian', [
    ['mor_guard', 'Korr', 'camp guard', 100, 220, 'Korr. The camp is safe. The throne road is not. Vaelen sits the north, and he is a long time returning.', 'The lamps stay lit.', 'Read the stones.'],
    ['mor_folk', 'Sill', 'townsfolk', 150, 218, 'Sill. I sleep in the camp because the city above does not sleep. The seal to the east of the road is not a door.', 'Ash on the bread.', 'Vel can read it. I cannot.'],
    ['mor_merch', 'Pekk', 'water carrier', 124, 228, 'Pekk. Nim has the counter. I carry water and do not carry anyone to the throne.', 'The well is south.', 'Knights on the climb.'],
    ['mor_elder', 'Old Vess', 'elder', 160, 226, 'Old Vess. I came to see if the Kharn were right. They were. Something older than the gods is under the seal. Vaelen is only the king on top of it.', 'The chasm stays shut.', 'Sit if a fall should bring you here.'],
  ]),
  ...pack('tavern', 'ogre', [
    ['drinker_ogre_a', 'Gug Cup', 'drinker', 0, 0, 'Gug Cup. The mug is small. I make do. The fire is the point.', 'Big swallow.', 'Leave the pit door.'],
    ['drinker_ogre_b', 'Mok Tap', 'drinker', 0, 0, 'Mok Tap. I stand because the stools are a joke. The drink is not.', 'Mud and malt.', 'The yard is safe.'],
  ]),
];

