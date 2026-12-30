// Every recipe of the character's professions: when it gives skill, what goes in, and how to learn it.
// Read as data from SkillUp Forever (github.com/cjber/skillup-forever, GPL-3.0), which takes it from the
// game's own files, and trainer fees from CMaNGOS. Its code is never run, and none of it is committed here.
import { list, parseLua } from "./lua.mjs";

const SOURCE = "https://raw.githubusercontent.com/cjber/skillup-forever/main/Data/";
export const CRAFTS = { 197: "Tailoring", 333: "Enchanting", 185: "Cooking", 129: "First Aid", 356: "Fishing" };

async function read(file) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(SOURCE + file, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (attempt >= 3) throw new Error(`${file}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}
const tableAt = (src, name) => {
  const at = src.indexOf(`ns.${name} = {`);
  if (at < 0) throw new Error(`SkillUp Forever has changed: no ${name}`);
  return parseLua(src, {}, src.indexOf("{", at));
};

// `lines` are Blizzard's profession numbers, `known` the recipes Blizzard says the character has:
// [{ name, item, profession }], whose own numbers are not the ones used here.
export async function recipeBook(lines, known, load = read) {
  const [recipes, thresholds, trainer, vendor, tools] = await Promise.all(["Recipes.lua", "Thresholds.lua", "Trainer.lua", "Vendor.lua", "Tools.lua"].map((f) => load(f)));
  const names = new Map([...thresholds.matchAll(/^\t\[(\d+)\] = \{.*?\}, -- (.+)$/gm)].map((m) => [Number(m[1]), m[2]]));
  const [bands, data, scrolls, special, sells, fees, levels, teachers, sets, ranks, books, rankQuests, shop, sides, event, needs] = [
    [thresholds, "Thresholds"], [recipes, "RecipeData"], [recipes, "RecipeScrolls"], [recipes, "ScrollAbilities"], [recipes, "ItemSellPrices"],
    [trainer, "TrainerFees"], [trainer, "TrainerLevels"], [trainer, "RecipeTrainerSets"], [trainer, "TrainerSets"], [trainer, "TrainerRanks"], [recipes, "RankBooks"], [trainer, "RankQuests"],
    [vendor, "VendorPrices"], [vendor, "VendorPatternSides"], [vendor, "EventVendors"], [tools, "RecipeTools"],
  ].map(([src, name]) => tableAt(src, name));

  const out = {};
  for (const [id, r] of data) {
    const line = r.get("skillLine"), band = list(bands.get(id));
    if (!lines.includes(line) || !band.length) continue;
    const made = r.get("output"), scroll = list(scrolls.get(id)), fee = list(fees.get(id));
    const makes = made instanceof Map ? made.get("quantity") : 1, item = made instanceof Map ? made.get("itemID") : undefined;
    out[id] = {
      name: names.get(id), line, band, item, makes, cooldown: r.get("cooldown") || undefined,
      parts: list(r.get("reagents")).map((p) => [p.get("itemID"), p.get("quantity")]),
      sells: item ? sells.get(item) : undefined,
      tools: list(needs.get(id)).map(list).filter((t) => t.length),
      trainer: fee.length ? { fee: fee[0], skill: fee[1], level: levels.get(id), who: list(sets.get(teachers.get(id))) } : undefined,
      scroll: scroll.length && !special.has(scroll[0]) ? { item: scroll[0], skill: scroll[1], price: sides.has(scroll[0]) ? shop.get(scroll[0]) : undefined, side: sides.get(scroll[0]) } : undefined,
    };
  }
  if (Object.keys(out).length < 100) throw new Error("SkillUp Forever looks incomplete");
  const byKey = new Map();
  for (const [id, r] of Object.entries(out)) for (const key of [`${r.line} ${r.item} ${r.name}`, r.item ? `${r.line} ${r.item}` : null, `${r.line} ${r.name}`]) if (key && !byKey.has(key)) byKey.set(key, Number(id));
  const mine = known.map((k) => ({ ...k, spell: byKey.get(`${k.profession} ${k.item} ${k.name}`) ?? byKey.get(`${k.profession} ${k.name}`) ?? (k.item ? byKey.get(`${k.profession} ${k.item}`) : undefined) }));
  const steps = (table, line) => list(table.get(line)).map(list);
  return {
    recipes: out,
    known: mine.map((k) => k.spell).filter(Boolean),
    unmatched: mine.filter((k) => !k.spell).map((k) => k.name),
    shop: Object.fromEntries(shop), // what vendors sell, and for how much each
    ranks: Object.fromEntries(lines.map((l) => [l, [
      ...steps(ranks, l).map(([cap, fee, skill, level]) => ({ cap, how: "trainer", fee, skill, level })),
      ...steps(books, l).map(([cap, item, fee, skill, level]) => ({ cap, how: "book", item, fee, skill, level })),
      ...steps(rankQuests, l).filter((q) => q[4] === "H").map(([cap, quest, skill, level]) => ({ cap, how: "quest", quest, skill, level })),
    ]])),
  };
}
