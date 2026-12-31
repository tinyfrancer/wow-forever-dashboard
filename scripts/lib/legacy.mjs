// Legacy Points: all 65 challenges, which ones Blizzard says are done, how far the rest are, and what to do for each.
// Names, criteria and progress are Blizzard's. The advice is from players' guides (Dec 2026).
// Pure functions, no files and no network.
import { DUNGEON_LEVELS, DUNGEON_NOTES, DUNGEON_WAYS, EASY_ALONE, FINAL_BOSS, TRY_ALONE } from "./dungeons.mjs";

export const SPEND = 16; // the most one character can spend
const REWARDS = [[15, "a toy Ironforge rifle"], [25, "a Spectral Bear Cub to follow you"], [40, "the Spectral Bear Tabard"], [55, "the Spectral Bear to ride"]];
const CLASSES = ["Druid", "Hunter", "Mage", "Paladin", "Priest", "Rogue", "Shaman", "Warlock", "Warrior"];
const CRAFTS = { Alchemy: "Alchemist", Blacksmithing: "Blacksmith", Enchanting: "Enchanter", Engineering: "Engineer", Leatherworking: "Leatherworker", Tailoring: "Tailor" };
const LEVELS = [["Novice", 25], ["Experienced", 45], ["Master", 60]];
const SKILLS = [["Journeyman", 150], ["Expert", 225], ["Artisan", 300]];
const TIERS = ["Novice Spelunker", "Experienced Spelunker", "Master Spelunker"];
// What a rank takes in all, from the start of a season. A battleground win gives 100 of these and a loss 25.
const RANKS = [["Rank 3", "Sergeant", 2700], ["Rank 7", "Blood Guard", 8400], ["Rank 10", "Champion", 14250], ["Rank 13", "Warlord", 21750], ["Rank 14", "High Warlord", 24750]];
const GROUNDS = [["Alterac Valley", "Frostwolf Clan"], ["Arathi Basin", "The Defilers"], ["Warsong Gulch", "Warsong Outriders"], ["Darkspear Islands", "Darkspear Raiders"]];
const WEEKS = [4, 7, 10];
const AT_60 = [
  ["Lord Valthalak Laid to Rest", "From level 58: Mokvar in Orgrimmar starts it, and it ends with Saving the Best for Last. You trade in your class's dungeon set along the way."],
  ["Conqueror of the Deeps", "All eight bosses of the Barrow Deeps challenge, a raid for 10 on Mount Hyjal."],
  ["Conqueror of the Wilds", "All 13 bosses of Hyjal Summit, a raid for 20."],
  ["Conqueror of the Lair", "Onyxia, a raid for 40 that needs its own quest line first."],
];
// Not among the challenges Blizzard's data lists for this character, so they are ticked by hand until it does.
const UNLISTED = new Set([...WEEKS.map((w) => `Field of Honor: Week ${w}`), "Conqueror of the Lair"]);

const plain = (name) => name.replace(/^The /, "");
export const dungeonOf = (part) => Object.keys(DUNGEON_LEVELS).find((d) => part.includes(plain(d)));

// What the cheapest plan costs as far as `need`, a part of a step counted by its points.
export function costTo(plan, need) {
  if (!plan?.steps?.length || (plan.reached ?? 300) < need) return null;
  let cost = 0;
  const crafts = [];
  for (const s of plan.steps) {
    if (s.from >= need) break;
    const part = (Math.min(need, s.to) - s.from) / (s.to - s.from);
    cost += (s.mats - s.back) * part + (s.learn?.fee ?? 0);
    crafts.push({ id: s.item ?? s.id, kind: s.item ? "item" : "spell", name: s.name, times: Math.ceil(s.crafts * part - 1e-6), learn: s.learn?.fee });
  }
  for (const k of plan.ranks) if (k.last < need) cost += k.fee;
  return { cost, crafts };
}

export function legacyBook({ achievements, mine, level, skills, className, zones, reputations }) {
  const byName = new Map(Object.entries(achievements).map(([id, a]) => [a.name, { id: Number(id), ...a }]));
  const have = new Map(mine.map((a) => [a.id, a]));
  const own = (name) => have.get(byName.get(name)?.id);
  const at = (name) => own(name === "Explorer" ? "Explore Azeroth" : name)?.completed_timestamp;
  const next = [], further = [], fields = [], others = { classes: [], crafts: [] }, all = [];
  // One challenge: on the list it belongs to, unless it is done.
  const put = (list, a) => { all.push(a.name); if (!at(a.name)) list.push(a); };

  // The next rank of each kind goes first, the ones behind it further down.
  const ranks = (who, steps, fill) => { let first = true; for (const [rank, need] of steps) { const name = `${rank} ${who}`, done = at(name); put(first ? next : further, { name, ...fill(need) }); if (!done) first = false; } };
  for (const c of CLASSES) {
    if (c === className) ranks(c, LEVELS, (need) => ({ kind: "level", share: level / need, so: `${level} of ${need}`, left: `${need - level} level${need - level === 1 ? "" : "s"} to go`, text: `Reach level ${need}.` }));
    else { others.classes.push({ name: c, steps: LEVELS.map(([rank]) => `${rank} ${c}`) }); all.push(...others.classes.at(-1).steps); }
  }
  for (const [craft, who] of Object.entries(CRAFTS)) {
    const k = skills.find((x) => x.name === craft);
    if (k) ranks(who, SKILLS, (need) => {
      const way = costTo(k.plan, need);
      return { kind: "craft", share: Math.min(1, k.points / need), craft, left: `${need - k.points} ${craft} points to go`, cost: way?.cost, crafts: way?.crafts, train: k.cap < need ? k.cap : undefined };
    });
    else { others.crafts.push({ name: craft, steps: SKILLS.map(([rank]) => `${rank} ${who}`) }); all.push(...others.crafts.at(-1).steps); }
  }

  const spelunker = [];
  let near = 0;
  for (const name of TIERS) {
    const got = new Set((own(name)?.criteria?.child_criteria ?? []).filter((c) => c.is_completed).map((c) => c.id));
    const parts = (byName.get(name)?.criteria ?? []).map((c) => {
      const d = dungeonOf(c.name), [boss, last] = FINAL_BOSS[c.name] ?? [], [low, high, where] = DUNGEON_LEVELS[d] ?? [];
      return { name: c.name, done: got.has(c.id) || Boolean(at(name)) || undefined, dungeon: d, boss, last, low, high, where, ...DUNGEON_WAYS[d], note: DUNGEON_NOTES[d], tryAt: last && last + TRY_ALONE, easyAt: last && last + EASY_ALONE };
    });
    const left = parts.filter((p) => !p.done);
    if (!at(name)) spelunker.push({ name, missing: left.map((p) => p.name) });
    // Two lists at a time: the one he's on and the one after it.
    put(!at(name) && near++ < 2 ? next : further, {
      name, kind: "dungeons", share: parts.length ? 1 - left.length / parts.length : 0, so: `${parts.length - left.length} of ${parts.length}`,
      left: left.length > 2 ? `${left.length} of ${parts.length} dungeons to go` : `Left: ${left.map((p) => p.name).join(" and ")}`,
      parts: parts.sort((x, y) => (x.last ?? x.high) - (y.last ?? y.high)),
    });
  }

  const areas = zones.reduce((n, z) => n + z.total, 0), found = zones.reduce((n, z) => n + z.found, 0), open = zones.filter((z) => z.missing.length);
  put(next, { name: "Explorer", kind: "map", share: areas ? found / areas : 0, so: `${zones.length - open.length} of ${zones.length}`, left: `${open.length} of ${zones.length} zones to finish`, text: "Every zone of both continents, all on one character. What each zone still hides is under Hero, then Explored." });

  for (const [name, text] of AT_60) put(further, { name, text });
  for (const [name, title, points] of RANKS) put(fields, { name, title, text: `${points.toLocaleString("en-US")} rank points in one season, about ${Math.ceil(points / 100)} wins.` });
  for (const [ground, faction] of GROUNDS) {
    const r = reputations.find((x) => x.name === faction || `The ${x.name}` === faction);
    put(fields, { name: `Master of ${ground}`, text: `Exalted with ${faction.replace(/^The /, "the ").replace(/^(Frost|War|Dark)/, "the $1")}. ${r ? `You're at ${Math.max(0, r.raw).toLocaleString("en-US")} of 42,000.` : "Not started."}` });
  }
  for (const w of WEEKS) put(fields, { name: `Field of Honor: Week ${w}`, text: `The week ${w} quest from Wizzik Dustfizz in Gadgetzan, from level 60.` });

  for (const list of [further, fields]) for (const a of list) if (UNLISTED.has(a.name)) a.byHand = true;
  next.sort((a, b) => b.share - a.share);
  const earned = all.filter(at).map((name) => ({ name, at: at(name) })).sort((a, b) => a.at - b.at);
  return { total: all.length, spend: SPEND, rewards: REWARDS, earned, picks: picks(next, level), next, further, fields, others, spelunker };
}

// What to do next, best first: a craft rank that costs pocket money, dungeons that are easy alone by now, one with a part
// that is, then the closest. The page takes the first that isn't a craft the player has put on hold.
const POCKET = 50000;
function picks(next, level) {
  const cheap = next.filter((a) => a.kind === "craft" && a.cost != null && a.cost <= POCKET).sort((a, b) => a.cost - b.cost);
  const easy = (p) => !p.done && p.easyAt && level >= p.easyAt, caves = next.filter((a) => a.kind === "dungeons");
  const best = [...cheap, ...caves.filter((a) => a.parts.every((p) => p.done || easy(p))), ...caves.filter((a) => a.parts.some(easy)), ...next.filter((a) => a.kind !== "craft"), ...next];
  return [...new Set(best.map((a) => a.name))];
}
