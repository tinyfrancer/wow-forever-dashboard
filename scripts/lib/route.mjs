// Plans the way to the next goal: which quests to pick up, where to go, and in what order.
// Pure functions, no files and no network.

// w: yards across. fly and walk: minutes from the nearest capital, with the flight point and without it.
// Towns are the Horde's. places: names a player would recognise, as [name, x, y, radius]. The first one is where you arrive.
const zone = (name, w, fly, walk, places, travel) => ({ name, w, fly, walk, places, travel });
export const ZONES = {
  33: zone("Stranglethorn Vale", 6381, 7, 7, [["Grom'gol", 32.3, 28.5, 5], ["Booty Bay", 27.5, 76, 6], ["Nesingwary's camp", 35.7, 10.7, 4], ["the Ruins of Zul'Kunda", 24, 11, 6], ["Kurzen's Compound", 47, 7.5, 6], ["the Vile Reef", 24.5, 24.5, 5], ["Mistvale Valley", 33, 65, 6]], "Take the zeppelin from Orgrimmar to Grom'gol."),
  405: zone("Desolace", 4496, 10, 25, [["Shadowprey Village", 24, 70.5, 6], ["Ghost Walker Post", 55.8, 58.5, 5], ["Kormek's Hut", 62.3, 39, 4], ["Magram Village", 74.5, 68, 5], ["Mannoroc Coven", 52, 77, 6], ["the Kodo Graveyard", 51.5, 59.5, 4]]),
  16591: zone("Riverglades", 4000, 20, 34, [["Powderfuse Port", 79.3, 53.5, 5], ["Rog'mar", 59.8, 46.4, 4], ["Bolder'ok", 65, 16, 5], ["Na'zok's camp", 71, 28, 4], ["Sunnyglade", 47.5, 50, 5], ["Meadowsbrook", 46, 81, 5], ["Turner's Logging Camp", 40, 63, 5]], "Fly by way of Stonard if you have that flight point. Otherwise take the boat from Steamwheedle Port in Tanaris to Powderfuse Port."),
  45: zone("Arathi Highlands", 3600, 15, 25, [["Hammerfall", 73.5, 33, 5], ["Faldir's Cove", 32.8, 81.5, 5]]),
  267: zone("Hillsbrad Foothills", 3200, 12, 20, [["Tarren Mill", 62.3, 20.4, 5]]),
  36: zone("Alterac Mountains", 2800, 14, 22, [], "Fly to Tarren Mill and head north."),
  400: zone("Thousand Needles", 4400, 9, 18, [["Freewind Post", 45.5, 50.5, 5]]),
  3: zone("Badlands", 2488, 18, 26, [["Kargath", 5, 46.8, 5]]),
  15: zone("Dustwallow Marsh", 5250, 9, 24, [["Brackenwall Village", 36.2, 31.5, 5], ["Swamplight Manor", 55.4, 26, 4]]),
  8: zone("Swamp of Sorrows", 2294, 18, 26, [["Stonard", 46.5, 55.5, 5], ["the Harborage", 25.8, 31.5, 4]]),
  47: zone("The Hinterlands", 3850, 16, 30, [["Revantusk Village", 79, 81.5, 5]]),
  440: zone("Tanaris", 6900, 15, 28, [["Gadgetzan", 51.6, 25.4, 5], ["Steamwheedle Port", 67, 23, 4]]),
  357: zone("Feralas", 6950, 14, 28, [["Camp Mojache", 75, 45, 5]]),
  16651: zone("Shen'dralas", 4000, 16, 34, [["the inn", 42.4, 69.7, 4]]),
  51: zone("Searing Gorge", 2231, 20, 30, [["Thorium Point", 34.8, 30.9, 5]]),
  490: zone("Un'Goro Crater", 3700, 18, 32, [["Marshal's Refuge", 45.2, 5.8, 5]]),
  361: zone("Felwood", 5750, 13, 26, [["Bloodvenom Post", 34.4, 54, 5]]),
  16: zone("Azshara", 5070, 9, 18, [["Valormok", 22, 49.6, 5]]),
  46: zone("Burning Steppes", 2929, 20, 32, [["Flame Crest", 65.7, 24.2, 5]]),
  28: zone("Western Plaguelands", 4300, 14, 22, [["the Bulwark", 26, 56, 5]]),
  139: zone("Eastern Plaguelands", 3870, 18, 32, [["Light's Hope Chapel", 80, 59, 5]]),
  618: zone("Winterspring", 7100, 18, 34, [["Everlook", 60.5, 36.3, 5]]),
  1377: zone("Silithus", 3483, 20, 36, [["Cenarion Hold", 48.7, 36.7, 5]]),
};
const NEIGHBOURS = { "45-267": 5, "36-267": 3, "36-45": 7, "3-33": 14, "8-33": 14, "3-8": 10, "3-45": 14, "45-47": 8, "47-267": 8, "357-405": 9, "357-400": 8, "400-440": 7, "440-490": 6, "3-51": 6, "46-51": 4, "28-139": 5, "361-618": 6, "490-1377": 6 };
const RUN = 5.6 * 60; // yards a minute on foot, with detours
const PACE = 1.2; // stretches the planner's minutes to the pace players publish

export const MAX_LEVEL = 60;
export const goalFor = (level) => (level >= MAX_LEVEL ? null : level < 40 ? 40 : Math.min(MAX_LEVEL, level + 2));

// Forever uses the original 1-60 curve (4,084,700 XP in total).
export function xpForLevel(level) {
  const d = level <= 28 ? 0 : level === 29 ? 1 : level === 30 ? 3 : level === 31 ? 6 : 5 * (level - 30);
  return Math.floor(((8 * level + d) * (45 + 5 * level)) / 100 + 0.5) * 100;
}
export function xpTo({ level, xp }, goal) {
  let left = -xp;
  for (let l = level; l < goal; l++) left += xpForLevel(l);
  return left;
}
// Classic's rule: a quest pays in full until you are more than five levels above it.
const share = (level, questLevel) => {
  const over = level - questLevel;
  return over <= 5 ? 1 : [0.8, 0.6, 0.4, 0.2][over - 6] ?? 0.1;
};
export const questXp = (xp, questLevel, level) => (questLevel ? Math.round((xp * share(level, questLevel)) / 5) * 5 : xp);
function killXp(level, mob) {
  const base = 5 * level + 45;
  if (mob >= level) return Math.round(base * (1 + 0.05 * Math.min(4, mob - level)));
  if (mob <= level - 5 - Math.floor(level / 10)) return 0;
  return Math.round(base * (1 - (level - mob) / (level >= 40 ? 13 : 12)) * 0.9);
}

const near = (a, b) => Math.hypot((a.x - b.x) * 1.5, a.y - b.y); // zone maps are 3:2
const arrive = (z) => { const [, x, y] = ZONES[z].places[0] ?? ["", 50, 50]; return { z, x, y }; };
const flightApart = ([, x, y], p) => near({ x, y }, p) < 6;
function walk(a, b) {
  const { w, places } = ZONES[a.z];
  const minutes = Math.hypot(((a.x - b.x) / 100) * w, (((a.y - b.y) / 100) * w * 2) / 3) / RUN;
  // Grom'gol and Booty Bay are a short flight apart.
  const hubs = a.z === 33 ? places.slice(0, 2) : [];
  const byAir = hubs.length && hubs.some((h) => flightApart(h, a) && hubs.some((g) => g !== h && flightApart(g, b)));
  return byAir ? Math.min(minutes, 3.5) : minutes;
}

// Why a quest can't be on the route right now, or null when it can.
function problem(q, level) {
  if (q.not) return q.not;
  if (q.obj.some((o) => o.lo > level + 2 || o.hi > level + 3)) return "enemies too high";
  if (share(level, q.lvl) < 0.5) return "worth too little now";
  if (!ZONES[q.end?.z] || q.obj.some((o) => !ZONES[o.z])) return "far away";
  return null;
}
const unlocked = (q, done, level) => q.min <= level && (!q.any.length || q.any.some((id) => done.has(id))) && q.all.every((id) => done.has(id)) && !q.excl.some((id) => done.has(id));

function cluster(points, radius) {
  const out = [];
  for (const p of points) {
    const c = out.find((o) => near(o, p) < radius);
    if (!c) { out.push({ z: p.z, x: p.x, y: p.y, items: [p] }); continue; }
    c.items.push(p);
    c.x += (p.x - c.x) / c.items.length;
    c.y += (p.y - c.y) / c.items.length;
  }
  return out;
}
// Quests that need the same enemies share their kills.
function campWork(items, level) {
  const groups = [];
  let other = 0;
  for (const { o } of items) {
    if (!o.kills) { other += Math.min(o.n, 12) * 0.5 + 0.5; continue; }
    const g = groups.find((x) => o.mobs.some((m) => x.mobs.has(m)));
    if (g) { g.kills = Math.max(g.kills, o.kills); o.mobs.forEach((m) => g.mobs.add(m)); }
    else groups.push({ mobs: new Set(o.mobs), kills: o.kills, level: (o.lo + o.hi) / 2 });
  }
  const pace = (mob) => 0.75 * Math.min(2, Math.max(0.7, 1 + (mob - level) * (mob > level ? 0.15 : 0.05)));
  const sum = (f) => groups.reduce((n, g) => n + f(g), 0);
  return { kills: sum((g) => g.kills), xp: Math.round(sum((g) => g.kills * killXp(level, Math.round(g.level)))), minutes: sum((g) => g.kills * pace(g.level)) + other };
}

// Picks the zone that pays best per minute, works it until it thins out, then moves on.
// quests: from scripts/quests.mjs. known: ids of zones the character has been to. first: a zone to start in.
// spare: XP to plan past the goal, so the page still gets there when a quest is skipped.
export function plan(quests, { level, xp, goal, known, first, spare = 0 }) {
  const need = xpTo({ level, xp }, goal);
  const enough = (s) => s.total >= need + spare;
  const cost = (z) => (z ? (known.has(z) ? ZONES[z].fly : ZONES[z].walk) : 0);
  const hop = (from, to) => (from === to ? 0 : NEIGHBOURS[[from, to].sort((a, b) => a - b).join("-")] ?? cost(from) + cost(to) + (from ? 1 : 0));
  const key = (q, i) => `${q.id}:${i}`;
  const gain = (s, amount) => {
    s.xp += amount; s.total += amount;
    while (s.level < MAX_LEVEL && s.xp >= xpForLevel(s.level)) { s.xp -= xpForLevel(s.level); s.level++; }
  };
  const copy = (s) => ({ ...s, done: new Set(s.done), held: new Map(s.held), found: new Set(s.found), steps: s.steps.map((x) => ({ ...x })) });

  function work(s, z) {
    if (s.pos?.z !== z) {
      s.clock += hop(s.pos?.z ?? 0, z) + 2;
      s.steps.push({ type: "travel", z, level: s.level, clock: s.clock });
      s.pos = arrive(z);
    }
    for (let guard = 0; guard < 90 && !enough(s); guard++) {
      const okay = (q) => !problem(q, s.level);
      const held = [...s.held.values()].filter(okay);
      const ready = held.filter((q) => q.end.z === z && q.obj.every((o, i) => s.found.has(key(q, i))));
      const open = quests.filter((q) => !q.log && !s.done.has(q.id) && !s.held.has(q.id) && okay(q) && unlocked(q, s.done, s.level)
        && q.start?.z === z && q.end.z === z && q.obj.every((o) => o.z === z));
      const options = [];
      for (const c of cluster([...open.map((q) => ({ ...q.start, q, take: true })), ...ready.map((q) => ({ ...q.end, q }))], 4)) {
        const value = c.items.reduce((n, i) => n + questXp(i.q.xp, i.q.lvl, s.level) * (i.take ? 0.6 : 0.75), 0);
        options.push({ type: "hub", ...c, value, minutes: walk(s.pos, c) + 0.7 + c.items.length * 0.15 });
      }
      const todo = held.filter((q) => q.end.z === z || q.log).flatMap((q) => q.obj.map((o, i) => ({ z: o.z, x: o.x, y: o.y, q, o, i }))).filter((t) => t.z === z && !s.found.has(key(t.q, t.i)));
      for (const c of cluster(todo, 9)) {
        const w = campWork(c.items, s.level);
        const value = c.items.reduce((n, i) => n + (questXp(i.q.xp, i.q.lvl, s.level) * 0.75) / i.q.obj.length, 0) + w.xp * 0.55;
        options.push({ type: "camp", ...c, work: w, value, minutes: walk(s.pos, c) + w.minutes });
      }
      options.sort((a, b) => b.value / (b.minutes + 1.5) - a.value / (a.minutes + 1.5));
      const best = options[0];
      if (!best || best.value / (best.minutes + 1) < 130) break;
      s.clock += best.minutes;
      s.pos = { z, x: best.x, y: best.y };
      if (best.type === "camp") {
        for (const i of best.items) s.found.add(key(i.q, i.i));
        gain(s, best.work.xp);
        s.steps.push({ type: "camp", ...s.pos, items: best.items.map(({ q, o }) => ({ q, o, own: campWork([{ o }], s.level).xp })), kills: best.work.kills, xp: best.work.xp, level: s.level, clock: s.clock });
        continue;
      }
      const give = [], take = [];
      for (const { q, take: isNew } of best.items) if (!isNew) {
        const amount = questXp(q.xp, q.lvl, s.level);
        give.push({ q, xp: amount });
        s.held.delete(q.id); s.done.add(q.id);
        gain(s, amount);
      }
      for (const { q, take: isNew } of best.items) if (isNew) { take.push(q); s.held.set(q.id, q); }
      const last = s.steps.at(-1);
      const step = last?.type === "hub" && near(last, s.pos) < 4 ? last : { type: "hub", ...s.pos, give: [], take: [], xp: 0 };
      Object.assign(step, { give: [...step.give, ...give], take: [...step.take, ...take], xp: step.xp + give.reduce((n, g) => n + g.xp, 0), level: s.level, clock: s.clock });
      if (step !== last) s.steps.push(step);
    }
    return s;
  }

  let state = { level, xp, total: 0, clock: 0, pos: null, done: new Set(), found: new Set(), steps: [], held: new Map(quests.filter((q) => q.log).map((q) => [q.id, q])) };
  let last = null;
  for (let leg = 0; leg < 8 && !enough(state); leg++) {
    let best = null;
    for (const z of Object.keys(ZONES).map(Number)) {
      if (z === last || (leg === 0 && first && z !== first)) continue;
      const next = work(copy(state), z);
      const got = next.total - state.total;
      if (got < 2500 && !enough(next)) continue;
      const rate = (got / (next.clock - state.clock)) * (known.has(z) ? 1.05 : 1); // on a near tie, somewhere familiar
      if (!best || rate > best.rate) best = { next, rate, z };
    }
    if (!best) break;
    state = best.next;
    last = best.z;
  }
  let sum = 0;
  const arrival = state.steps.find((s) => (sum += s.xp ?? 0) >= need);
  return { steps: state.steps, minutes: (arrival ?? state).clock * PACE, reached: Boolean(arrival) };
}

// ---------- in words, for the page ----------
const capital = (t) => t[0].toUpperCase() + t.slice(1);
export function placeName(p, camp) {
  const { name, places } = ZONES[p.z];
  const here = places.find(([, x, y, r]) => near({ x, y }, p) < r * (camp ? 0.8 : 1.5));
  if (here) return capital(here[0]);
  const [closest] = [...places].sort((a, b) => near({ x: a[1], y: a[2] }, p) - near({ x: b[1], y: b[2] }, p));
  if (!closest) return name;
  const dx = (p.x - closest[1]) * 1.5, dy = p.y - closest[2];
  const ns = Math.abs(dy) > Math.abs(dx) * 0.42 ? (dy < 0 ? "north" : "south") : "";
  const ew = Math.abs(dx) > Math.abs(dy) * 0.42 ? (dx < 0 ? "west" : "east") : "";
  return `${capital(ns + ew)} of ${closest[0]}`;
}
function objective(o) {
  const levels = o.lo ? `, level ${o.lo}${o.hi > o.lo ? ` to ${o.hi}` : ""}` : "";
  const what = `${o.n > 1 ? `${o.n} × ` : ""}${o.w}`;
  if (o.t === "go") return o.w;
  if (o.t === "kill") return `Kill ${what}${levels}`;
  return o.mobs ? `${what}, from ${o.mobs.slice(0, 3).join(", ")}${o.mobs.length > 3 ? " and others" : ""}${levels}` : `${what}, lying around here`;
}
const round = (n) => Math.round(n * 10) / 10;
// The page can drop a skipped quest by itself, so each step says what every quest in it brings.
function describe(s, before) {
  const step = { type: s.type, zone: s.z, minutes: Math.max(1, Math.round((s.clock - before) * PACE)) };
  if (s.type === "travel") {
    const [place] = ZONES[s.z].places;
    return { ...step, name: `Travel to ${ZONES[s.z].name}`, note: ZONES[s.z].travel ?? (place ? `Head for ${place[0]}.` : "") };
  }
  Object.assign(step, { x: round(s.x), y: round(s.y), name: placeName(s, s.type === "camp") });
  if (s.type === "camp") {
    const parts = new Map();
    for (const { q, o, own } of s.items) { const p = parts.get(q) ?? { notes: [], own: 0 }; p.notes.push(objective(o)); p.own += own; parts.set(q, p); }
    const own = [...parts.values()].reduce((n, p) => n + p.own, 0);
    return { ...step, kills: s.kills, do: [...parts].map(([q, p]) => ({ id: q.id, note: `${p.notes.join(". ")}.`, xp: own ? Math.round((s.xp * p.own) / own) : 0 })) };
  }
  const quick = new Set(s.give.map((g) => g.q).filter((q) => s.take.includes(q)));
  return {
    ...step,
    give: s.give.map(({ q, xp }) => ({ id: q.id, xp, note: quick.has(q) ? `Get it from ${q.start.name}, then hand it to ${q.end.name}` : `To ${q.end.name}` })),
    take: s.take.filter((q) => !quick.has(q)).map((q) => ({ id: q.id, note: q.start.kind === "npc" ? `From ${q.start.name}` : `From the ${q.start.name} on the ground` })),
  };
}

// The best route, plus the same goal with a different first zone.
export function routes(quests, state, count = 3) {
  const zones = Object.keys(ZONES).map(Number);
  const start = (p) => p.steps[0].z;
  // A short stop on the way to the same zone isn't a different route.
  const different = (p) => { const leave = p.steps.findIndex((s, i) => i && s.type === "travel"); return leave < 0 || (p.steps[leave - 1].clock * PACE) / p.minutes >= 0.25; };
  const time = (p) => p.minutes / (state.known.has(start(p)) ? 1.05 : 1); // on a near tie, somewhere familiar
  return zones.map((first) => plan(quests, { ...state, first })).filter((p) => p.reached && different(p))
    .sort((a, b) => time(a) - time(b)).slice(0, count)
    .map((p) => ({ zone: start(p), steps: p.steps.map((s, i) => describe(s, p.steps[i - 1]?.clock ?? 0)) }));
}

// Names of the quests on these routes, and which of them each one waits for.
export function questList(quests, options) {
  const used = new Set(options.flatMap((o) => o.steps.flatMap((s) => [...(s.do ?? []), ...(s.give ?? []), ...(s.take ?? [])].map((q) => q.id))));
  return Object.fromEntries(quests.filter((q) => used.has(q.id)).map((q) => [q.id, { name: q.name, all: q.all.filter((id) => used.has(id)), any: q.any.filter((id) => used.has(id)) }]));
}
