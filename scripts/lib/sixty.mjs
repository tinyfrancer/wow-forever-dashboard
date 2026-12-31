// The road from 40 to 60: which zones to finish in what order, what a level costs and pays, the gold for the fast mount,
// and the trip to Annora in Uldaman. Pure functions, no files and no network.
import { DUNGEON_LEVELS, EASY_ALONE, LAST_BOSS, TRY_ALONE } from "./dungeons.mjs";
import { chance } from "./plan.mjs";
import { MAX_LEVEL, questXp, xpForLevel } from "./route.mjs";

// ---------- what players and guides have counted, all for Forever (Dec 2026) ----------
// Journeyman Riding at 60, with a first swift mount. Honored with your own city takes a tenth off, and players found no
// more than that at Revered (wowforeverclasses.com, conquestcapped.com, warcrafttavern.com).
export const RIDING = { full: 1000, honored: 900 };
// Every new mage rank from the trainer, in gold, by level (pewpewshop.pro; outof.games comes within a tenth).
const SPELLS = { 42: 12.4, 44: 7, 46: 10.7, 48: 18.7, 50: 20.8, 52: 17.9, 54: 18.2, 56: 18.1, 58: 16.2, 60: 39.3 };
// Median hours a level takes, from the Icy Veins app's players (timesaver.gg).
const HOURS = (level) => (level < 40 ? 3.7 : level < 50 ? 4.5 : 5.3);
// A quest pays what Blizzard's data says. For one that isn't looked up yet, the average: the share that pay any coin times
// what those pay, in gold (hardcorehelper.com, from the game's quest data).
const PAYS = (questLevel) => (questLevel < 40 ? 0.1 : questLevel < 48 ? 0.25 * 0.63 : questLevel < 55 ? 0.61 * 1.1 : 0.39 * 1.8);
// Quests that charge gold, by their own text.
const TAKES = { 5514: 15, 84157: 20, 8921: 40 };
// Its reward sells for 25g, and the quest after it takes that away for 1g 60s and an insignia.
const BOX = { quest: 96337, next: 96376, sells: 25 };
const MOON = 14342; // Mooncloth
const COOLDOWN = 95 / 24; // days

// ---------- every zone, in the order that keeps its quests worth doing ----------
const CITIES = new Set(["Undercity", "Orgrimmar", "Thunder Bluff"]);
const middle = (g) => g.quests.map((q) => q.lvl).sort((a, b) => a - b)[Math.floor(g.quests.length / 2)];

// What share of the route's XP comes from quests. The rest is from the enemies on the way.
export function questShare(route) {
  let quests = 0, kills = 0;
  for (const o of route?.options ?? []) for (const s of o.steps) { for (const q of s.give ?? []) quests += q.xp; for (const q of s.do ?? []) kills += q.xp; }
  return quests && kills ? quests / (quests + kills) : 0.5;
}

// Finish one zone after the other, by the level of its quests, and see what level that makes. Shuffling the zones changes the
// XP by about 2%, so the order is a suggestion. Half of the kills still count for a quest that's done late.
export function sweep(groups, { level, xp, share, rewards = {} }) {
  let at = level, have = xp;
  const pays = {}; // gold from quests at each level: coin, and what a vendor gives for the rewards
  const zones = groups.filter((g) => g.kind === "zone" && g.quests.length >= 5 && !CITIES.has(g.name)).sort((a, b) => middle(a) - middle(b) || b.quests.length - a.quests.length).map((g) => {
    const from = at;
    for (const q of [...g.quests].sort((a, b) => a.lvl - b.lvl)) {
      const r = rewards[q.id], here = (pays[at] ??= { coin: 0, items: 0 });
      here.coin += r ? r.coin / 10000 : PAYS(q.lvl);
      here.items += r ? r.items / 10000 : 0;
      if (at >= MAX_LEVEL) continue;
      have += questXp(q.xp ?? 0, q.lvl, at) * (0.5 + 0.5 / share);
      while (at < MAX_LEVEL && have >= xpForLevel(at)) { have -= xpForLevel(at); at++; }
    }
    return { name: g.name, left: g.quests.length, open: g.quests.filter((q) => q.s === "open" || q.s === "log").length, from, to: at };
  });
  return { zones, pays };
}

// Everything the quests left would bring, in gold. Of two quests where doing one shuts the other, only the first counts.
export function haul({ groups, either = [] }, rewards) {
  const shut = new Set(either.map(([, b]) => b.id)), has = new Set(), out = { quests: 0, known: 0, coin: 0, items: 0, group: 0 };
  for (const g of groups) for (const q of g.quests) {
    if (shut.has(q.id)) continue;
    has.add(q.id);
    out.quests++;
    const r = rewards[q.id];
    if (!r) { out.coin += PAYS(q.lvl); continue; }
    out.known++;
    out.coin += r.coin / 10000;
    out.items += r.items / 10000;
    if (g.kind === "dungeon" || g.kind === "raid" || q.elite) out.group += (r.coin + r.items) / 10000;
  }
  for (const k of ["coin", "items", "group"]) out[k] = Math.round(out[k]);
  const takes = Object.keys(TAKES).filter((id) => has.has(+id));
  return { ...out, takes: takes.length ? { quests: takes.length, gold: takes.reduce((t, id) => t + TAKES[id], 0) } : undefined, box: has.has(BOX.quest) ? BOX : undefined };
}

// Four stretches of five levels, each with its zones, its dungeons and what the trainer wants.
export function road({ groups, spelunker, level, xp, route, dungeonOf, rewards }) {
  const { zones, pays } = sweep(groups, { level, xp, share: questShare(route), rewards });
  const counts = {};
  for (const a of spelunker) for (const part of a.missing) { const d = dungeonOf(part); if (d && !(counts[d] ??= []).includes(a.name)) counts[d].push(a.name); }
  // Class quests that open at a level still to come.
  const lessons = (groups.find((g) => / quests$/.test(g.name) && g.kind === "class")?.quests ?? []).filter((q) => q.s === "level").map((q) => ({ id: q.id, name: q.name, from: q.from, zone: q.zone, at: q.why }));
  const inside = Object.fromEntries(groups.filter((g) => g.kind === "dungeon").map((g) => [g.name, g.quests.length]));
  const stages = [];
  for (let from = Math.max(40, level - (level % 5)); from < MAX_LEVEL; from += 5) {
    const to = from + 5, here = (l) => l >= from && l < to;
    stages.push({
      from: Math.max(from, level), to,
      zones: zones.filter((z) => here(z.from)),
      lessons: lessons.filter((q) => here(q.at)),
      // A dungeon belongs where a group would first go in. Those already behind the character are on the Lore tab.
      dungeons: Object.entries(DUNGEON_LEVELS).filter(([name, [low]]) => here(low) && (inside[name] || counts[name])).map(([name, [low, high]]) => ({
        name, low, high, quests: inside[name] ?? 0, counts: counts[name], alone: LAST_BOSS[name] && LAST_BOSS[name] + EASY_ALONE <= MAX_LEVEL ? [LAST_BOSS[name] + TRY_ALONE, LAST_BOSS[name] + EASY_ALONE] : undefined })),
      spells: Object.entries(SPELLS).filter(([l]) => +l > level && +l > from && +l <= to && +l < MAX_LEVEL).map(([l, cost]) => [+l, cost]),
    });
  }
  return { stages, after: zones.filter((z) => z.from >= MAX_LEVEL), lessons: lessons.filter((q) => q.at >= MAX_LEVEL), pays };
}

// ---------- 900 gold ----------
const roadTo = (level, xp) => { let t = xp; for (let l = 1; l < level; l++) t += xpForLevel(l); return t; };
const hoursTo = (level, xp) => { let t = 0; for (let l = level; l < MAX_LEVEL; l++) t += HOURS(l) * (l === level ? 1 - xp / xpForLevel(l) : 1); return t; };

export function purse({ level, xp, history, pays, sell, reputations, plan, tailoring }) {
  const honored = reputations.filter((r) => r.name === "Undercity" && r.raw >= 9000).length > 0;
  const hours = hoursTo(level, xp);
  // How much this character has been played lately, in hours of an average player's leveling. The log keeps 30 days.
  const [first, last] = [history[0], history.at(-1)];
  const span = first && last ? (last.login - first.login) / 864e5 : 0, gone = first && last ? hoursTo(first.level, first.xp) - hoursTo(last.level, last.xp) : 0;
  const days = span >= 5 && gone >= 2 ? Math.round(hours / (gone / span)) : null;
  const moon = sell.find((x) => x.id === MOON);
  // Level by level: hours, coin from quests and what the trainer takes. Spells at 60 can wait for the mount.
  const levels = [];
  for (let l = level; l < MAX_LEVEL; l++) levels.push({ level: l, at: roadTo(l, l === level ? xp : 0), hours: l === level ? HOURS(l) * (1 - xp / xpForLevel(l)) : HOURS(l), quests: pays[l]?.coin ?? 0, items: pays[l]?.items ?? 0, spells: SPELLS[l] && l > level ? SPELLS[l] : 0 });
  const out = {
    goal: honored ? RIDING.honored : RIDING.full, full: RIDING.full, honored,
    hours: Math.round(hours), days, span: Math.round(span), levels, at: roadTo(level, xp), end: roadTo(MAX_LEVEL, 0), at60: SPELLS[60],
    quests: Math.round(levels.reduce((n, l) => n + l.quests, 0)), items: Math.round(levels.reduce((n, l) => n + l.items, 0)), spells: Math.round(levels.reduce((n, l) => n + l.spells, 0)),
    moon: moon && { keep: moon.keep, ask: moon.ask, make: moon.make, listings: moon.listings, every: COOLDOWN },
  };
  // Tailoring now, or after Mooncloth has carried it as far as it always gives a point.
  if (tailoring?.plan?.steps?.length && moon) {
    const cost = (p) => p.mats - p.back + p.fees + (p.ranks ?? []).reduce((n, k) => n + k.fee, 0);
    const ways = {};
    for (let p = tailoring.points; p < 270; p++) if (p === tailoring.points || p % 5 === 0) ways[p] = Math.round(cost(p === tailoring.points ? tailoring.plan : plan(tailoring.id, p, tailoring.cap)));
    ways[270] = Math.round(cost(plan(tailoring.id, Math.max(270, tailoring.points), tailoring.cap)));
    out.tailoring = { points: tailoring.points, ways };
  }
  return out;
}

// ---------- what a green or blue is worth taken apart ----------
// By the level needed to wear it: [dust, how many], [essence, how many], shard. Two tables for Forever agree on what comes out
// (wow-professions.com, bootybaybroker.com). The odds are from Classic logs and small Forever samples.
const APART = [
  [31, 35, [11137, 1.5], [11135, 1.5], 11139, 0.2, 0.05], [36, 40, [11137, 3.5], [11174, 1.5], 11177, 0.2, 0.05], [41, 45, [11176, 1.5], [11175, 1.5], 11178, 0.2, 0.05],
  [46, 50, [11176, 3.5], [16202, 1.5], 14343, 0.22, 0.03], [51, 55, [16204, 1.5], [16203, 1.5], 14344, 0.22, 0.03], [56, 60, [16204, 3.5], [16203, 2.5], 14344, 0.22, 0.03],
];
export function apart(prices, level) {
  const each = (id) => (prices[id] ? prices[id].twenty * 0.95 : null);
  return APART.filter(([, high]) => high >= level - 5).map(([low, high, [dust, d], [essence, e], shard, small, rare]) => {
    const [a, b, c] = [dust, essence, shard].map(each);
    if (a == null || b == null || c == null) return null;
    return { low, high, armor: Math.round(0.75 * d * a + small * e * b + rare * c), weapon: Math.round(0.75 * e * b + small * d * a + rare * c), rare: Math.round(c), dust, essence, shard };
  }).filter(Boolean);
}

// ---------- Uldaman ----------
const ANNORA = 11073, NEEDED = 250; // her last recipes open at 250
// Levels from QuestieDB. The scorpids around her aren't elites, everything on the way is.
const WAY = { scorpids: [35, 36], elites: [36, 40], sentinel: 42 };

// How many tries it takes to be all but sure of a point at every step: the average and two standard deviations more.
function tries(band, from, to) {
  let mean = 0, spread = 0;
  for (let s = from; s < to; s++) { const p = chance(band, s); if (!p) return null; mean += 1 / p; spread += (1 - p) / (p * p); }
  return { mean, sure: Math.ceil(mean + 2 * Math.sqrt(spread)) };
}

export function uldaman({ book, plan, skill, level, group, name }) {
  if (!skill || skill.cap >= 300 && skill.points >= NEEDED) return null;
  const known = new Set(book.known);
  const hers = Object.entries(book.recipes).filter(([, r]) => r.line === skill.id && r.trainer?.who.length === 1 && r.trainer.who[0] === ANNORA)
    .map(([id, r]) => ({ id: +id, name: r.name, skill: r.trainer.skill, fee: r.trainer.fee, known: known.has(+id) || undefined })).sort((a, b) => a.skill - b.skill || a.fee - b.fee);
  const rank = book.ranks[skill.id].find((k) => k.cap === 300);
  const out = { points: skill.points, cap: skill.cap, needed: NEEDED, artisan: { fee: rank.fee, skill: rank.skill, level: rank.level }, recipes: hers, way: WAY, quests: group?.quests.map((q) => ({ id: q.id, name: q.name, lvl: q.lvl, s: q.s, why: q.why, from: q.from, zone: q.zone })) ?? [] };
  const p = plan(skill.id, skill.points, skill.cap, NEEDED);
  if (!p.steps.length || p.reached < NEEDED) return out;

  // Up to 225 at home, and the rest in her room.
  const stop = Math.max(225, skill.points), before = { buy: new Map(), learn: [], steps: [], mats: 0, back: 0 }, there = { buy: new Map(), steps: [], mats: 0 };
  const add = (to, list, times) => { for (const b of list) { const old = to.get(b.id); to.set(b.id, { ...b, amount: (old?.amount ?? 0) + b.amount * times }); } };
  for (const st of p.steps) {
    const r = book.recipes[st.id], all = tries(r.band, st.from, st.to)?.mean || st.crafts;
    const home = st.to <= stop ? 1 : st.from >= stop ? 0 : tries(r.band, st.from, stop).mean / all;
    if (st.learn) before.learn.push({ id: st.id, name: st.name, ...st.learn });
    if (home) {
      add(before.buy, st.buy, home);
      before.mats += st.mats * home; before.back += st.back * home;
      before.steps.push({ id: st.id, item: st.item, name: st.name, from: st.from, to: Math.min(st.to, stop), crafts: Math.ceil(st.crafts * home - 1e-6), rod: st.rod });
    }
    if (home < 1) {
      const t = tries(r.band, Math.max(st.from, stop), st.to), sure = st.rod ? 1 : t.sure;
      const scale = sure / st.crafts;
      add(there.buy, st.buy, scale);
      there.mats += st.mats * scale;
      there.steps.push({ id: st.id, item: st.item, name: st.name, from: Math.max(st.from, stop), to: st.to, crafts: Math.ceil((st.rod ? 1 : t.mean) - 1e-6), sure, rod: st.rod });
    }
  }
  const tidy = (m) => [...m.values()].map((b) => ({ ...b, name: b.name ?? name(b.id), amount: Math.ceil(b.amount - 1e-6) })).sort((a, b) => b.amount * b.each - a.amount * a.each);
  const training = p.ranks.filter((k) => k.cap < 300);
  return {
    ...out, stop,
    before: { steps: before.steps, learn: before.learn, ranks: training, buy: tidy(before.buy), mats: Math.round(before.mats), back: Math.round(before.back), fees: before.learn.reduce((n, l) => n + l.fee, 0) + training.reduce((n, k) => n + k.fee, 0) },
    there: { steps: there.steps, buy: tidy(there.buy), mats: Math.round(there.mats) },
  };
}
