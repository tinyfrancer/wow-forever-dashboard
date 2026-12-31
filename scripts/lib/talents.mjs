// The Arcane plan: which talents to have at each level from 40 to 60, and why. Pure functions, no files and no network.
// Rows, ranks and what unlocks what are from Blizzard's own talent tree (Dec 31, 2026). The build it ends on, 36 Arcane,
// 12 Fire and 3 Frost, is the one two leveling guides to Forever end on (conquestcapped.com, grindclassic.com). They spend
// it point by point from level 10. A reset lets the first 31 go straight into what does the most, so the order differs.
export const TREE = "Arcane";
const FIRST = 10; // the level of the first talent point

// name: [tree, row, ranks, spell, what it needs in full first]
export const TALENTS = {
  "Wand Specialization": ["Arcane", 1, 2, 6057],
  "Improved Channeling": ["Arcane", 1, 5, 11237],
  "Arcane Subtlety": ["Arcane", 2, 2, 11210],
  "Missile Barrage": ["Arcane", 2, 2, 400588],
  "Arcane Concentration": ["Arcane", 2, 5, 11213],
  "Arcane Geometry": ["Arcane", 3, 2, 11247],
  "Arcane Blast": ["Arcane", 3, 1, 400574],
  "Arcane Impact": ["Arcane", 3, 3, 11242],
  "Arcane Wrath": ["Arcane", 4, 1, 1326079, "Arcane Blast"],
  "Arcane Meditation": ["Arcane", 4, 3, 18462, "Arcane Concentration"],
  "Presence of Mind": ["Arcane", 5, 1, 12043],
  "Arcane Mind": ["Arcane", 5, 5, 11232],
  "Arcane Instability": ["Arcane", 6, 3, 15058],
  "Arcane Power": ["Arcane", 7, 1, 12042, "Presence of Mind"],
  Incineration: ["Fire", 1, 5, 18459],
  Accelerant: ["Fire", 1, 5, 11069],
  "Improved Fire Blast": ["Fire", 3, 2, 11078],
  Precision: ["Frost", 1, 3, 29438],
};
export const SPELLS = Object.values(TALENTS).map(([, , , spell]) => spell);

// What to have at 40, and then what every level adds: [talent, points, why].
const BASE = { "Improved Channeling": 5, "Missile Barrage": 2, "Arcane Concentration": 5, "Arcane Blast": 1, "Arcane Impact": 3, "Arcane Wrath": 1, "Arcane Meditation": 3, "Presence of Mind": 1, "Arcane Mind": 5, "Arcane Instability": 3, Precision: 2 };
const STEPS = [
  ["Arcane Subtlety", 1, "Less of your damage is resisted, and it opens the last row."],
  ["Arcane Power", 1, "30% more damage for 15 seconds, every 3 minutes."],
  ["Precision", 1, "Fewer misses on enemies above your level."],
  ["Incineration", 5, "10% more critical strikes with Arcane Blast."],
  ["Accelerant", 5, "Arcane Wrath casts half a second faster."],
  ["Arcane Subtlety", 1, "The rest of it."],
  ["Improved Fire Blast", 2, "An instant finish from further away."],
  ["Arcane Geometry", 2, "Six yards more range."],
  ["Wand Specialization", 2, "Your wand finishes 25% harder."],
];
const FROM = 40, TO = 60;

// Talents only give the first rank. The trainer sells the rest, in gold (pewpewshop.pro, Nov 2026).
const RANKS = [["Arcane Blast", 30, 0.65], ["Arcane Wrath", 36, 1.15], ["Arcane Blast", 40, 1.36], ["Arcane Wrath", 48, 2.31], ["Arcane Blast", 50, 2.42]];
export const RESETS = [1, 5, 10]; // the first three, in gold, as players paid

const list = [];
{ let level = FROM + 1; for (const [name, points, why] of STEPS) { list.push({ name, points, from: level, to: level + points - 1, why }); level += points; } }

// The ranks to have at a level, in the order the trees let you click them.
export function build(level) {
  const ranks = { ...BASE };
  for (const s of list) { const n = Math.min(s.points, Math.max(0, level - s.from + 1)); if (n) ranks[s.name] = (ranks[s.name] ?? 0) + n; }
  const trees = [TREE, "Frost", "Fire"], at = (name) => trees.indexOf(TALENTS[name][0]) * 10 + TALENTS[name][1];
  const order = Object.keys(TALENTS);
  return Object.entries(ranks).sort(([a], [b]) => at(a) - at(b) || order.indexOf(a) - order.indexOf(b)).map(([name, rank]) => ({ name, rank, max: TALENTS[name][2], tree: TALENTS[name][0], spell: TALENTS[name][3] }));
}

export function talentPlan({ level, talents, icon }) {
  if (level < FROM) return null;
  const have = Object.fromEntries(talents.flatMap((t) => t.talents.map((x) => [x.name, x.rank]))), now = build(Math.min(level, TO));
  const spent = (tree) => talents.find((t) => t.tree === tree)?.points ?? 0;
  const seen = {}; // how far each talent is by the end of a step, as a talent can come up twice
  const steps = list.map((s) => { seen[s.name] = (seen[s.name] ?? BASE[s.name] ?? 0) + s.points; return { ...s, rank: seen[s.name], max: TALENTS[s.name][2], tree: TALENTS[s.name][0], spell: TALENTS[s.name][3], icon: icon(TALENTS[s.name][3]) }; });
  const switched = spent(TREE) > Math.max(spent("Fire"), spent("Frost"));
  return {
    tree: TREE, points: Math.min(level, TO) - FIRST + 1, switched,
    now: now.map((t) => ({ ...t, have: have[t.name] ?? 0, icon: icon(t.spell) })),
    steps: steps.filter((s) => s.to > level).map((s) => ({ ...s, from: Math.max(s.from, level + 1) })),
    ranks: RANKS.filter(([, l]) => l > level).map(([name, at, gold]) => ({ name, at, gold })),
    resets: RESETS, train: Math.round(RANKS.filter(([, l]) => l <= level).reduce((n, [, , gold]) => n + gold, 0) * 100) / 100,
  };
}
