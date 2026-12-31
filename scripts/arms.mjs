// Temporary, on the spare branch only: the mage talents, and every weapon a mage can hold.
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
const each = async (ids, one) => { const out = {}, q = [...ids]; await Promise.all(Array.from({ length: 12 }, async () => { while (q.length) { const id = q.shift(); try { out[id] = await one(id); } catch (e) { out[id] = { error: String(e) }; } } })); return out; };
const g = (path) => get(token, `/data/wow/${path}`, "static");
const out = { at: new Date().toISOString(), tried: {} };
for (const p of ["talent/index", "talent-tree/index", "playable-class/8", "playable-specialization/6", "playable-specialization/index", "journal-instance/index", "journal-encounter/index", "talent/135326"]) { const r = await g(p); out.tried[p] = [r.status, JSON.stringify(r.body ?? "").slice(0, 1500)]; if (p === "talent/index") out.talentIndex = r.body?.talents?.map((t) => [t.id, t.name]); if (/^journal-.*index/.test(p)) out[p] = Object.values(r.body ?? {}).filter(Array.isArray).flat().map((x) => [x.id, x.name]); }
if (out.talentIndex) out.talents = await each(out.talentIndex.map((t) => t[0]).filter((id) => id >= 135200 && id <= 135420 || id > 141000), async (id) => { const b = (await g(`talent/${id}`)).body; return b && { name: b.spell?.name ?? b.name, cls: b.playable_class?.name, spec: b.playable_specialization?.name, all: JSON.stringify(b).slice(0, 2600) }; });
// every weapon and off-hand a mage can hold
const seen = new Map();
const search = async (q) => { for (let page = 1; page <= 10; page++) { const url = `${API}/data/wow/search/item?namespace=static-forever-us&_pageSize=1000&_page=${page}&orderby=id&${q}`; const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } }); if (!r.ok) { out.tried[q] = r.status; return; } const b = await r.json(); for (const x of b.results ?? []) seen.set(x.data.id, x.data); out.tried[q] = [b.pageCount, b.results?.length]; if (page >= (b.pageCount ?? 1)) return; } };
for (const sub of [7, 10, 15, 19]) await search(`item_class.id=2&item_subclass.id=${sub}&level=[36,66]`);
await search(`item_class.id=4&item_subclass.id=0&level=[36,66]`);
const wanted = new Set([...seen.values()].filter((d) => (d.required_level ?? 0) <= 60 && !["POOR", "COMMON"].includes(d.quality?.type) && (d.item_class?.id === 2 || d.inventory_type?.type === "HOLDABLE")).map((d) => d.id));
for (const id of [4134, 7515, 9517, 271803, 271805, 271797, 270069, 277256, 277260, 221344, 7714, 7713, 944, 873, 10826, 9683, 11859, 6774, 4984, 10709, 11870]) wanted.add(id);
out.items = await each([...wanted].slice(0, 2500), async (id) => { const b = (await g(`item/${id}`)).body, p = b?.preview_item; return b && { name: b.name, q: b.quality?.type, cls: b.item_class?.id, sub: b.item_subclass?.name, slot: b.inventory_type?.type, level: b.level, need: b.required_level, sell: b.sell_price, bind: p?.binding?.type, unique: p?.unique_equipped, stats: p?.stats?.map((s) => s.display.display_string), dps: p?.weapon?.dps?.value, dmg: p?.weapon?.damage?.display_string, speed: p?.weapon?.attack_speed?.value, fx: p?.spells?.map((s) => s.description), req: p?.requirements && JSON.stringify(p.requirements).slice(0, 400), set: p?.set?.item_set?.name }; });
const profile = JSON.parse(await readFile(new URL("../data/raw/profile.json", import.meta.url)));
const old = JSON.parse(await readFile(new URL("../cache/prices.json", import.meta.url)));
const base = `/data/wow/ruleset/${profile.ruleset.id}/auctions/${old.house}`;
const [single, stacked] = await Promise.all([base, `${base}/commodities`].map((p) => get(token, p, "dynamic", 60000)));
out.auctionsAt = single.at; out.offers = {};
for (const a of single.body?.auctions ?? []) if (wanted.has(a.item.id) && a.buyout) (out.offers[a.item.id] ??= []).push([a.buyout, a.item.bonus_lists, a.item.modifiers]);
for (const id in out.offers) out.offers[id] = out.offers[id].sort((a, b) => a[0] - b[0]).slice(0, 15);
await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
await writeFile(new URL("../cache/arms.json", import.meta.url), JSON.stringify(out));
console.log(JSON.stringify(out.tried).slice(0, 3000), Object.keys(out.items).length, "items", Object.keys(out.offers).length, "listed", Object.keys(out.talents ?? {}).length, "talents");
