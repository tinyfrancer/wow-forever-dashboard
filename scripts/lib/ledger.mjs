// The Loremaster book: every quest this character could finish, how far along each zone is, and what to do in which order.
// Pure functions, no files and no network. All the game knowledge comes in from scripts/quests.mjs.
import { list } from "./lua.mjs";
import { DUNGEON_LEVELS, HINTS } from "./dungeons.mjs";

// Older ids some dungeon quests are filed under.
const FILED = { 1717: "Razorfen Kraul", 491: "Razorfen Kraul", 133: "Gnomeregan", 721: "Gnomeregan", 1517: "Uldaman", 1337: "Uldaman", 1417: "Temple of Atal'Hakkar", 1477: "Temple of Atal'Hakkar", 978: "Zul'Farrak", 1176: "Zul'Farrak", 1585: "Blackrock Depths" };
const RAIDS = { HYJAL_SUMMIT_FOREVER: "Hyjal Summit", THE_BARROW_DEEPS: "The Barrow Deeps" };
const SPELLED = { UNGOROCRATER: "Un'Goro Crater", SHENDRALAS: "Shen'dralas", ZEPHRASISLE: "Zephras Isle", ASHENVALEINSTANCE: "Ashenvale" };
const PRIMARY = new Set([164, 165, 171, 182, 186, 197, 202, 333, 393, 755]);
const SKILLS = { 129: "First Aid", 185: "Cooking", 197: "Tailoring", 333: "Enchanting", 356: "Fishing" };
const CRAFTS = ["COOKING", "FISHING", "FIRST_AID", "TAILORING", "ENCHANTING", "BLACKSMITHING", "LEATHERWORKING", "ALCHEMY", "HERBALISM", "MINING", "ENGINEERING", "SKINNING"];
const STANDINGS = [[42000, "Exalted"], [21000, "Revered"], [9000, "Honored"], [3000, "Friendly"], [0, "Neutral"]];
export const title = (key) => {
  const flat = key.replace(/_/g, "");
  return SPELLED[flat] ?? key.toLowerCase().replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/ (Of|The|And) /g, (w) => w.toLowerCase());
};

// A long quest text keeps its first sentences.
const short = (text) => { let out = ""; for (const part of text.match(/[^.!?]+[.!?]+\s*|.+$/g) ?? []) { if (out && (out + part).length > 170) break; out += part; } return out.trim() || undefined; };

export function ledger(g) {
  const { quests, npcs, objects, items, worth, met, hidden, done, log, level, standing, skill, myRace, myClass, horde, festive, allows, starters, zoneOf, areaName, sortKeys, HOLIDAYS, classKeys, dungeonOf } = g;
  const sortName = Object.fromEntries(Object.entries(sortKeys).map(([k, v]) => [v, k]));
  const started = (id) => done.has(id) || log.has(id);
  const friendly = (n) => [undefined, null, horde ? "H" : "A", "AH"].includes(npcs.get(n)?.friendlyToFaction);

  // Some quests exist in many copies, one per town or race, and finishing one ticks them all. They count once.
  const parent = new Map([...quests.keys()].map((id) => [id, id]));
  const root = (id) => { while (parent.get(id) !== id) id = parent.get(id); return id; };
  for (const [id, q] of quests) for (const x of list(q.exclusiveTo)) if (quests.get(x)?.name === q.name) parent.set(root(id), root(x));
  const copies = new Map();
  for (const id of quests.keys()) copies.set(root(id), [...(copies.get(root(id)) ?? []), id]);
  const same = (id) => (quests.has(id) ? copies.get(root(id)) : [id]);
  const finished = (id) => same(id).some((x) => done.has(x));
  const begun = (id) => same(id).some(started);

  const lvl = (id) => worth.get(id)?.level ?? quests.get(id).questLevel;
  const area = (q) => (q.zoneOrSort > 0 ? areaName[zoneOf(q.zoneOrSort)] : sortName[q.zoneOrSort]) ?? "";
  const mine = (id) => {
    const q = quests.get(id), key = area(q);
    if (!allows(q.requiredRaces, myRace) || !allows(q.requiredClasses, myClass)) return false;
    if (q.zoneOrSort < 0 && classKeys[key] && classKeys[key] !== myClass) return false;
    const [people, things, drops] = starters(q);
    if (!people.length && !things.length && !drops.length) return false;
    if (people.length && !things.length && !drops.length && !people.some(friendly)) return false;
    const [to, at] = [1, 2].map((n) => list(q.finishedBy?.get(n)));
    return !(to.length && !at.length && !to.some(friendly));
  };
  // Kept apart from the main count: things that come round again, or that need a craft this character doesn't have.
  const side = (id) => {
    const q = quests.get(id), key = area(q);
    if (HOLIDAYS.has(q.zoneOrSort) || festive.has(id)) return "Holidays";
    if (/^Craftsman's Writ/.test(q.name)) return "Craftsman's Writs";
    if (/ARATHI_BASIN|WARSONG|ALTERAC_VALLEY|DARKSPEAR_ISLANDS|BATTLEGROUNDS/.test(`${areaName[q.zoneOrSort]} ${key}`) || /Marks? of Honor/i.test(list(q.objectivesText).join(" ")) || /^Field of Honor/.test(q.name)) return "Battlegrounds";
    if ((q.specialFlags ?? 0) & 1) return "Repeatable quests";
    const [need] = list(q.requiredSkill), ranks = list(q.requiredRanks).map((r) => list(r)[0]);
    if ((PRIMARY.has(need) && !skill[need]) || (ranks.length && !ranks.some((s) => skill[s])) || q.requiredSpell > 0 || q.requiredSpecialization > 0) return "Other professions";
    return null;
  };
  const real = (id) => {
    const q = quests.get(id), h = hidden.get(id);
    if (/<NYI>|<UNUSED>|REUSE/i.test(q.name) || /^Legacy Reward/.test(q.name) || q.zoneOrSort === sortKeys.SPECIAL || !(lvl(id) > 0)) return false;
    return h ? !h.sure && met.has(id) : met.has(id);
  };
  // Closed for good: something done or picked up since then has shut it.
  const shut = (id) => {
    const q = quests.get(id);
    return Boolean((q.nextQuestInChain && begun(q.nextQuestInChain)) || (q.breadcrumbForQuestId && begun(q.breadcrumbForQuestId)) || list(q.exclusiveTo).some(started)
      || (q.availableUntilCompleted && finished(q.availableUntilCompleted)) || (q.requiredMaxLevel && level > q.requiredMaxLevel));
  };

  const book = (q) => /^Collect '/.test(list(q.objectivesText).join(" ")) && list(q.startedBy?.get(2)).length > 0;
  const group = (id, p) => {
    const q = quests.get(id), key = area(q);
    if (book(q) || /^(Greater )?Friend of the Library$/.test(q.name)) return ["Library books", "class"];
    if (RAIDS[areaName[q.zoneOrSort]]) return [RAIDS[areaName[q.zoneOrSort]], "raid"];
    const inside = dungeonOf(q.zoneOrSort) ?? FILED[q.zoneOrSort] ?? (p?.instance ? p.where : undefined);
    if (inside && DUNGEON_LEVELS[inside]) return [inside, "dungeon"];
    if (q.zoneOrSort < 0 && classKeys[key]) return [`${title(key)} quests`, "class"];
    if (CRAFTS.includes(key)) return [title(key), "class"];
    if (key === "CAMPING") return ["Camping", "class"];
    if (!(q.zoneOrSort > 0)) return ["Everything else", "class"];
    if (q.zoneOrSort === 25) return ["Blackrock Mountain", "zone"];
    const name = title(key);
    return [name, DUNGEON_LEVELS[name] ? "dungeon" : "zone"];
  };

  const sides = {}, groups = {}, left = new Map(), gone = [];
  let count = 0;
  const at = (name, kind) => (groups[name] ??= { name, kind, done: 0, gone: 0, quests: [] });
  const sideAt = (name) => (sides[name] ??= { name, done: 0, total: 0 });
  for (const ids of copies.values()) {
    const did = ids.find((id) => done.has(id));
    if (did != null) {
      const s = side(did);
      if (s) { sideAt(s).done++; sideAt(s).total++; continue; }
      count++;
      at(...group(did)).done++;
      continue;
    }
    const held = ids.find((id) => log.has(id));
    const fit = held != null ? [held] : ids.filter(mine);
    if (!fit.length) continue;
    const id = fit.find((x) => met.has(x)) ?? fit[0];
    const s = side(id);
    // Holiday quests are on Questie's list only until their holiday comes round.
    if (held == null && !(s === "Holidays" ? met.has(id) : real(id))) continue;
    if (s) { sideAt(s).total++; continue; }
    if (held == null && fit.every(shut)) { gone.push(id); continue; }
    left.set(id, held != null);
  }

  // A place in words the page can use: who or what starts it, and where.
  const spot = (id) => {
    const q = quests.get(id), [people, things, drops] = starters(q);
    const points = (e) => Object.entries(g.spawns(e)).map(([z, p]) => ({ z: +z, x: p[0][0], y: p[0][1] }))[0];
    if (book(q)) { const o = things.map((t) => objects.get(t)).find((o) => o && points(o)); return o ? { book: true, ...points(o) } : { book: true }; }
    const who = people.filter(friendly).map((n) => npcs.get(n)).find(Boolean);
    if (who) return { from: who.name, ...points(who) };
    const thing = things.map((t) => objects.get(t)).find(Boolean);
    if (thing) return { from: thing.name, object: true, ...points(thing) };
    const drop = g.place(q, "startedBy");
    if (drop) return { from: drop.name, drop: true, z: drop.z, x: drop.x, y: drop.y };
    return items.get(drops[0]) ? { from: items.get(drops[0]).name, item: true } : {};
  };
  const place = (z) => (z == null ? undefined : DUNGEON_LEVELS[dungeonOf(z)] ? dungeonOf(z) : title(areaName[zoneOf(z)] ?? ""));

  const handed = [...copies.values()].filter((ids) => book(quests.get(ids[0])) && ids.some((id) => done.has(id))).length;
  // What stands between the character and a quest.
  const missing = (id) => {
    const q = quests.get(id), any = list(q.preQuestSingle), all = list(q.preQuestGroup);
    if (any.length && !any.some(finished)) return any.find((x) => left.has(root0(x))) ?? any[0];
    return all.find((x) => !finished(x) && !list(quests.get(x)?.exclusiveTo).some(finished)) ?? null;
  };
  const root0 = (id) => same(id).find((x) => left.has(x)) ?? id;
  const wall = (id) => {
    const q = quests.get(id);
    if (left.get(id)) return { s: "log" };
    const [f, min] = list(q.requiredMinRep);
    if (f && (standing[f] ?? 0) < min) return { s: "rep", why: `${STANDINGS.find(([n]) => min >= n)[1]} with ${g.factionNames[f] ?? title(g.factions[f] ?? "a faction")}`, faction: f };
    const [who, goal] = list(q.objectives?.get(4)); // "reach Friendly with the Gelkis"
    if (who && standing[who] < 0) return { s: "rep", why: `${STANDINGS.find(([n]) => goal >= n)[1]} with ${g.factionNames[who] ?? title(g.factions[who] ?? "a faction")}`, faction: who };
    const wants = /hand in (\d+) books/.exec(list(q.objectivesText).join(" "));
    if (wants && +wants[1] > handed) return { s: "after", why: `${wants[1]} library books, and you've handed in ${handed}` };
    const first = missing(id);
    if (first != null) return { s: "after", why: quests.get(first)?.name === q.name ? "the step before it" : quests.get(first)?.name ?? "an earlier quest" };
    const needs = [q.parentQuest, q.availableStartingWith].find((x) => x && !begun(x));
    if (needs) return { s: "after", why: `you pick up ${quests.get(needs)?.name ?? "another quest"}` };
    const [s, points] = list(q.requiredSkill);
    if (s && (skill[s] ?? 0) < points) return { s: "skill", why: `${points} ${SKILLS[s] ?? "skill"}` };
    if ((q.requiredLevel ?? 0) > level) return { s: "level", why: q.requiredLevel };
    return { s: "open" };
  };

  // Each step has to be reachable from what is done now, or it can never open.
  const can = new Set([...done, ...log]);
  const reach = (id) => same(id).some((x) => can.has(x));
  for (let grew = true; grew;) {
    grew = false;
    for (const id of left.keys()) {
      if (can.has(id)) continue;
      const q = quests.get(id), any = list(q.preQuestSingle), all = list(q.preQuestGroup);
      if ((any.length && !any.some(reach)) || !all.every((x) => reach(x) || list(quests.get(x)?.exclusiveTo).some(reach))) continue;
      can.add(id); grew = true;
    }
  }
  for (const id of [...left.keys()]) if (!can.has(id)) left.delete(id);

  const all = new Map();
  for (const id of left.keys()) {
    const q = quests.get(id), start = spot(id);
    const homes = [start.z, q.zoneOrSort > 0 && zoneOf(q.zoneOrSort)].filter(Boolean);
    const p = g.parts(q, homes);
    const [name, kind] = group(id, p);
    const tops = p.obj.map((o) => o.hi).filter(Boolean);
    const row = {
      id, name: q.name, lvl: lvl(id), xp: worth.get(id)?.xp, min: q.requiredLevel > 1 ? q.requiredLevel : undefined, ...wall(id),
      from: start.from, how: start.book ? "book" : start.drop ? "drop" : start.item ? "item" : start.object ? "object" : undefined, zone: place(start.z), x: start.x, y: start.y,
      elite: (kind !== "dungeon" && kind !== "raid" && p.elite) || undefined, top: p.elite && tops.length ? Math.max(...tops) : undefined,
      text: kind === "dungeon" || p.elite || p.unknown || !p.obj.length ? short(list(q.objectivesText).join(" ")) : undefined, hint: HINTS[id],
    };
    // What to do and who to go back to, for the quests within reach. The rest get theirs once they open.
    if (row.s === "log" || row.s === "open") {
      const end = g.place(q, "finishedBy");
      if (end) row.end = { who: end.name, zone: place(end.z), x: end.x, y: end.y };
      if (p.obj.length) row.do = p.obj.map((o) => ({ t: o.t, w: o.w, n: o.n > 1 ? o.n : undefined, zone: place(o.z), x: o.x, y: o.y, lo: o.lo, hi: o.hi, mobs: o.mobs?.some((m) => m !== o.w) ? o.mobs : undefined }));
    } else if (kind !== "dungeon" && !p.elite) delete row.text;
    all.set(id, row);
    at(name, kind).quests.push(row);
  }
  for (const id of gone) { const [name, kind] = group(id); if (groups[name]) groups[name].gone++; else at(name, kind).gone++; }
  const order = { log: 0, open: 1, level: 2, skill: 3, rep: 4, after: 5 };
  for (const x of Object.values(groups)) x.quests.sort((a, b) => order[a.s] - order[b.s] || a.lvl - b.lvl || a.id - b.id);

  // Quests that shut as soon as the one they lead to is picked up.
  const first = [];
  for (const [id, row] of all) {
    if (row.s === "log") continue;
    const q = quests.get(id);
    const next = [q.breadcrumbForQuestId, q.nextQuestInChain, q.availableUntilCompleted].filter((x) => x && all.has(root0(x)) && !list(quests.get(x).preQuestSingle).includes(id) && !list(quests.get(x).preQuestGroup).includes(id));
    if (next.length) first.push({ id, name: row.name, lvl: row.lvl, s: row.s, why: row.why, from: row.from, zone: row.zone, x: row.x, y: row.y, next: { id: root0(next[0]), name: quests.get(next[0]).name, from: all.get(root0(next[0])).from } });
  }
  first.sort((a, b) => a.lvl - b.lvl);
  const either = [];
  for (const id of all.keys()) for (const x of list(quests.get(id).exclusiveTo)) if (all.has(x) && x > id) either.push([id, x].map((i) => ({ id: i, name: all.get(i).name, lvl: all.get(i).lvl })));

  // Two centaur clans, and a character can only stand well with one at a time.
  const CLANS = { 92: "Gelkis", 93: "Magram" }, clans = {};
  for (const [f, name] of Object.entries(CLANS)) clans[name] = { standing: standing[f] ?? 0, left: [...all.values()].filter((r) => { const q = quests.get(r.id); return list(q.requiredMinRep)[0] === +f || list(q.objectives?.get(4))[0] === +f; }).map((r) => ({ id: r.id, name: r.name })) };

  return {
    done: count, left: all.size - either.length, open: [...all.values()].filter((r) => r.s === "open" || r.s === "log").length,
    groups: Object.values(groups), sides: Object.values(sides), first, either, clans,
    gone: gone.map((id) => ({ id, name: quests.get(id).name, zone: group(id)[0] })),
    later: [...hidden].filter(([id, h]) => h.why === "later" && quests.has(id) && mine(id)).length,
    books: handed,
  };
}
