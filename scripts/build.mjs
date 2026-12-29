// Turns the raw API files into the one small file the page reads: site/data.json.
// Runs without network access, so you can run it locally: node scripts/build.mjs
import { readFile, writeFile } from "node:fs/promises";
import { goalFor, MAX_LEVEL, questXp, routes, xpForLevel, ZONES } from "./lib/route.mjs";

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
const [questRef, achRef, itemRef, spellRef] = await Promise.all(["quests", "achievements", "items", "spells"].map(ref));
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
  const options = goal && nearby.quests.length ? routes(nearby.quests, { level, xp: profile.experience, goal, known }) : [];
  if (options.length) {
    let left = xpForLevel(level) - profile.experience;
    for (let l = level + 1; l < goal; l++) left += xpForLevel(l);
    const used = new Set(options.flatMap((o) => o.steps.map((s) => s.zone)));
    route = {
      goal, left, options,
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
  if (!r || a.completed_timestamp || /^Explore /.test(r.name)) continue;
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
  name: e.name,
  quality: e.quality?.type?.toLowerCase(),
  level: itemRef[e.item.id]?.level,
  icon: itemRef[e.item.id]?.icon,
  stats: (e.stats ?? []).map((s) => s.display.display_string),
  effects: (e.spells ?? []).map((s) => s.description),
  cosmetic: ["SHIRT", "TABARD"].includes(e.slot.type),
}));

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
    lastPlayed: profile.last_login_timestamp,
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
  corrected: nearby.quests.length > 0,
  places,
  close,
  gear,
  talents,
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
