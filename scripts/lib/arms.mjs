// Weapons worth going after from 40 to 60, against what the character holds. Pure functions, no files and no network.
// Blizzard's data leaves out the spell power that caster weapons have in Forever, so it is written down here. It is from
// item databases that read the game's files (rankedboost.com, outof.games, Wowhead) and guides that agree with them
// (conquestcapped.com, 60.tools), all Dec 2026. Drop chances are players' counts, and some are still from Classic.

// Worn or wanted: [spell power, item level]
export const POWER = {
  6505: [26, 24], 271803: [48, 42], 279886: [48, 42], 20035: [60, 52], 7714: [44, 39], 7713: [44, 39], 274998: [52, 45], 249453: [56, 50], 17719: [60, 53], 7757: [51, 37], 221344: [16, 55], 15981: [16, 47],
};
const MAGRAM = [92743, 92841, 92844, 92846, 92847, 92873, 92893, 92894, 93066, 93072, 93129, 93188, 93196];
const DROWNED = [629, 95748, 95770, 95775, 96078];
const WAND = [1947, 1948, 1949, 1950, 1951, 1952];

// The way up: each step is what both hands hold together.
const STEPS = [
  { needs: 35, power: 48, items: [271803], names: ["Greatstaff of the Necrokhans"], stats: "+48 spell power, +12 Intellect, +16 Stamina, +6 Spirit", quests: MAGRAM,
    text: ["Free, from the Magram in Desolace, and every quest on the way counts for Loremaster. For A Conqueror's Crown, the helm is in a crypt in the Badlands, around 57, 40.", "A level 38 druid did the whole chain alone. The last enemies are level 42 to 45, so a friend helps, and keep away from the Corpsefeeders. Hold on to five Carved Centaur Totems, because Corrupting Tears needs them."] },
  { needs: 42, power: 64, items: [279886, 221344], names: ["Sacrificial Sword", "Personal Spellbook"], stats: "Sword: +48 spell power, +8 Stamina, +5 Spirit. Book: +16 spell power, +9 Intellect", quests: [...DROWNED, 82084],
    text: ["The sword is from Kin'weelay's quests at Grom'gol. One of them needs a group for the Drowned City, where you rub four tablets.", "The book is a mage quest at 42, from Owen Thadd in the Undercity: a quill from owlbeasts in the Hinterlands, 5 resin from the Zukk'ash in Feralas, and 8 papyrus from the zombies in Zul'Farrak, so bring a group there too.", "Archibald in the Undercity teaches swords for about 10s, if you can't hold one yet."] },
  { needs: 50, power: 76, items: [20035, 221344], names: ["Glacial Spike"], stats: "+60 spell power, +4 Intellect, next to your Personal Spellbook", quests: [8251, 8252, 8253],
    text: ["A dagger from the mage quests at 50. Archmage Xylem in Azshara sends you for dust and coral, then to Morphaz in the Temple of Atal'Hakkar, with a group. No luck needed: you always get it."] },
];
// Other ways to more power, by the level they open at.
const OTHERS = [
  { id: 7757, two: true, needs: 32, name: "Windweaver Staff", stats: "+51 Arcane damage, +17 Stamina", buy: true, text: "The quick way: buy it and equip it. It's about as strong as the Greatstaff, but only for Arcane, and you can't sell it on once you've worn it." },
  { id: 7714, needs: 34, name: "Hypnotic Blade", stats: "+44 spell power, +8 Intellect, +3 Spirit", how: "Scarlet Monastery, Library", text: "Arcanist Doan, level 37, drops it about 3 times in 10. The book for your wand quest is in the same wing." },
  { id: 274998, needs: 40, name: "Shadowlight Athame", stats: "+52 spell power, +5 Intellect, +9 Stamina", how: "Krol'dok Stronghold", text: "From Twilight Commander Zarmok, the second boss in Riverglades' dungeon. A little better than the Sacrificial Sword." },
  { id: 15981, off: true, needs: 42, name: "Lunar Sphere of Arcane Wrath", stats: "+16 Arcane damage", how: "Auction house", text: "For your other hand once you hold a sword or dagger, until you have the Personal Spellbook. Look for that exact ending: Lunar Spheres started at about 1g on December 31, and the ending can change the price." },
  { id: 249453, two: true, needs: 45, name: "Radiant Staff", stats: "+56 spell power, +19 Intellect, +19 Stamina", how: "You can make it", craft: true, text: "Your Enchanting is high enough. Beneris, by the Crossroads, sells the formula for 120 Merchant's Favor once you're Friendly with Durotar Supply and Logistics. Favor comes from filled supply crates." },
  { id: 17719, needs: 48, name: "Inventor's Focal Sword", stats: "+60 spell power, +14 critical strike", how: "Maraudon", text: "Tinkerer Gizlock drops it about 1 time in 3. As strong as the Glacial Spike, if you're there first." },
];
const WANDS = [
  { id: 249144, needs: 37, dps: 34, name: "Twisted Nether Wand", stats: "+6 spell power", buy: true, text: "Cheap, and it will do until the next one. Wands only finish enemies off, so there's no need to pay more." },
  { id: 11263, needs: 30, dps: 37.3, name: "Nether Force Wand", stats: "+9 Arcane damage, +3 Intellect", quests: WAND, how: "Mage quest", text: "Your mage trainer sends you to Tabetha in Dustwallow Marsh. She wants 10 totem sticks from Arathi's Witherbark trolls, a jade, and a book from the Scarlet Monastery's Library that Magus Tirth in Thousand Needles tells you about. Pick this one of the three." },
  { id: 18338, needs: 54, dps: 58.4, name: "Wand of Arcane Potency", stats: "+16 Arcane damage", buy: true, text: "It more than makes up for every wand before it, so don't pay for one in between." },
];
export const ITEMS = [...new Set([...STEPS.flatMap((s) => s.items), ...OTHERS.map((o) => o.id), ...WANDS.map((w) => w.id), 6505])];
export const TO_BUY = [...OTHERS, ...WANDS].filter((x) => x.buy).map((x) => x.id);

const number = (texts, word) => (texts ?? []).reduce((n, t) => n + (new RegExp(`\\+(\\d+) ${word}`, "i").exec(t)?.[1] ?? 0) * 1, 0);

// A weapon's spell power where Blizzard's data has none: written down above, or what the character sheet has more than the gear.
export function hidden(gear, sheet) {
  const hands = gear.filter((g) => g.type === "MAIN_HAND");
  if (!hands.length || number(hands[0].stats, "Spell Power")) return null;
  const known = POWER[hands[0].id]?.[0], rest = (sheet ?? 0) - gear.reduce((n, g) => n + number(g.stats, "Spell Power"), 0);
  return known ?? (rest >= 15 && rest <= 130 ? rest : null);
}

export function arms({ gear, level, sheet, done, quests, prices, icon, standing, plan, make, enchanting }) {
  const hand = (type) => gear.find((g) => g.type === type), main = hand("MAIN_HAND"), off = hand("OFF_HAND"), wand = hand("RANGED");
  const bonus = (g) => number(g?.stats, "Spell Power") + number(g?.stats, `${plan} Damage`);
  const inMain = Math.max(bonus(main), hidden(gear, sheet) ?? 0), inOff = bonus(off), holds = inMain + inOff;
  const worn = new Set(gear.map((g) => g.id)), left = Object.fromEntries(quests.map((q) => [q.id, q]));
  // Where a chain of quests stands: how many are left, and which one can be done next.
  const way = (ids) => {
    if (!ids) return {};
    const open = ids.filter((id) => left[id]), next = open.map((id) => left[id]).find((q) => q.s === "log") ?? open.map((id) => left[id]).find((q) => q.s === "open");
    return { left: open.length, total: ids.length, next: next && { id: next.id, name: next.name, log: next.s === "log" || undefined, from: next.from, zone: next.zone } };
  };
  const over = (ids) => ids && done.has(ids.at(-1)); // the reward has been picked
  const steps = STEPS.filter((s) => s.power > holds).map((s) => ({ ...s, items: undefined, quests: undefined, icons: s.items.slice(0, s.names.length).map(icon), ids: s.items.slice(0, s.names.length), ready: level >= s.needs, ...way(s.quests) }));
  // A staff has to beat both hands together, a one-hander or an off-hand only what it takes the place of.
  const better = (o) => POWER[o.id][0] > (o.two ? holds : o.off ? inOff : inMain);
  const others = OTHERS.filter((o) => !worn.has(o.id) && better(o) && !(o.craft && enchanting < 220))
    .map((o) => ({ ...o, icon: icon(o.id), price: o.buy ? prices[o.id]?.low : undefined, make: o.craft ? make(o.id) : undefined, short: o.craft && standing < 3000 ? 3000 - standing : undefined }));
  const dps = Number(/([\d.]+)/.exec(wand?.dps ?? "")?.[1] ?? 0);
  const wands = WANDS.filter((w) => !worn.has(w.id) && w.dps > dps && !over(w.quests)).map((w) => ({ ...w, quests: undefined, icon: icon(w.id), price: w.buy ? prices[w.id]?.low : undefined, ...way(w.quests) }));
  return { holds, holding: [main?.name, off?.name].filter(Boolean), wand: wand && { name: wand.name, dps }, steps, others, wands };
}
