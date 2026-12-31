// Pulls one WoW: Forever character from Blizzard's API into data/raw/*.json.
// Needs BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET in the environment.
// No dependencies: Node 20+ has fetch built in.
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { ITEMS, TO_BUY } from "./lib/arms.mjs";
import { CRAFTS, recipeBook } from "./lib/book.mjs";
import { SPELLS } from "./lib/talents.mjs";

const REGION = process.env.WOW_REGION || "us";
const CHARACTER = process.env.WOW_CHARACTER || "rommoirak-bombadil";
const ID = process.env.BLIZZARD_CLIENT_ID;
const SECRET = process.env.BLIZZARD_CLIENT_SECRET;

const API = `https://${REGION}.api.blizzard.com`;
const RAW = new URL("../data/raw/", import.meta.url);
const DATA = new URL("../data/", import.meta.url);

// File name -> path under the character. "profile" is the only one we can't do without.
const ENDPOINTS = {
  profile: "",
  equipment: "/equipment",
  statistics: "/statistics",
  media: "/character-media",
  specializations: "/specializations",
  professions: "/professions",
  reputations: "/reputations",
  quests: "/quests",
  "quests-completed": "/quests/completed",
  achievements: "/achievements",
  "achievement-statistics": "/achievements/statistics",
  collections: "/collections",
  mounts: "/collections/mounts",
  pets: "/collections/pets",
  encounters: "/encounters",
  dungeons: "/encounters/dungeons",
  raids: "/encounters/raids",
  pvp: "/pvp-summary",
  titles: "/titles",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function readJson(url, fallback) {
  try {
    return JSON.parse(await readFile(url, "utf8"));
  } catch {
    return fallback;
  }
}

const save = (url, value) => writeFile(url, JSON.stringify(value, null, 2) + "\n");

async function getToken() {
  if (!ID || !SECRET) {
    throw new Error(
      "Missing BLIZZARD_CLIENT_ID or BLIZZARD_CLIENT_SECRET. Add both under Settings > Secrets and variables > Actions."
    );
  }
  const res = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`${ID.trim()}:${SECRET.trim()}`).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) {
    throw new Error(`Blizzard refused the client ID/secret (HTTP ${res.status}). Check the two repo secrets.`);
  }
  return (await res.json()).access_token;
}

async function get(token, path, namespace, timeout = 20000) {
  const url = `${API}${path}?namespace=${namespace}-forever-${REGION}&locale=en_US`;
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      if (attempt >= 3) return { status: 0, body: null };
      await sleep(1000 * attempt);
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(1000 * attempt);
      continue;
    }
    return { status: res.status, at: res.headers.get("last-modified"), body: res.ok ? await res.json() : null };
  }
}

async function main() {
  await mkdir(RAW, { recursive: true });
  const token = await getToken();
  const base = `/profile/wow/character/${encodeURIComponent(CHARACTER)}`;

  const status = {};
  const bodies = {};
  for (const [name, path] of Object.entries(ENDPOINTS)) {
    const { status: code, body } = await get(token, base + path, "profile");
    status[name] = code;
    if (body) bodies[name] = body;
    console.log(`${String(code).padStart(3)}  ${name}`);
  }

  if (!bodies.profile) {
    // Leave the last good data alone.
    throw new Error(
      `No profile for "${CHARACTER}" (HTTP ${status.profile}). Check that the character is level 10+, has logged out ` +
        `since launch, and that Battle.net > Privacy > Game Data & Profile > Community Sites and Apps is on.`
    );
  }
  for (const [name, body] of Object.entries(bodies)) {
    await save(new URL(`${name}.json`, RAW), body);
  }

  await updateReference(token, bodies);
  // Without these the gold plan goes by averages.
  await updateRewards(token).catch((err) => console.log(`::warning::No quest rewards: ${err.message}`));
  await updateHistory(bodies);
  // Without the recipe book the page has no profession plan, and everything else as usual.
  await updateBook(token, bodies.professions).catch((err) => console.log(`::warning::No recipe book: ${err.message}`));
  // The page does without prices when this fails.
  await updatePrices(token, bodies.profile).catch((err) => console.log(`::warning::No auction prices: ${err.message}`));

  await save(new URL("status.json", DATA), {
    character: CHARACTER,
    region: REGION,
    fetched_at: new Date().toISOString(),
    endpoints: status,
  });
}

// ---------- game reference data (quest zones, area names, icons) ----------
// Looked up once and cached in data/ref, then refreshed every 25 days: Blizzard's
// terms ask for API data to be refreshed or dropped within 30.
const REF = new URL("../data/ref/", import.meta.url);
const MEDIA = new URL("../site/media/", import.meta.url);
const DAY = 86400000;

const exists = (url) => access(url).then(() => true, () => false);

async function withCache(name, ids, lookup) {
  const url = new URL(`${name}.json`, REF);
  let cache = await readJson(url, null);
  if (!cache || Date.now() - Date.parse(cache.since) > 25 * DAY) {
    cache = { since: new Date().toISOString(), entries: {} };
  }
  const missing = [];
  for (const id of new Set(ids)) {
    const entry = cache.entries[id];
    if (id && (!entry || (entry.icon && !(await exists(new URL(entry.icon, MEDIA)))))) missing.push(id);
  }
  const queue = [...missing];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (queue.length) {
        const id = queue.shift();
        const entry = await lookup(id);
        if (entry) cache.entries[id] = entry;
      }
    })
  );
  console.log(`ref  ${name}: ${missing.length} looked up, ${Object.keys(cache.entries).length} cached`);
  await save(url, cache);
  return cache.entries;
}

async function saveImage(src, file) {
  const url = new URL(file, MEDIA);
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    await writeFile(url, Buffer.from(await res.arrayBuffer()));
    return file;
  } catch {
    return null;
  }
}

// What the quests still to do pay: their coin, and what a vendor gives for their items, in copper. The last build
// wrote down which quests those are. Where there's a choice, it's the reward that sells for the most.
async function updateRewards(token) {
  await mkdir(REF, { recursive: true });
  const wanted = await readJson(new URL("rewards-wanted.json", REF), []);
  const game = (path) => get(token, `/data/wow/${path}`, "static").then((r) => r.body);
  const items = new Map();
  const sells = (id) => {
    if (!items.has(id)) items.set(id, game(`item/${id}`).then((x) => { if (!x) throw new Error(`item ${id}`); return x.preview_item?.sell_price?.value ?? x.sell_price ?? 0; }));
    return items.get(id);
  };
  await withCache("rewards", wanted, async (id) => {
    const q = await game(`quest/${id}`);
    if (!q) return null;
    const worth = (list) => Promise.all((list ?? []).map((x) => sells(x.item.id)));
    try {
      const given = await worth(q.rewards?.items?.items), choice = await worth(q.rewards?.items?.choice_of);
      return { coin: q.rewards?.money?.value ?? 0, items: given.reduce((t, v) => t + v, 0) + Math.max(0, ...choice) };
    } catch {
      return null; // tried again next time
    }
  });
}

async function updateReference(token, bodies) {
  await mkdir(REF, { recursive: true });
  await mkdir(MEDIA, { recursive: true });
  const game = (path) => get(token, `/data/wow/${path}`, "static").then((r) => r.body);
  const iconUrl = (body) => body?.assets?.find((a) => a.key === "icon")?.value;

  const quests = [...(bodies.quests?.in_progress ?? []), ...(bodies["quests-completed"]?.quests ?? [])];
  await withCache("quests", quests.map((q) => q.id), async (id) => {
    const q = await game(`quest/${id}`);
    return (
      q && {
        name: q.title,
        zone: q.area?.name,
        category: q.category?.name,
        type: q.type?.name,
        xp: q.rewards?.experience,
        money: q.rewards?.money?.value,
        reputations: q.rewards?.reputations?.map((r) => ({ name: r.reward.name, value: r.value })),
      }
    );
  });

  const achievement = async (id) => {
    const a = await game(`achievement/${id}`);
    return (
      a && {
        name: a.name,
        description: a.description,
        category: a.category?.name,
        reward: a.reward_description,
        amount: a.criteria?.amount,
        criteria: (a.criteria?.child_criteria ?? []).map((c) => ({
          id: c.id,
          name: c.description,
          amount: c.amount,
          achievement: c.achievement?.id,
        })),
      }
    );
  };
  // 62353 and 62355 are "Explore Eastern Kingdoms" and "Explore Kalimdor": they list every zone.
  const continents = [62353, 62355];
  // 61994 to 62055 is where the achievements that pay a Legacy Point are.
  const legacy = Array.from({ length: 62 }, (_, i) => 61994 + i);
  const ids = [...continents, ...legacy, ...(bodies.achievements?.achievements ?? []).map((a) => a.id)];
  const known = await withCache("achievements", ids, achievement);
  const zones = continents.flatMap((id) => known[id]?.criteria.map((c) => c.achievement) ?? []);
  await withCache("achievements", [...ids, ...zones], achievement);

  await withCache("items", [...(bodies.equipment?.equipped_items ?? []).map((e) => e.item?.id), ...ITEMS], async (id) => {
    const [item, media] = await Promise.all([game(`item/${id}`), game(`media/item/${id}`)]);
    const src = iconUrl(media);
    // A few items have an icon but no details of their own yet, so keep whichever we get.
    return (item || src) && { level: item?.level, icon: src ? await saveImage(src, `item-${id}.jpg`) : null };
  });

  const talents = (bodies.specializations?.specialization_groups ?? [])
    .flatMap((g) => g.specializations ?? [])
    .flatMap((s) => s.talents ?? []);
  await withCache("spells", [...talents.map((t) => t.spell_tooltip?.spell?.id), ...SPELLS], async (id) => {
    const src = iconUrl(await game(`media/spell/${id}`));
    return { icon: src ? await saveImage(src, `spell-${id}.jpg`) : null };
  });

  await updateRecipes(game, iconUrl, bodies);

  const render = bodies.media?.assets?.find((a) => a.key === "main-raw")?.value;
  if (render) await saveImage(render, "character.png");
}

// ---------- what the character can make, and what goes into it ----------
async function updateRecipes(game, iconUrl, bodies) {
  const known = (bodies.professions?.primaries ?? []).flatMap((p) => p.tiers?.flatMap((t) => t.known_recipes ?? []) ?? []);
  const recipes = await withCache("recipes", known.map((r) => r.id), async (id) => {
    const r = await game(`recipe/${id}`);
    return (
      r && {
        name: r.name,
        item: r.crafted_item?.id,
        makes: r.crafted_quantity?.value ?? r.crafted_quantity?.minimum ?? 1,
        // The API gives 0 for a few amounts. That means unknown, not free.
        parts: (r.reagents ?? []).map((x) => [x.reagent.id, x.quantity]),
      }
    );
  });
  const mine = known.map((r) => recipes[r.id]).filter(Boolean);
  await withCache("goods", mine.flatMap((r) => [r.item, ...r.parts.map(([id]) => id)]).filter(Boolean), async (id) => {
    const item = await game(`item/${id}`);
    if (!item) return null;
    const p = item.preview_item ?? {};
    const worn = item.is_equippable && (item.required_level ?? 0) >= 20 && !["BODY", "TABARD", "BAG"].includes(item.inventory_type?.type);
    const src = worn ? iconUrl(await game(`media/item/${id}`)) : null;
    return {
      name: item.name,
      quality: item.quality?.type?.toLowerCase(),
      level: item.level,
      needs: item.required_level,
      slot: item.is_equippable ? item.inventory_type?.type : undefined,
      price: item.purchase_price && item.purchase_price / (item.purchase_quantity || 1),
      bound: p.binding?.type === "ON_ACQUIRE" || undefined,
      stats: p.stats?.map((s) => [s.type.type, s.value, s.display.display_string]),
      effects: p.spells?.map((s) => s.description),
      icon: src ? await saveImage(src, `item-${id}.jpg`) : undefined,
    };
  });
}

// ---------- every recipe there is for those professions, for the plan to 300 ----------
const BOOK = new URL("../cache/book.json", import.meta.url);

async function updateBook(token, professions) {
  await rm(BOOK, { force: true });
  const mine = [...(professions?.primaries ?? []), ...(professions?.secondaries ?? [])].filter((p) => CRAFTS[p.profession.id]);
  const ref = (await readJson(new URL("recipes.json", REF), { entries: {} })).entries;
  const known = mine.flatMap((p) => (p.tiers?.[0]?.known_recipes ?? []).map((r) => ({ name: r.name, item: ref[r.id]?.item, profession: p.profession.id })));
  const book = await recipeBook(mine.map((p) => p.profession.id), known);
  await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
  await writeFile(BOOK, JSON.stringify(book));
  console.log(`book: ${Object.keys(book.recipes).length} recipes, ${book.known.length} of ${known.length} known ones found`);
  // The materials' names. The recipes have their own.
  await withCache("materials", Object.values(book.recipes).flatMap((r) => [...r.parts.map(([id]) => id), ...r.tools.flat()]), async (id) => {
    const item = (await get(token, `/data/wow/item/${id}`, "static")).body;
    return item && { name: item.name, quality: item.quality?.type?.toLowerCase() };
  });
}

// ---------- auction prices ----------
// Blizzard lists every realm type's auction houses together, without saying which is which. This is
// the players' own map of them, by ruleset: github.com/ukon1990/wow-auction-engine/issues/125
const HOUSES = {
  1: { ALLIANCE: 110, HORDE: 113 },
  2: { ALLIANCE: 111, HORDE: 114 },
  3: { ALLIANCE: 119, HORDE: 120 },
  15: { ALLIANCE: 123, HORDE: 124 },
};
const CLOTH = { 2589: "Linen Cloth", 2592: "Wool Cloth", 4306: "Silk Cloth", 4338: "Mageweave Cloth", 14047: "Runecloth", 14256: "Felcloth", 14342: "Mooncloth" };

// What buying a lot costs, as [how many, what they cost together]. The cheap ones go first, so 300 cost more
// than 300 times the lowest price. A dozen points say it well enough.
function depth(sorted) {
  const all = [];
  let count = 0, sum = 0;
  for (const [price, amount] of sorted) { count += amount; sum += price * amount; all.push([count, Math.round(sum)]); }
  let next = 0;
  return all.filter(([n], i) => { if (i < all.length - 1 && n < next) return false; next = n * 1.6; return true; });
}

async function updatePrices(token, profile) {
  const ruleset = profile.ruleset?.id;
  const house = HOUSES[ruleset]?.[profile.faction?.type];
  if (!house) throw new Error(`no auction house known for ruleset ${ruleset}`);
  const path = `/data/wow/ruleset/${ruleset}/auctions/${house}`;
  const [single, stacked] = await Promise.all([path, `${path}/commodities`].map((p) => get(token, p, "dynamic", 60000)));
  if (!single.body?.auctions?.length || !stacked.body?.auctions?.length) throw new Error(`HTTP ${single.status} and ${stacked.status}`);

  const wanted = new Set([...Object.keys(CLOTH), ...TO_BUY, ...Object.keys((await readJson(new URL("goods.json", REF), { entries: {} })).entries)].map(Number));
  for (const r of Object.values((await readJson(BOOK, { recipes: {} })).recipes)) for (const id of [r.item, r.scroll?.item, ...r.parts.map(([p]) => p), ...r.tools.flat()]) if (id) wanted.add(id);
  const offers = {};
  // Suffixed and upgraded copies have bonuses the crafted item doesn't, so they are left out.
  for (const a of single.body.auctions) if (wanted.has(a.item.id) && a.buyout && !a.item.bonus_lists) (offers[a.item.id] ??= []).push([a.buyout / a.quantity, a.quantity]);
  for (const a of stacked.body.auctions) if (wanted.has(a.item.id) && a.unit_price) (offers[a.item.id] ??= []).push([a.unit_price, a.quantity]);
  const prices = {};
  for (const [id, list] of Object.entries(offers)) {
    list.sort((a, b) => a[0] - b[0]);
    // Up to 20 of the cheapest, so one odd listing doesn't set the price of something sold in stacks.
    let count = 0, sum = 0;
    for (const [price, amount] of list) { const take = Math.min(amount, 20 - count); sum += price * take; count += take; if (count >= 20) break; }
    prices[id] = { low: Math.round(list[0][0]), twenty: Math.round(sum / count), listings: list.length, amount: list.reduce((n, [, q]) => n + q, 0), depth: depth(list) };
  }
  const at = new Date(stacked.at ?? Date.now()).toISOString();
  await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
  await save(new URL("../cache/prices.json", import.meta.url), { at, house, prices });
  console.log(`prices: ${Object.keys(prices).length} of ${wanted.size} items listed, as of ${at}`);

  // One line a day, to show which way cloth is going. Dropped after 25 days, as the terms ask.
  const url = new URL("prices.json", DATA);
  const log = await readJson(url, []);
  const day = at.slice(0, 10);
  if (log.at(-1)?.day !== day) {
    log.push({ day, ...Object.fromEntries(Object.keys(CLOTH).filter((id) => prices[id]).map((id) => [id, prices[id].twenty])) });
    await save(url, log.filter((l) => Date.now() - Date.parse(l.day) < 25 * DAY));
  }
}

// ---------- a small log, so the page can show what changed between sessions ----------
async function updateHistory(bodies) {
  const url = new URL("history.json", DATA);
  const log = await readJson(url, []);
  const p = bodies.profile;
  const skills = {};
  for (const group of ["primaries", "secondaries"]) {
    for (const entry of bodies.professions?.[group] ?? []) {
      const tier = entry.tiers?.[0] ?? entry;
      skills[entry.profession.name] = tier.skill_points;
    }
  }
  const snapshot = {
    login: p.last_login_timestamp,
    level: p.level,
    xp: p.experience,
    quests: bodies["quests-completed"]?.quests?.length,
    skills,
    reputations: Object.fromEntries(
      (bodies.reputations?.reputations ?? []).map((r) => [r.faction.name, r.standing.raw])
    ),
  };
  const last = log.at(-1);
  const { seen, ...lastData } = last ?? {};
  if (JSON.stringify(lastData) !== JSON.stringify(snapshot)) {
    log.push({ seen: Date.now(), ...snapshot });
  }
  await save(url, log.filter((s) => Date.now() - s.seen < 30 * DAY));
}

main().catch((err) => {
  console.error(`::error::${err.message}`);
  process.exit(1);
});
