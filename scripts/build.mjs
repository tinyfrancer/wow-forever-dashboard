// Turns the raw API files into the one small file the page reads: site/data.json.
// Runs without network access, so you can run it locally: node scripts/build.mjs
import { readFile, writeFile } from "node:fs/promises";
import { costs, dungeons, toSell, upgrades } from "./lib/extras.mjs";
import { DUNGEON_LEVELS, DUNGEON_NOTES, DUNGEON_WAYS, EASY_ALONE, LAST_BOSS, TRY_ALONE } from "./lib/dungeons.mjs";
import { dungeonOf, legacyBook } from "./lib/legacy.mjs";
import { chance, planner } from "./lib/plan.mjs";
import { apart, haul, purse, road, uldaman } from "./lib/sixty.mjs";
import { arms, hidden, POWER } from "./lib/arms.mjs";
import { talentPlan, TREE } from "./lib/talents.mjs";
import { goalFor, MAX_LEVEL, questList, questXp, routes, xpForLevel, xpTo as xpBetween, ZONES } from "./lib/route.mjs";

const load = async (name, fallback) => {
  try {
    return JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), "utf8"));
  } catch {
    return fallback;
  }
};
const raw = (name) => load(`raw/${name}`, {});
const ref = async (name) => (await load(`ref/${name}`, { entries: {} })).entries;

const [profile, stats, equipment, specs, professions, reps, quests, done, achievements, lifetime, mounts, pets] =
  await Promise.all(
    ["profile", "statistics", "equipment", "specializations", "professions", "reputations", "quests",
     "quests-completed", "achievements", "achievement-statistics", "mounts", "pets"].map(raw)
  );
const [questRef, achRef, itemRef, spellRef, recipes, goods] = await Promise.all(["quests", "achievements", "items", "spells", "recipes", "goods"].map(ref));
const status = await load("status", {});
const history = await load("history", []);
const level = profile.level;
// From scripts/quests.mjs. Without it the page still works, but has no route and shows full quest XP.
const near = await load("../cache/quests", {});
const nearby = near.character === profile.id && near.level === level ? near : { quests: [] };
const questLevel = Object.fromEntries(nearby.quests.map((q) => [q.id, q.lvl]));

const xpTo = (level) => {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpForLevel(l);
  return total;
};
const totalXp = xpTo(MAX_LEVEL);
const xpAt = (level, xp) => (xpTo(level) + (level < MAX_LEVEL ? xp : 0));

// ---------- exploration ----------
const progress = Object.fromEntries((achievements.achievements ?? []).map((a) => [a.id, a]));
const zones = [];
for (const [continent, id] of [["Eastern Kingdoms", 62353], ["Kalimdor", 62355]]) {
  for (const zone of achRef[id]?.criteria ?? []) {
    const a = achRef[zone.achievement];
    if (!a?.criteria?.length) continue;
    const mine = progress[zone.achievement];
    const found = new Set((mine?.criteria?.child_criteria ?? []).filter((c) => c.is_completed).map((c) => c.id));
    const missing = mine?.completed_timestamp ? [] : a.criteria.filter((c) => !found.has(c.id)).map((c) => c.name);
    zones.push({
      name: a.name.replace(/^Explore /, ""),
      continent,
      total: a.criteria.length,
      found: a.criteria.length - missing.length,
      missing,
    });
  }
}
const zoneByName = Object.fromEntries(zones.map((z) => [z.name, z]));

// ---------- quest log, grouped by the zone Blizzard files each quest under ----------
const groups = {};
for (const q of quests.in_progress ?? []) {
  const r = questRef[q.id] ?? {};
  const zone = r.zone ?? r.category ?? "Elsewhere";
  const full = r.xp ?? 0;
  (groups[zone] ??= []).push({ id: q.id, name: q.name, xp: questXp(full, questLevel[q.id], level), full, type: r.type });
}
const places = Object.entries(groups)
  .map(([name, list]) => ({
    name,
    dungeon: list.every((q) => q.type === "Dungeon"),
    xp: list.reduce((n, q) => n + q.xp, 0),
    quests: list.sort((a, b) => b.xp - a.xp),
    missing: zoneByName[name]?.missing ?? [],
    completed: (done.quests ?? []).filter((q) => questRef[q.id]?.zone === name).length,
  }))
  .sort((a, b) => b.xp - a.xp);

// ---------- the way to the next goal ----------
let route = null;
try {
  const goal = goalFor(level);
  const known = new Set(Object.entries(ZONES).filter(([, z]) => zoneByName[z.name]?.found).map(([id]) => Number(id)));
  const options = goal && nearby.quests.length ? routes(nearby.quests, { level, xp: profile.experience, goal, known, spare: 25000 }) : [];
  if (options.length) {
    const used = new Set(options.flatMap((o) => o.steps.map((s) => s.zone)));
    route = {
      goal,
      left: xpBetween({ level, xp: profile.experience }, goal),
      // XP to each level on the way, so the page can say where a level comes.
      dings: Array.from({ length: goal - level }, (_, i) => [level + i + 1, xpBetween({ level, xp: profile.experience }, level + i + 1)]),
      quests: questList(nearby.quests, options),
      options,
      zones: Object.fromEntries([...used].map((id) => [id, { name: ZONES[id].name, places: ZONES[id].places, shape: nearby.shapes[id] }])),
    };
  }
} catch (err) {
  console.error("No route:", err);
}

// ---------- professions ----------
const skills = ["primaries", "secondaries"].flatMap((kind) =>
  (professions[kind] ?? []).map((p) => {
    const t = p.tiers?.[0] ?? p;
    return {
      id: p.profession.id,
      name: p.profession.name,
      points: t.skill_points,
      cap: t.max_skill_points,
      recipes: t.known_recipes?.length ?? 0,
      primary: kind === "primaries",
    };
  })
);

// ---------- reputations ----------
const NEXT = { Hated: "Hostile", Hostile: "Unfriendly", Unfriendly: "Neutral", Neutral: "Friendly", Friendly: "Honored", Honored: "Revered", Revered: "Exalted" };
const reputations = (reps.reputations ?? [])
  .map(({ faction, standing: s }) => ({
    name: faction.name, standing: s.name, next: NEXT[s.name], value: s.value, max: s.max, raw: s.raw,
  }))
  .sort((a, b) => b.raw - a.raw);

// ---------- things that are nearly finished ----------
const close = [];
for (const r of reputations) {
  if (r.raw >= 0 && r.next && r.max && r.value / r.max >= 0.7) {
    close.push({ kind: "reputation", title: `${r.next} with ${r.name}`, left: `${(r.max - r.value).toLocaleString("en-US")} reputation to go`, share: r.value / r.max });
  }
}
for (const z of zones) {
  if (z.missing.length && z.found / z.total >= 0.7) {
    close.push({ kind: "exploration", title: `Explore ${z.name}`, left: `Still to find: ${z.missing.join(", ")}`, share: z.found / z.total });
  }
}
for (const a of achievements.achievements ?? []) {
  const r = achRef[a.id];
  // The ones that pay a Legacy Point have their own list.
  if (!r || a.completed_timestamp || /^Explore /.test(r.name) || /Legacy Point/.test(r.reward ?? "")) continue;
  const parts = a.criteria?.child_criteria ?? [];
  if (r.criteria.length > 1) {
    const got = new Set(parts.filter((c) => c.is_completed).map((c) => c.id));
    const missing = r.criteria.filter((c) => !got.has(c.id));
    const share = got.size / r.criteria.length;
    if (missing.length && share >= 0.6) {
      const names = missing.map((c) => (groups[c.name] ? `${c.name} (you have a quest there)` : c.name));
      close.push({ kind: "achievement", title: r.name, left: `Still to do: ${names.join(", ")}`, share });
    }
  } else if (r.criteria.length === 1 && /Skill$/.test(r.criteria[0].name)) {
    const have = parts[0]?.amount ?? 0;
    const need = r.criteria[0].amount;
    if (have / need >= 0.7) {
      close.push({ kind: "profession", title: r.name, left: `${need - have} skill points to go`, share: have / need });
    }
  }
}
close.sort((a, b) => b.share - a.share);

// ---------- gear, talents, stats ----------
const gear = (equipment.equipped_items ?? []).map((e) => ({
  id: e.item.id,
  slot: e.slot.name,
  type: e.slot.type,
  name: e.name,
  quality: e.quality?.type?.toLowerCase(),
  level: itemRef[e.item.id]?.level ?? POWER[e.item.id]?.[1],
  icon: itemRef[e.item.id]?.icon,
  stats: (e.stats ?? []).map((s) => s.display.display_string),
  effects: (e.spells ?? []).map((s) => s.description),
  dps: e.weapon?.dps?.display_string,
  cosmetic: ["SHIRT", "TABARD"].includes(e.slot.type),
}));
// Blizzard's data leaves out a caster weapon's spell power.
const extra = hidden(gear, stats.spell_power);
if (extra) gear.find((g) => g.type === "MAIN_HAND").stats.push(`+${extra} Spell Power`);

const active = (specs.specialization_groups ?? []).find((g) => g.is_active) ?? {};
const talents = (active.specializations ?? []).map((s) => ({
  tree: s.specialization.name,
  points: s.spent_points ?? 0,
  talents: (s.talents ?? []).map((t) => ({
    name: t.talent.name,
    rank: t.talent_rank,
    spell: t.spell_tooltip?.spell?.id,
    icon: spellRef[t.spell_tooltip?.spell?.id]?.icon,
    description: t.spell_tooltip?.description,
  })),
}));
const mainTree = [...talents].sort((a, b) => b.points - a.points)[0]?.tree;

// ---------- to make, to sell, to aim for ----------
// Auction prices older than half a day would mislead, so they are left out.
const market = await load("../cache/prices", {});
const fresh = Date.now() - Date.parse(market.at) < 12 * 3600e3;
const prices = fresh ? market.prices : {};
const stock = { recipes: Object.fromEntries((professions.primaries ?? []).flatMap((p) => p.tiers?.[0]?.known_recipes ?? []).filter((r) => recipes[r.id]).map((r) => [r.id, recipes[r.id]])), goods, sold: near.sold ?? [], prices };
const cost = costs(stock);
const days = await load("prices", []);
const CLOTH = { 2589: "Linen Cloth", 2592: "Wool Cloth", 4306: "Silk Cloth", 4338: "Mageweave Cloth", 14047: "Runecloth", 14256: "Felcloth", 14342: "Mooncloth" };
const craft = {
  upgrades: upgrades({ ...stock, gear, level, tree: TREE }, cost),
  sell: fresh ? toSell(stock, cost) : [],
  cloth: Object.entries(CLOTH).filter(([id]) => prices[id]).map(([id, name]) => ({ id: Number(id), name, each: prices[id].twenty, amount: prices[id].amount, was: days.find((d) => d[id] && d.day !== days.at(-1).day)?.[id], since: days[0]?.day })),
  at: fresh ? market.at : null,
};

// ---------- every profession to 300 ----------
// From the recipe book fetch.mjs reads, the names quests.mjs finds and today's prices. Without the book there is no plan.
const crafts = await load("../cache/book", null), people = await load("../cache/people", {});
const CATCHES = [ // fishing costs nothing, so it gets places instead: raiddex.com and theforeverguides.com, both for Forever
  { from: 1, to: 75, name: "The Tirisfal and Silverpine coast" },
  { from: 75, to: 150, name: "Any Horde city, or the Barrens coast" },
  { from: 150, to: 225, name: "Stranglethorn Vale, by Grom'gol", text: "At 225 nothing gets away there. Dustwallow Marsh and Desolace are the same difficulty." },
  { from: 225, to: 300, name: "Tanaris, by Steamwheedle Port", text: "Feralas and the Hinterlands are the same difficulty." },
];
let learn = null; // finds the cheapest plan, for the parts below that ask what else a craft could cost
try {
  if (crafts) {
    const names = await ref("materials");
    crafts.names = { ...Object.fromEntries(Object.values(crafts.recipes).filter((r) => r.item).map((r) => [r.item, r.name])), ...Object.fromEntries(Object.entries(goods).map(([id, g]) => [id, g.name])), ...Object.fromEntries(Object.entries(names).map(([id, m]) => [id, m.name])) };
    const { plan, both } = planner({ book: crafts, prices, people, level });
    if (fresh) learn = plan;
    const lines = Object.fromEntries(Object.values(crafts.recipes).filter((r) => r.item && chance(r.band, skills.find((x) => x.id === r.line)?.points ?? 0) > 0).map((r) => [r.item, r]));
    for (const x of craft.sell) { const r = lines[x.id]; if (r) x.skill = { name: skills.find((k) => k.id === r.line).name, chance: chance(r.band, skills.find((k) => k.id === r.line).points) }; }
    craft.both = [];
    for (const k of skills) {
      if (k.points >= 300) continue;
      if (k.name === "Fishing") { k.places = CATCHES.filter((c) => c.to > k.points).map((c) => ({ ...c, from: Math.max(c.from, k.points) })); continue; }
      if (!fresh || !crafts.ranks[k.id]) continue;
      k.plan = plan(k.id, k.points, k.cap);
      craft.both.push(...both(k.id, k.points).map((b) => ({ ...b, gain: craft.sell.find((x) => x.id === b.item)?.keep ?? b.gain, skill: k.name })));
    }
    craft.both.sort((a, b) => b.gain - a.gain);
  }
} catch (err) {
  console.error("No profession plan:", err);
  for (const k of skills) delete k.plan;
}
craft.apart = skills.some((k) => k.name === "Enchanting") ? apart(prices, level) : [];
const { spelunker, ...points } = legacyBook({ achievements: achRef, mine: achievements.achievements ?? [], level, skills, className: profile.character_class?.name, zones, reputations });
const groupQuests = nearby.quests.map((q) => ({ ...q, now: questXp(q.xp, q.lvl, level) }));
const delves = dungeons(groupQuests, spelunker, level);

// ---------- the Loremaster book ----------
// From scripts/quests.mjs, in a file of its own: the page fetches it when its tab is opened.
const book = await load("../cache/ledger", {});
const lore = book.character === profile.id && book.level === level ? book : null;
if (lore) {
  // A dungeon can be worth the trip with no quest in it, when a Spelunker challenge still needs its last boss.
  const counts = {};
  for (const a of spelunker) for (const part of a.missing) { const d = dungeonOf(part); if (d && !(counts[d] ??= []).includes(a.name)) counts[d].push(a.name); }
  for (const name of Object.keys(counts)) if (!lore.groups.some((g) => g.name === name)) lore.groups.push({ name, kind: "dungeon", done: 0, gone: 0, quests: [] });
  for (const g of lore.groups) {
    if (g.kind !== "dungeon") continue;
    const [low, high, where] = DUNGEON_LEVELS[g.name], boss = LAST_BOSS[g.name];
    Object.assign(g, { low, high, where, note: DUNGEON_NOTES[g.name], counts: counts[g.name], ...DUNGEON_WAYS[g.name] });
    if (boss) Object.assign(g, { boss, tryAt: boss + TRY_ALONE, easyAt: boss + EASY_ALONE });
  }
  const mine = new Set(lore.groups.map((g) => g.name));
  lore.none = Object.entries(DUNGEON_LEVELS).filter(([name, [low]]) => !mine.has(name) && low <= level).map(([name]) => name);
}

// ---------- the road to 60 ----------
// The book knows every quest left, so without it there is no road, and the gold plan does without quest coin.
let sixty = null, gold = null, trip = null;
try {
  const rewards = await ref("rewards");
  const way = lore && level < MAX_LEVEL ? road({ groups: lore.groups, spelunker, level, xp: profile.experience, route, dungeonOf, rewards }) : null;
  if (way) sixty = { stages: way.stages, after: way.after, lessons: way.lessons };
  gold = purse({ level, xp: level < MAX_LEVEL ? profile.experience : 0, history, pays: way?.pays ?? {}, sell: craft.sell, reputations, plan: learn, tailoring: learn && skills.find((k) => k.name === "Tailoring") });
  if (lore) {
    gold.all = haul(lore, rewards);
    // For the next look at Blizzard's data.
    await writeFile(new URL("../data/ref/rewards-wanted.json", import.meta.url), JSON.stringify(lore.groups.flatMap((g) => g.quests.map((q) => q.id)).sort((a, b) => a - b)));
  }
  if (crafts) trip = uldaman({ book: crafts, plan: learn ?? (() => ({ steps: [] })), skill: skills.find((k) => k.name === "Enchanting"), level, group: lore?.groups.find((g) => g.name === "Uldaman"), name: (id) => crafts.names?.[id] });
} catch (err) {
  console.error("No road to 60:", err);
}
// What a quest brings at this level, for the ones within reach. The full figures are only needed here.
if (lore) {
  const pays = await ref("rewards");
  for (const g of lore.groups) for (const q of g.quests) {
    const near = q.s === "log" || q.s === "open";
    if (near && q.xp) q.now = questXp(questRef[q.id]?.xp ?? q.xp, q.lvl, level);
    if (near && pays[q.id]?.coin) q.coin = pays[q.id].coin;
    if (near && pays[q.id]?.items) q.sells = pays[q.id].items;
    delete q.xp;
  }
}
await writeFile(new URL("../site/lore.json", import.meta.url), JSON.stringify(lore));

// ---------- talents to take and weapons to go for ----------
const plan = talentPlan({ level, talents, icon: (id) => spellRef[id]?.icon });
const weapons = arms({
  gear, level, plan: TREE, sheet: stats.spell_power, prices, icon: (id) => itemRef[id]?.icon,
  done: new Set((done.quests ?? []).map((q) => q.id)), quests: lore?.groups.flatMap((g) => g.quests) ?? [],
  standing: reputations.find((r) => r.name === "Durotar Supply and Logistics")?.raw ?? 0,
  enchanting: skills.find((k) => k.name === "Enchanting")?.points ?? 0,
  make: (id) => { // what the materials cost, when all of them have a price
    const parts = Object.values(crafts?.recipes ?? {}).find((r) => r.item === id)?.parts;
    return parts?.every(([i]) => prices[i]) ? parts.reduce((n, [i, amount]) => n + prices[i].twenty * amount, 0) : undefined;
  },
});

const counters = {};
(function walk(list) {
  for (const c of list ?? []) {
    for (const s of c.statistics ?? []) counters[s.name] = s.quantity;
    walk(c.sub_categories);
  }
})(lifetime.categories);

// ---------- what changed since the session before ----------
let session = null;
if (history.length > 1) {
  const now = history.at(-1);
  const before = history.at(-2);
  session = {
    xp: xpAt(now.level, now.xp) - xpAt(before.level, before.xp),
    levels: now.level - before.level,
    quests: now.quests - before.quests,
    skills: Object.entries(now.skills).map(([name, v]) => ({ name, gain: v - (before.skills[name] ?? 0) })).filter((s) => s.gain > 0),
    reputations: Object.entries(now.reputations).map(([name, v]) => ({ name, gain: v - (before.reputations[name] ?? 0) })).filter((r) => r.gain !== 0),
  };
}

const out = {
  updated: status.fetched_at,
  character: {
    name: profile.name,
    surname: profile.surname,
    level,
    race: profile.race?.name,
    class: profile.character_class?.name,
    tree: mainTree,
    aim: TREE,
    lastPlayed: profile.last_login_timestamp,
    xp: profile.experience,
    xpNeeded: level < MAX_LEVEL ? xpForLevel(level) : 0,
    honored: ["Undercity", "Orgrimmar"].filter((f) => reputations.some((r) => r.name === f && r.raw >= 9000)),
  },
  road: {
    max: MAX_LEVEL,
    share: xpAt(level, profile.experience) / totalXp,
    toNext: level < MAX_LEVEL ? xpForLevel(level) - profile.experience : 0,
    levelStart: xpTo(level) / totalXp,
    levelEnd: xpTo(Math.min(level + 1, MAX_LEVEL)) / totalXp,
    marks: [20, 30, 40, 50, 60].map((l) => ({ level: l, share: xpTo(l) / totalXp })),
    logXp: places.reduce((n, p) => n + p.xp, 0),
    soloXp: places.filter((p) => !p.dungeon).reduce((n, p) => n + p.xp, 0),
    logCount: (quests.in_progress ?? []).length,
  },
  session,
  route,
  craft,
  legacy: points,
  sixty,
  gold,
  uldaman: trip,
  dungeons: delves,
  lore: lore && { done: lore.done, left: lore.left },
  corrected: nearby.quests.length > 0,
  places,
  close,
  gear,
  talents,
  plan,
  arms: weapons,
  stats: {
    Health: stats.health,
    Mana: stats.power,
    Intellect: stats.intellect?.effective,
    Stamina: stats.stamina?.effective,
    Spirit: stats.spirit?.effective,
    "Spell power": stats.spell_power,
    "Spell crit": stats.spell_crit && `${stats.spell_crit.value.toFixed(1)}%`,
    "Spell hit": stats.spell_hit && `${stats.spell_hit.value}%`,
    Armor: stats.armor?.effective,
  },
  skills,
  zones: zones.sort((a, b) => b.found / b.total - a.found / a.total || a.name.localeCompare(b.name)),
  reputations,
  counters: {
    questsDone: counters["Quests completed"],
    kills: counters["Creatures killed"],
    deaths: counters["Total deaths"],
    deathsToPlayers: counters["Total deaths from other players"],
    honorableKills: counters["Total Honorable Kills"],
    drinks: counters["Beverages consumed"],
    fish: counters["Fish caught"],
    camps: counters["Times camped"],
    flights: counters["Flight paths taken"],
    disenchanted: counters["Items disenchanted"],
    mounts: mounts.mounts?.length,
    pets: pets.pets?.length,
  },
};
await writeFile(new URL("../site/data.json", import.meta.url), JSON.stringify(out));
console.log(`Built site/data.json: ${places.length} places, ${close.length} nearly done, ${gear.length} items, ${route ? `route to ${route.goal} with ${route.options.length} ways` : "no route"}`);
