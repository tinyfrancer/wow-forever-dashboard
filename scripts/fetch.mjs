// Pulls one WoW: Forever character from Blizzard's API into data/raw/*.json.
// Needs BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET in the environment.
// No dependencies: Node 20+ has fetch built in.
import { access, mkdir, readFile, writeFile } from "node:fs/promises";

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

async function get(token, path, namespace) {
  const url = `${API}${path}?namespace=${namespace}-forever-${REGION}&locale=en_US`;
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(20000),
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
    return { status: res.status, body: res.ok ? await res.json() : null };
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
  await updateHistory(bodies);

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
  const ids = [...continents, ...(bodies.achievements?.achievements ?? []).map((a) => a.id)];
  const known = await withCache("achievements", ids, achievement);
  const zones = continents.flatMap((id) => known[id]?.criteria.map((c) => c.achievement) ?? []);
  await withCache("achievements", [...ids, ...zones], achievement);

  await withCache("items", (bodies.equipment?.equipped_items ?? []).map((e) => e.item?.id), async (id) => {
    const [item, media] = await Promise.all([game(`item/${id}`), game(`media/item/${id}`)]);
    const src = iconUrl(media);
    // A few items have an icon but no details of their own yet, so keep whichever we get.
    return (item || src) && { level: item?.level, icon: src ? await saveImage(src, `item-${id}.jpg`) : null };
  });

  const talents = (bodies.specializations?.specialization_groups ?? [])
    .flatMap((g) => g.specializations ?? [])
    .flatMap((s) => s.talents ?? []);
  await withCache("spells", talents.map((t) => t.spell_tooltip?.spell?.id), async (id) => {
    const src = iconUrl(await game(`media/spell/${id}`));
    return { icon: src ? await saveImage(src, `spell-${id}.jpg`) : null };
  });

  const render = bodies.media?.assets?.find((a) => a.key === "main-raw")?.value;
  if (render) await saveImage(render, "character.png");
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
