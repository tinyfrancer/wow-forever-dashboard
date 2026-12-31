// Temporary, on the spare branch only: what the quests still to do pay, and what their items sell for.
import { mkdir, readFile, writeFile } from "node:fs/promises";
const REGION = "us", ID = process.env.BLIZZARD_CLIENT_ID, SECRET = process.env.BLIZZARD_CLIENT_SECRET, API = "https://us.api.blizzard.com";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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


const token = await getToken();
const each = async (ids, one) => { const out = {}, q = [...ids]; await Promise.all(Array.from({ length: 12 }, async () => { while (q.length) { const id = q.shift(); out[id] = await one(id); } })); return out; };
const { main, side } = JSON.parse(await readFile(new URL("purse-ids.json", import.meta.url)));
const quests = await each([...main, ...side], async (id) => {
  const r = await get(token, `/data/wow/quest/${id}`, "static"), q = r.body;
  return q ? { title: q.title, area: q.area?.name, category: q.category?.name, type: q.type?.name, requirements: q.requirements, rewards: q.rewards } : { status: r.status };
});
const items = new Set();
const walk = (x) => { if (!x || typeof x !== "object") return; if (/\/item\/(\d+)/.test(x.key?.href ?? "")) items.add(+/\/item\/(\d+)/.exec(x.key.href)[1]); for (const v of Object.values(x)) walk(v); };
for (const q of Object.values(quests)) walk(q.rewards);
const goods = await each(items, async (id) => {
  const b = (await get(token, `/data/wow/item/${id}`, "static")).body;
  return b ? { name: b.name, quality: b.quality?.type, class: b.item_class?.name, sub: b.item_subclass?.name, slot: b.inventory_type?.type, level: b.level, need: b.required_level, sell: b.sell_price, count: b.purchase_quantity, max: b.max_count, bind: b.preview_item?.binding?.type, quest: b.preview_item?.is_subclass_hidden, shown: b.preview_item?.sell_price?.value } : null;
});

const profile = JSON.parse(await readFile(new URL("../data/raw/profile.json", import.meta.url)));
const old = JSON.parse(await readFile(new URL("../cache/prices.json", import.meta.url)));
const base = `/data/wow/ruleset/${profile.ruleset.id}/auctions/${old.house}`;
const [single, stacked] = await Promise.all([base, `${base}/commodities`].map((p) => get(token, p, "dynamic", 60000)));
const offers = {};
for (const a of single.body?.auctions ?? []) if (items.has(a.item.id) && a.buyout) (offers[a.item.id] ??= []).push([Math.round(a.buyout / a.quantity), a.quantity, a.item.bonus_lists ? 1 : 0]);
for (const a of stacked.body?.auctions ?? []) if (items.has(a.item.id) && a.unit_price) (offers[a.item.id] ??= []).push([a.unit_price, a.quantity, 0]);
for (const id in offers) offers[id] = offers[id].sort((a, b) => a[0] - b[0]).slice(0, 25);
await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
await writeFile(new URL("../cache/purse.json", import.meta.url), JSON.stringify({ at: new Date().toISOString(), auctionsAt: stacked.at, quests, goods, offers }));
console.log(Object.keys(quests).length, "quests", Object.values(quests).filter((q) => q.status).length, "missing", items.size, "items", Object.keys(offers).length, "listed");
console.log(JSON.stringify(quests[main[5]]));
