// Pulls one WoW: Forever character from Blizzard's API into data/raw/*.json.
// Needs BLIZZARD_CLIENT_ID and BLIZZARD_CLIENT_SECRET in the environment.
// No dependencies: Node 20+ has fetch built in.
import { mkdir, readFile, writeFile } from "node:fs/promises";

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

  // Item icons rarely change, so only look up the ones we haven't seen.
  const iconsUrl = new URL("icons.json", DATA);
  const icons = await readJson(iconsUrl, {});
  for (const slot of bodies.equipment?.equipped_items ?? []) {
    const id = slot.item?.id;
    if (!id || icons[id]) continue;
    const { body } = await get(token, `/data/wow/media/item/${id}`, "static");
    const icon = body?.assets?.find((a) => a.key === "icon")?.value;
    if (icon) icons[id] = icon;
  }
  await save(iconsUrl, icons);

  await save(new URL("status.json", DATA), {
    character: CHARACTER,
    region: REGION,
    fetched_at: new Date().toISOString(),
    endpoints: status,
  });
}

main().catch((err) => {
  console.error(`::error::${err.message}`);
  process.exit(1);
});
