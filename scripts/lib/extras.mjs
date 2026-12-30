// The parts of the page that aren't the route: things to make, things to sell, what to do at 40,
// Legacy Points and dungeons. Pure functions, no files and no network.
import { DUNGEON_LEVELS } from "./dungeons.mjs";

const SLOTS = { HEAD: "Head", NECK: "Neck", SHOULDER: "Shoulders", CLOAK: "Back", BACK: "Back", CHEST: "Chest", ROBE: "Chest", WRIST: "Wrist", HAND: "Hands", HANDS: "Hands", WAIST: "Waist", LEGS: "Legs", FEET: "Feet" };
// What a point of each stat is worth to a damage caster while leveling, next to one spell power.
const WORTH = { SPELL_POWER: 1, SPELL_DAMAGE: 1, INTELLECT: 0.4, STAMINA: 0.25, SPIRIT: 0.2 };
const SCHOOL = { Fire: "FIRE", Frost: "FROST", Arcane: "ARCANE" };
const NAMES = { SPELL_POWER: "spell power", SPELL_DAMAGE: "spell power", INTELLECT: "Intellect", STAMINA: "Stamina", SPIRIT: "Spirit", FIRE_DAMAGE: "Fire damage", FROST_DAMAGE: "Frost damage", ARCANE_DAMAGE: "Arcane damage" };

// "+14 Fire Damage" -> ["FIRE_DAMAGE", 14]. The words are the same in both places Blizzard lists stats.
const read = (text) => { const m = /([+-]?\d+) (.+)$/.exec(text); return m && [m[2].toUpperCase().replace(/ /g, "_"), Number(m[1])]; };
const totals = (texts) => { const out = {}; for (const t of texts ?? []) { const s = read(t); if (s) out[s[0]] = (out[s[0]] ?? 0) + s[1]; } return out; };
const score = (stats, tree) => Object.entries(stats).reduce((n, [k, v]) => n + v * (WORTH[k] ?? (k === `${SCHOOL[tree]}_DAMAGE` ? 1 : 0)), 0);
const difference = (a, b) => {
  const out = {};
  for (const [stats, sign] of [[a, 1], [b, -1]]) for (const [k, v] of Object.entries(stats)) if (NAMES[k]) out[NAMES[k]] = (out[NAMES[k]] ?? 0) + sign * v;
  return Object.entries(out).filter(([, v]) => v).sort((x, y) => y[1] - x[1]);
};

// What one of something costs: from a vendor, at auction, or made from cheaper parts.
export function costs({ recipes, goods, sold, prices }) {
  const vendor = new Set(sold.filter((id) => /thread|dye|bleach|vial|simple wood/i.test(goods[id]?.name ?? "")));
  const making = new Map(Object.values(recipes).filter((r) => /^Bolt of/.test(r.name)).map((r) => [r.item, r]));
  const each = (id) => {
    const from = [vendor.has(id) && goods[id].price, prices[id]?.twenty];
    const bolt = making.get(id);
    if (bolt) from.push(of(bolt));
    const known = from.filter((v) => v > 0);
    return known.length ? Math.min(...known) : null;
  };
  const of = (r) => {
    let sum = 0;
    for (const [id, amount] of r.parts) { const one = each(id); if (one == null || !amount) return null; sum += one * amount; }
    return sum / (r.makes || 1);
  };
  return { each, of };
}

export function upgrades({ recipes, goods, prices, gear, level, tree }, cost) {
  const worn = Object.fromEntries(gear.map((g) => [SLOTS[g.type], { ...g, sum: totals(g.stats) }]));
  const best = {};
  for (const r of Object.values(recipes)) {
    const item = goods[r.item];
    const slot = SLOTS[item?.slot];
    if (!slot || !item.stats || (item.needs ?? 0) > level + 5) continue;
    const sum = totals(item.stats.map((s) => s[2]));
    const gain = score(sum, tree) - score(worn[slot]?.sum ?? {}, tree);
    if (gain < 2) continue;
    // One to wear now, and one to grow into if it is better still.
    const when = item.needs <= level ? "now" : "later";
    const spot = `${slot} ${when}`;
    if (!best[spot] || gain > best[spot].gain) best[spot] = {
      slot, gain, id: r.item, name: item.name, quality: item.quality, level: item.level, needs: item.needs > level ? item.needs : undefined, from: item.needs,
      icon: item.icon, stats: item.stats.map((s) => s[2]), change: difference(sum, worn[slot]?.sum ?? {}), over: worn[slot]?.name,
      make: cost.of(r), buy: item.bound ? null : prices[r.item]?.low ?? null, bound: item.bound,
      parts: r.parts.map(([id, amount]) => ({ id, name: goods[id]?.name ?? "Unknown", amount, cost: cost.each(id) })),
    };
  }
  return Object.values(best).filter((b) => !b.needs || b.gain > (best[`${b.slot} now`]?.gain ?? 0) + 1).sort((a, b) => (a.needs ?? 0) - (b.needs ?? 0) || b.gain - a.gain);
}

// The auction house keeps 5%. Only things with a real market: several sellers, not one hopeful listing.
export function toSell({ recipes, goods, prices }, cost) {
  const out = [];
  for (const r of Object.values(recipes)) {
    const item = goods[r.item], price = prices[r.item], make = cost.of(r);
    if (!item || !price || make == null || item.bound || price.listings < 8) continue;
    const ask = Math.min(price.twenty, price.low * 1.5);
    const keep = ask * 0.95 - make;
    if (keep >= 1000 && keep / make > 0.15) out.push({ id: r.item, name: item.name, quality: item.quality, ask, make, keep, listings: price.listings });
  }
  return out.sort((a, b) => b.keep - a.keep).slice(0, 8);
}

export function legacy(achievements, mine, { level, skills, className }) {
  const have = new Map(mine.map((a) => [a.id, a]));
  const all = Object.entries(achievements).filter(([, a]) => /Legacy Point/.test(a.reward ?? "")).map(([id, a]) => ({ id: Number(id), ...a }));
  const out = [];
  for (const a of all) {
    const m = have.get(a.id);
    if (m?.completed_timestamp) continue;
    const rank = /^(Novice|Experienced|Master) (.+)$/.exec(a.name);
    if (rank && rank[2] === className) {
      const need = { Novice: 25, Experienced: 45, Master: 60 }[rank[1]];
      out.push({ name: a.name, share: level / need, left: `Reach level ${need}`, kind: "level" });
    } else if (/Skill$/.test(a.criteria?.[0]?.name ?? "")) {
      const skill = skills.find((s) => a.criteria[0].name.includes(s.name));
      const need = a.criteria[0].amount;
      if (skill) out.push({ name: a.name, share: skill.points / need, left: `${need - skill.points} ${skill.name} points to go${skill.cap < need ? `, and you're trained to ${skill.cap}` : ""}`, kind: skill.name });
    } else if (/Spelunker$/.test(a.name)) {
      const done = new Set((m?.criteria?.child_criteria ?? []).filter((c) => c.is_completed).map((c) => c.id));
      const missing = a.criteria.filter((c) => !done.has(c.id)).map((c) => c.name);
      out.push({ name: a.name, share: 1 - missing.length / a.criteria.length, left: missing.length > 6 ? `${missing.length} dungeons to finish` : `Still to finish: ${missing.join(" and ")}`, missing, kind: "dungeons" });
    }
  }
  // One step at a time: the next rank of each kind, not the ones behind it.
  const next = new Map();
  for (const a of out.sort((x, y) => y.share - x.share)) if (!next.has(a.kind)) next.set(a.kind, a);
  return { earned: all.filter((a) => have.get(a.id)?.completed_timestamp).map((a) => a.name), next: [...next.values()].sort((a, b) => b.share - a.share), spelunker: out.filter((a) => a.missing) };
}

export function dungeons(quests, spelunker, level) {
  const out = {};
  const at = (name) => (out[name] ??= { name, levels: DUNGEON_LEVELS[name].slice(0, 2), where: DUNGEON_LEVELS[name][2], xp: 0, quests: [], counts: [] });
  for (const q of quests) {
    if (!q.inside || (!q.log && (q.min > level || q.any.length || q.all.length))) continue;
    const d = at(q.inside);
    d.quests.push({ id: q.id, name: q.name, xp: q.now, log: q.log, from: q.log ? undefined : q.start?.name });
    d.xp += q.now;
  }
  for (const a of spelunker) for (const missing of a.missing) {
    const name = Object.keys(DUNGEON_LEVELS).find((d) => missing.replace(/^The /, "").startsWith(d.replace(/^The /, "")));
    const [low, high] = DUNGEON_LEVELS[name] ?? [];
    // The first list in full, and from the later ones what is near the character's level.
    if (name && low <= level + 2 && (a.name.startsWith("Novice") || high >= level - 2 || out[name])) { const d = at(name); if (!d.counts.includes(a.name)) d.counts.push(a.name); }
  }
  const fits = (d) => d.levels[0] <= level + 1 && d.levels[1] >= level - 1;
  return Object.values(out).map((d) => ({ ...d, fits: fits(d) })).sort((a, b) => b.xp - a.xp || b.counts.includes("Novice Spelunker") - a.counts.includes("Novice Spelunker") || b.fits - a.fits || a.levels[0] - b.levels[0]);
}
