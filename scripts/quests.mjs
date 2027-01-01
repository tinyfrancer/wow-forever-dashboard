// Works out which quests this character can take around their level, and where each part of them is.
// It also keeps the Loremaster book: every quest this character could ever finish, and what stands in the way.
// The quest list is QuestieDB (github.com/Questie/QuestieDB), read fresh into cache/, which is not
// committed: only the character's own route ends up on the page. If anything here fails, the page
// is built without a route.
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { list, object, parseLua } from "./lib/lua.mjs";
import { DUNGEON_LEVELS } from "./lib/dungeons.mjs";
import { notInGame } from "./lib/hidden.mjs";
import { ledger, title } from "./lib/ledger.mjs";
import { goalFor, ZONES } from "./lib/route.mjs";

const SOURCE = "https://raw.githubusercontent.com/Questie/QuestieDB/master/";
const QUESTIE = "https://raw.githubusercontent.com/Questie/Questie/master/Database/Corrections/"; // which quests aren't in the game
const CACHE = new URL("../cache/questiedb/", import.meta.url);
const OUT = new URL("../cache/quests.json", import.meta.url);
const BOOK = new URL("../cache/ledger.json", import.meta.url);
const PEOPLE = new URL("../cache/people.json", import.meta.url);
const FOREVER = "src/corrections/Forever/";
const ENUM = "src/corrections/enum/";
const load = async (name) => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), "utf8"));

// Each file is downloaded once a day. If that fails, yesterday's copy will do.
async function read(path, source = SOURCE) {
  const file = new URL(path, CACHE);
  const saved = await stat(file).then((s) => s.mtime.toISOString().slice(0, 10), () => null);
  if (saved === new Date().toISOString().slice(0, 10)) return readFile(file, "utf8");
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(source + path, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      await mkdir(new URL(".", file), { recursive: true });
      await writeFile(file, text);
      return text;
    } catch (err) {
      if (attempt >= 3) {
        if (saved) return readFile(file, "utf8");
        throw new Error(`${path}: ${err.message}`);
      }
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}
const tableAt = (src, marker, env, from = 0) => {
  const at = src.indexOf(marker, from);
  if (at < 0) throw new Error(`QuestieDB has changed: no "${marker}"`);
  return parseLua(src, env, src.indexOf("{", at));
};

await Promise.all([OUT, BOOK, PEOPLE].map((f) => rm(f, { force: true })));
const [profile, completed, inLog, reputation, professions, questRef] = await Promise.all(
  ["raw/profile", "raw/quests-completed", "raw/quests", "raw/reputations", "raw/professions", "ref/quests"].map(load));
const level = profile.level;
const goal = goalFor(level) ?? level;
const horde = profile.faction.type === "HORDE";
if (!horde) { console.log("No quests: this only knows the Horde's side"); process.exit(0); }
const done = new Set(completed.quests.map((q) => q.id));
const log = new Set((inLog.in_progress ?? []).map((q) => q.id));
const standing = Object.fromEntries((reputation.reputations ?? []).map((r) => [r.faction.id, r.standing.raw]));
const skill = {};
for (const e of [...(professions.primaries ?? []), ...(professions.secondaries ?? [])]) skill[e.profession.id] = (e.tiers?.[0] ?? e).skill_points;

// ---------- names used inside the correction files ----------
const enums = Object.fromEntries(await Promise.all(["expansions", "zones", "factions", "quests", "professions", "icons", "npcs"].map(async (f) => [f, await read(`${ENUM}${f}.lua`)])));
const constant = (file, name) => object(tableAt(enums[file], `constants.${name} =`));
const raceMaskById = tableAt(enums.expansions, "constants.raceMaskById =");
const bits = (...ids) => ids.reduce((n, id) => n + raceMaskById.get(id), 0);
const raceKeys = object(tableAt(enums.expansions, "raceKeys = {",
  { raceMaskById, classicHorde: bits(2, 5, 6, 8), classicAlliance: bits(1, 3, 4, 7) }, enums.expansions.indexOf("Forever = {")));
const classKeys = object(tableAt(enums.expansions, "classKeys = {"));
const className = profile.character_class.name.toUpperCase().replace(/ /g, "_");
const zoneIDs = constant("zones", "zoneIDs");
const sortKeys = constant("quests", "sortKeys");
const names = {
  raceIDs: raceKeys, classIDs: classKeys, zoneIDs, sortKeys, playerClass: className, factionIDs: constant("factions", "factionIDs"),
  specialFlags: constant("quests", "specialFlags"), questFlags: constant("quests", "questFlags"),
  profKeys: constant("professions", "professionKeys"), rankKeys: constant("professions", "rankNames"), specKeys: constant("professions", "specializationKeys"),
  Questie: constant("icons", "iconTypes"), npcRanks: constant("npcs", "npcRanks"),
};
const myRace = raceMaskById.get(profile.race.id);
const myClass = classKeys[className];
if (!myRace || !myClass) throw new Error(`Unknown race or class: ${profile.race.name} ${className}`);

// ---------- the list itself, with QuestieDB's corrections laid over it in its own order ----------
const same = (a, b) => JSON.stringify(object(a)) === JSON.stringify(object(b));
const toMap = (values) => new Map(values.map((v, i) => [i + 1, v]).filter(([, v]) => v != null));
const merge = (now, change, add) => {
  const have = list(now), delta = list(change).filter((v) => v != null);
  return toMap(add ? [...have, ...delta.filter((d) => !have.some((h) => same(h, d)))] : have.filter((h) => !delta.some((d) => same(h, d))));
};
const GROUPED = new Set(["startedBy", "finishedBy", "objectives", "spawns", "waypoints"]);
async function entities(kind, layers) {
  const meta = await read(`src/meta/${kind.toLowerCase()}Meta.lua`);
  const fields = object(tableAt(meta, "keys = {"));
  const byNumber = Object.fromEntries(Object.entries(fields).map(([k, v]) => [v, k]));
  const keys = {};
  for (const k of Object.keys(fields)) for (const suffix of ["", "_add", "_remove"]) keys[k + suffix] = k + suffix;
  const env = { ...names, [`${kind.toLowerCase()}Keys`]: keys, QuestieDB: { ...names, raceKeys, classKeys, [`${kind.toLowerCase()}Keys`]: keys } };
  const out = new Map();
  for (const [id, row] of tableAt(await read(`data/Forever/forever${kind}DB.lua`), "[[return {")) {
    out.set(id, Object.fromEntries([...row].map(([k, v]) => [byNumber[k], v])));
  }
  for (const [file, fn, marker] of layers) {
    const src = await read(FOREVER + file);
    const from = src.indexOf(fn);
    if (from < 0) throw new Error(`QuestieDB has changed: no ${fn} in ${file}`);
    for (const [id, row] of tableAt(src, marker, env, from)) {
      if (!out.has(id)) out.set(id, {});
      const entry = out.get(id);
      const changes = [...row].filter(([k]) => typeof k === "string");
      for (const [k, v] of changes) if (!/_(add|remove)$/.test(k)) entry[k] = v;
      for (const [k, v] of changes) {
        const op = /^(.*)_(add|remove)$/.exec(k);
        if (!op) continue;
        const [, field, how] = op;
        if (!GROUPED.has(field)) { entry[field] = merge(entry[field], v, how === "add"); continue; }
        entry[field] = new Map(entry[field] ?? []);
        for (const [group, change] of v) entry[field].set(group, merge(entry[field].get(group), change, how === "add"));
      }
    }
  }
  return out;
}
const side = horde ? "FixesHorde = {" : "FixesAlliance = {";
const RET = "return {";
const standard = (kind, plural) => entities(kind, [
  [`legacy/classic${plural}Fixes.lua`, ":Load()", RET], [`generated/foreverBase${kind}.lua`, ":Load()", RET],
  [`traces/forever${kind}Traces.lua`, ":Load()", RET], [`forever${plural}Fixes.lua`, ":Load()", RET]]);
const [quests, npcs, objects, items] = await Promise.all([
  entities("Quest", [
    ["legacy/classicQuestFixes.lua", ":Load()", RET], ["generated/foreverBaseQuest.lua", ":Load()", RET],
    ["traces/foreverQuestTraces.lua", ":Load()", RET], ["traces/foreverQuestRelationTraces.lua", ":Load()", RET], ["foreverQuestFixes.lua", ":Load()", RET],
    ["legacy/classicQuestFixes.lua", ":LoadFactionFixes()", side], ["traces/foreverQuestDynamicTraces.lua", ":LoadDynamic()", side], ["foreverQuestFixes.lua", ":LoadDynamic()", side]]),
  standard("Npc", "NPC"), standard("Object", "Object"), standard("Item", "Item"),
]);
// Quest level and XP as Forever players saw them. A quest nobody has handed in yet is left out.
const worth = new Map();
for (const m of (await read("support/Forever/QuestXP/xpDB-traces.lua")).matchAll(/^QuestXP\.db\[(\d+)\] = \{(\d+), ?(\d+)\}/gm)) worth.set(+m[1], { level: +m[2], xp: +m[3] });
const parents = tableAt(await read("support/Forever/Zones/subZoneToParentZone.lua"), "subZoneToParentZone = ");
const drops = tableAt(await read("support/Forever/DropTables/classicItemDrops.lua"), "[[return {");
if (quests.size < 5000 || worth.size < 3000) throw new Error(`QuestieDB looks incomplete: ${quests.size} quests, ${worth.size} with XP`);

// ---------- can this character take it? ----------
const zoneOf = (id) => parents.get(id) ?? id;
const allows = (mask, bit) => !mask || Math.floor(mask / bit) % 2 === 1;
const starters = (q) => [1, 2, 3].map((g) => list(q.startedBy?.get(g)));
const HOLIDAYS = new Set(["SEASONAL", "WINTER_VEIL", "DARKMOON_FAIRE", "LUNAR_FESTIVAL", "MIDSUMMER", "BREWFEST", "LOVE_IS_IN_THE_AIR", "NOBLEGARDEN", "HALLOWS_END", "CHILDRENS_WEEK", "HARVEST_FESTIVAL", "PILGRIMS_BOUNTY"].map((k) => sortKeys[k]));
function canTake(id, atLevel, finished) {
  const q = quests.get(id);
  const started = (x) => finished.has(x) || log.has(x);
  if (started(id) || !allows(q.requiredRaces, myRace) || !allows(q.requiredClasses, myClass)) return false;
  if ((q.requiredLevel ?? 0) > atLevel || (q.requiredMaxLevel && level > q.requiredMaxLevel)) return false;
  if ((q.specialFlags ?? 0) & 1 || HOLIDAYS.has(q.zoneOrSort) || q.requiredSpell || q.requiredSpecialization) return false; // repeatable, holiday or craft-only
  const [people, things, drops_] = starters(q);
  if (!people.length && !things.length && !drops_.length) return false;
  const friendly = (n) => [undefined, null, horde ? "H" : "A", "AH"].includes(npcs.get(n)?.friendlyToFaction);
  if (people.length && !things.length && !drops_.length && !people.some(friendly)) return false;
  for (const [s, need] of [list(q.requiredSkill)]) if (s && !((skill[s] ?? 0) >= need)) return false;
  const ranks = list(q.requiredRanks).map(list);
  if (ranks.length && !ranks.some(([s, need]) => (skill[s] ?? 0) >= need)) return false;
  const [minFaction, min] = list(q.requiredMinRep), [maxFaction, max] = list(q.requiredMaxRep);
  if (minFaction && (standing[minFaction] ?? 0) < min) return false;
  if (maxFaction && (standing[maxFaction] ?? 0) >= max) return false;
  if ((q.nextQuestInChain && started(q.nextQuestInChain)) || list(q.exclusiveTo).some(started)) return false;
  if ((q.breadcrumbForQuestId && started(q.breadcrumbForQuestId)) || (q.parentQuest && !log.has(q.parentQuest))) return false;
  if ((q.availableUntilCompleted && finished.has(q.availableUntilCompleted)) || (q.availableStartingWith && !started(q.availableStartingWith))) return false;
  if (q.disabledByQuest && log.has(q.disabledByQuest)) return false;
  const any = list(q.preQuestSingle), all = list(q.preQuestGroup);
  if (any.length && !any.some((x) => finished.has(x))) return false;
  return all.every((x) => finished.has(x) || list(quests.get(x)?.exclusiveTo).some((y) => finished.has(y)));
}
// Follow the chains: what opens now, then what opens after that.
const reachable = new Set([...log].filter((id) => quests.has(id)));
const finished = new Set([...done, ...reachable]);
for (let round = 0; round < 8; round++) {
  const next = [...quests.keys()].filter((id) => !reachable.has(id) && canTake(id, goal, finished));
  if (!next.length) break;
  for (const id of next) { reachable.add(id); finished.add(id); }
}

// ---------- where everything is ----------
const spawns = (entry) => {
  const out = {};
  for (const [zone, points] of entry?.spawns ?? []) for (const p of list(points)) { const [x, y] = list(p); if (x >= 0 && y >= 0) (out[zoneOf(zone)] ??= []).push([x, y]); }
  return out;
};
const person = (id) => { const n = npcs.get(id); return n && { id, name: n.name, lo: n.minLevel, hi: n.maxLevel, elite: [1, 2, 3].includes(n.rank), mob: true, at: spawns(n) }; };
const thing = (id) => { const o = objects.get(id); return o && { id, name: o.name, at: spawns(o) }; };
const itemFrom = (id, deep = true) => {
  const item = items.get(id);
  const from = [...list(item?.npcDrops).map(person), ...list(item?.objectDrops).map(thing)];
  if (deep) for (const box of list(item?.itemDrops)) from.push(...itemFrom(box, false));
  return from.filter(Boolean);
};
const near = (a, b) => Math.hypot((a[0] - b[0]) * 1.5, a[1] - b[1]); // zone maps are 3:2
function centre(points) { // the middle of the thickest cluster
  let best = [];
  for (const p of points) { const around = points.filter((q) => near(p, q) < 9); if (around.length > best.length) best = around; }
  return best.length ? [0, 1].map((k) => Math.round((best.reduce((n, p) => n + p[k], 0) / best.length) * 10) / 10) : null;
}
const WORDS = { three: 3, five: 5, ten: 10, twelve: 12 };
function amount(text, name) { // "kill 10 Elder Stranglethorn Tigers" -> 10
  const clean = text.replace(/,/g, " ").replace(/\.\s/g, " | ");
  const parts = name.split(" ").filter((w) => w.length > 2);
  const stem = (w) => w.replace(/'s$/, "").replace(/(ies|y|s|ress)$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const p of [`(\\d+|three|five|ten|twelve)\\s+(?:[\\w'-]+\\s+){0,4}?${stem(parts.at(-1) ?? name)}`, `(\\d+|three|five|ten|twelve)\\s+${stem(parts[0] ?? name)}`]) {
    const m = new RegExp(p, "i").exec(clean);
    const n = m && (WORDS[m[1].toLowerCase()] ?? +m[1]);
    if (n && n <= 60) return n;
  }
  return 1;
}
const spot = (kind, sources) => {
  for (const s of sources.filter(Boolean)) {
    const zones = Object.keys(s.at).map(Number);
    const z = zones.find((id) => ZONES[id]) ?? zones[0];
    const c = z && centre(s.at[z]);
    if (c) return { name: s.name, kind, z, x: c[0], y: c[1] };
  }
  return null;
};
const place = (q, field) => {
  const [people, things, drops_] = [1, 2, 3].map((g) => list(q[field]?.get(g)));
  return spot("npc", people.map(person)) ?? spot("object", things.map(thing)) ?? (field === "startedBy" ? spot("item", drops_.flatMap((i) => itemFrom(i))) : null);
};
const areaName = Object.fromEntries(Object.entries(zoneIDs).map(([k, v]) => [v, k]));
const INSTANCE = /MONASTERY|DEEPS|ULDAMAN|RAZORFEN|CITY_OF_DALARAN|DROWNED|STRONGHOLD|GNOMEREGAN|EXCAVATION|RUINS_OF_LORD|MARAUDON|ZUL_?FARRAK|ATAL|SCHOLOMANCE|STRATHOLME|DIRE_MAUL|SPIRE|DEPTHS|ALCAZ_PRISON|BLACKMAW|TERRACE|MOLTEN|ONYXIA|BARROW_DEEPS|HYJAL_SUMMIT|THE_STOCKADE|DEADMINES|WAILING|SHADOWFANG|RAGEFIRE|HALL_OF_THANES/;

// "SCARLET_MONASTERY_LIBRARY" -> "Scarlet Monastery"
const DUNGEONS = Object.keys(DUNGEON_LEVELS);
const dungeonOf = (id) => { const area = (areaName[id] ?? "").replace(/_/g, "").replace("WHELGARSEXCAVATIONSITEFOREVER", "EXCAVATIONSITEWETLANDS"); return DUNGEONS.find((d) => area.includes(d.toUpperCase().replace(/^THE /, "").replace(/[^A-Z]/g, ""))); };

function parts(q, homes) {
  const text = list(q.objectivesText).join(" ");
  const group = (n) => list(q.objectives?.get(n)).map(list);
  const wanted = [
    ...group(1).map(([id]) => ({ kind: "kill", name: npcs.get(id)?.name, from: [person(id)] })),
    ...group(2).map(([id]) => ({ kind: "use", name: objects.get(id)?.name, from: [thing(id)] })),
    ...group(3).map(([id]) => ({ kind: "get", name: items.get(id)?.name, item: id, from: itemFrom(id) })),
    ...group(5).map(([ids, , label]) => { const who = list(ids).map(person).filter(Boolean); return { kind: "kill", name: label ?? who[0]?.name, from: who }; }),
  ];
  const trip = (label, where) => ({ kind: "go", name: label, from: [{ name: label, at: spawns({ spawns: where }) }] });
  if (q.triggerEnd) wanted.push(trip(...list(q.triggerEnd)));
  for (const [where, , label] of list(q.extraObjectives).map(list)) if (where instanceof Map && label) wanted.push(trip(label, where));
  const out = [];
  // Flag 2 means something has to happen first, such as an escort. Without a place for it, leave it out.
  let unknown = Boolean((q.specialFlags ?? 0) & 2) && !wanted.some((w) => w.kind === "go"), elite = false, instance = false, where;
  for (const w of wanted) {
    const from = w.from.filter((s) => s && Object.keys(s.at).length);
    if (!from.length || !w.name) { unknown = true; continue; }
    const counts = {};
    for (const s of from) for (const [z, points] of Object.entries(s.at)) counts[z] = (counts[z] ?? 0) + points.length;
    const z = homes.find((h) => counts[h]) ?? +Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const here = from.filter((s) => s.at[z]);
    const solo = here.filter((s) => !s.elite);
    if (!solo.length) elite = true;
    if (INSTANCE.test(areaName[z] ?? "")) { instance = true; where = dungeonOf(z); }
    const beatable = (solo.length ? solo : here).filter((s) => !s.mob || (s.hi ?? 0) <= goal);
    const pick = beatable.length ? beatable : solo.length ? solo : here;
    const c = centre(pick.flatMap((s) => s.at[z]));
    const mobs = pick.filter((s) => s.mob && s.at[z].some((p) => near(p, c) < 12));
    const n = w.kind === "go" ? 1 : amount(text, w.name);
    const part = { t: w.kind, w: w.name, n, z, x: c[0], y: c[1] };
    if (mobs.length) {
      const rates = mobs.map((m) => drops.get(w.item)?.get(m.id)).filter(Boolean);
      const rate = Math.min(1, Math.max(0.1, rates.length ? Math.max(...rates) / 100 : n === 1 ? 0.2 : 0.4));
      Object.assign(part, { kills: w.kind === "get" ? Math.round(n / rate) : n, mobs: mobs.slice(0, 4).map((m) => m.name), lo: Math.min(...mobs.map((m) => m.lo ?? level)), hi: Math.max(...mobs.map((m) => m.hi ?? level)) });
    }
    out.push(part);
  }
  return { obj: out, unknown, elite, instance, where };
}

const result = [];
for (const id of reachable) {
  const q = quests.get(id), mine = log.has(id), seen = worth.get(id);
  const lvl = seen?.level ?? q.questLevel, xp = (mine && questRef.entries[id]?.xp) || seen?.xp;
  if (!lvl || !xp || (!mine && (!seen || lvl < level - 7 || lvl > goal + 4))) continue;
  const start = place(q, "startedBy"), end = place(q, "finishedBy");
  const homes = [start?.z, end?.z, q.zoneOrSort > 0 && zoneOf(q.zoneOrSort)].filter(Boolean);
  const p = parts(q, homes);
  const area = areaName[q.zoneOrSort] ?? "";
  const words = list(q.objectivesText).join(" ");
  let not = null; // why it can't be on a solo route
  if (/ARATHI_BASIN|WARSONG|ALTERAC_VALLEY|DARKSPEAR_ISLANDS/.test(area) || q.zoneOrSort === sortKeys.BATTLEGROUNDS || /battleground|Marks? of Honor/i.test(words)) not = "battleground";
  else if (p.instance || INSTANCE.test(area) || questRef.entries[id]?.type === "Dungeon") not = "dungeon";
  else if (p.elite) not = "elites";
  else if (p.unknown || /^Chapter [IV]+$/.test(q.name)) not = "place not known";
  else if (start?.kind === "item") not = "needs a lucky drop";
  if (not && !mine && !(not === "dungeon" && end)) continue;
  const inside = not === "dungeon" ? dungeonOf(q.zoneOrSort) ?? p.where : undefined;
  if (not === "dungeon" && !mine && (!inside || !start)) continue;
  const before = (field) => list(q[field]).filter((x) => !done.has(x));
  result.push({
    id, name: q.name, lvl, xp, min: q.requiredLevel ?? 1, log: mine || undefined, not: not ?? undefined, inside, start, end, obj: p.obj,
    any: list(q.preQuestSingle).some((x) => done.has(x)) ? [] : before("preQuestSingle"),
    all: before("preQuestGroup").filter((x) => !list(quests.get(x)?.exclusiveTo).some((y) => done.has(y))),
    excl: list(q.exclusiveTo).filter((x) => reachable.has(x)),
  });
}

// The rough shape of each zone, from where players have logged anything: one bit per 1% square.
const shapes = {};
for (const z of Object.keys(ZONES)) shapes[z] = new Uint8Array(1250);
for (const e of [...npcs.values(), ...objects.values()]) {
  const at = spawns(e);
  for (const [z, points] of Object.entries(at)) {
    if (!shapes[z]) continue;
    for (const [x, y] of points) if (x < 100 && y < 100) { const i = Math.floor(y) * 100 + Math.floor(x); shapes[z][i >> 3] |= 1 << (i & 7); }
  }
}
// Which crafting materials a vendor sells, so nobody is told to buy thread at auction.
const goods = (await load("ref/goods").catch(() => ({ entries: {} }))).entries;
const sold = Object.keys(goods).map(Number).filter((id) => list(items.get(id)?.vendors).some((v) => npcs.get(v)?.friendlyToFaction !== (horde ? "A" : "H")));
await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
// Who teaches a recipe and who sells one, for the profession plan.
try {
  const craft = JSON.parse(await readFile(new URL("../cache/book.json", import.meta.url), "utf8"));
  const mine = (id) => { const n = npcs.get(id); return n?.friendlyToFaction && n.friendlyToFaction !== (horde ? "A" : "H") ? n : null; };
  const where = (id) => {
    const n = mine(id), [zone] = Object.keys(n ? spawns(n) : {}).map(Number).sort((a, b) => (known.has(b) ? 1 : 0) - (known.has(a) ? 1 : 0));
    return zone && areaName[zone] ? { id, name: n.name, zone: title(areaName[zone]) } : null;
  };
  const known = new Set(Object.keys(ZONES).map(Number));
  const scrolls = [...Object.values(craft.recipes).map((r) => r.scroll?.item), ...Object.values(craft.ranks).flat().map((r) => r.item)].filter(Boolean);
  const trainers = [...new Set(Object.values(craft.recipes).flatMap((r) => r.trainer?.who ?? []))];
  await writeFile(PEOPLE, JSON.stringify({
    sellers: Object.fromEntries([...new Set(scrolls)].map((id) => [id, list(items.get(id)?.vendors).map(where).filter(Boolean)]).filter(([, who]) => who.length)),
    trainers: Object.fromEntries(trainers.map((id) => [id, where(id)]).filter(([, who]) => who)),
    drops: Object.fromEntries([...new Set(scrolls)].map((id) => [id, list(items.get(id)?.npcDrops).length]).filter(([, n]) => n)),
  }));
} catch (err) {
  console.error("No recipe sellers:", err.message);
}
if (goal > level) await writeFile(OUT, JSON.stringify({
  character: profile.id, level, goal, sold, quests: result,
  shapes: Object.fromEntries(Object.entries(shapes).map(([z, b]) => [z, Buffer.from(b).toString("base64")])),
}));
console.log(`QuestieDB: ${quests.size} quests read, ${result.length} matter between level ${level} and ${goal}`);

// ---------- the Loremaster book ----------
// Losing this must not cost the route, so it stands on its own.
try {
  const [blacklist, phases, traces] = await Promise.all([read("QuestieQuestBlacklist.lua", QUESTIE), read("ContentPhases/Forever.lua", QUESTIE), read(`${FOREVER}traces/foreverQuestTraces.lua`)]);
  const holidays = await Promise.all(["Brewfest", "ChildrensWeek", "DarkmoonFaire", "DayOfTheDead", "HallowsEnd", "HarvestFestival", "LoveIsInTheAir", "LunarFestival", "Midsummer", "Noblegarden", "PilgrimsBounty", "WinterVeil"]
    .map((f) => read(`Holidays/quests/${f}.lua`, QUESTIE)));
  const met = new Set([...worth.keys(), ...[...traces.matchAll(/^\s*\[(\d+)\] = \{/gm)].map((m) => +m[1])]);
  if (met.size < 4000) throw new Error(`only ${met.size} quests seen by players`);
  const book = ledger({
    quests, npcs, objects, worth, met, hidden: notInGame(blacklist, phases), done, log, level, standing, skill, myRace, myClass, horde,
    festive: new Set(holidays.flatMap((f) => [...f.matchAll(/eventQuests, \{"[^"]+", (\d+)/g)].map((m) => +m[1]))),
    allows, starters, zoneOf, areaName, sortKeys, HOLIDAYS, classKeys, dungeonOf, parts, place, spawns, items,
    factions: Object.fromEntries(Object.entries(names.factionIDs).map(([k, v]) => [v, k])),
    factionNames: Object.fromEntries((reputation.reputations ?? []).map((r) => [r.faction.id, r.faction.name])),
  });
  // A rough map of every zone in the book, drawn the same way, with the places a player would recognise.
  const wanted = new Set(book.groups.filter((z) => z.kind === "zone").map((z) => z.name)), ground = {};
  const zoneName = Object.fromEntries(Object.keys(areaName).map((z) => [z, title(areaName[z])]));
  for (const e of [...npcs.values(), ...objects.values()]) {
    for (const [z, points] of Object.entries(spawns(e))) {
      const name = zoneName[z];
      if (!wanted.has(name)) continue;
      const map = ground[name] ??= new Uint8Array(1250);
      for (const [x, y] of points) if (x < 100 && y < 100) { const i = Math.floor(y) * 100 + Math.floor(x); map[i >> 3] |= 1 << (i & 7); }
    }
  }
  const towns = Object.fromEntries(Object.values(ZONES).map((z) => [z.name, z]));
  book.maps = Object.fromEntries(Object.entries(ground).map(([name, map]) => [name, { shape: Buffer.from(map).toString("base64"), places: towns[name]?.places, travel: towns[name]?.travel }]));
  await writeFile(BOOK, JSON.stringify({ character: profile.id, level, ...book }));
  console.log(`Loremaster: ${book.done} done, ${book.left} left, ${book.gone.length} gone for good`);
} catch (err) {
  console.error("No Loremaster book:", err.message);
}
