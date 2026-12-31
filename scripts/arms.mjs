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
const each = async (ids, one) => { const out = {}, q = [...ids]; await Promise.all(Array.from({ length: 20 }, async () => { while (q.length) { const id = q.shift(); try { out[id] = await one(id); } catch (e) { out[id] = { error: String(e) }; } } })); return out; };
const g = (path) => get(token, `/data/wow/${path}`, "static");
const out = { at: new Date().toISOString(), tried: {} };
out.trees = {};
for (const spec of [237, 8, 6]) { const s = (await g(`playable-specialization/${spec}`)).body; const href = s?.spec_talent_tree?.key?.href ?? ""; const path = /data\/wow\/(.*?)\?/.exec(href)?.[1]; const r = path ? await g(path) : { status: "no tree" }; out.trees[spec] = r.body ?? [r.status, JSON.stringify(s).slice(0, 1500)]; }
out.index = (await g("talent-tree/index")).body;
if (Array.isArray(out.trees[237])) for (const t of [...(out.index?.spec_talent_trees ?? []), ...(out.index?.class_talent_trees ?? [])]) if (/Arcane|Mage|Fire|Frost/.test(t.name)) { const path = /data\/wow\/(.*?)\?/.exec(t.key.href)[1]; out.trees[path] = (await g(path)).body; }
out.raw = await each([271803, 6505, 7713, 7714], async (id) => (await g(`item/${id}`)).body);
const NAMES = ["Shadowlight Athame", "Farraki Kris", "Farraki Papyrus", "Peacekeeper Wand", "White Obsidian Wand", "Sacrificial Sword", "Tidesong Wand", "Staff of Sorrow", "Lethtendris's Wand", "Sparklance Wand", "Dancing Flame", "Coldbringer Spine", "Soulsplatter Mace", "Greatstaff of the Necrokhans", "Obsidian Power Source", "Tome of the Lost"];
out.named = {};
for (const n of NAMES) { const r = await fetch(`${API}/data/wow/search/item?namespace=static-forever-us&_pageSize=20&orderby=id&name.en_US=${encodeURIComponent(n)}`, { headers: { Authorization: `Bearer ${token}` } }); const b = r.ok ? await r.json() : null; out.named[n] = b?.results?.map((x) => [x.data.id, x.data.name?.en_US, x.data.level]).filter((x) => x[1] === n) ?? r.status; }
const profile = JSON.parse(await readFile(new URL("../data/raw/profile.json", import.meta.url)));
const old = JSON.parse(await readFile(new URL("../cache/prices.json", import.meta.url)));
const single = await get(token, `/data/wow/ruleset/${profile.ruleset.id}/auctions/${old.house}`, "dynamic", 60000);
const listed = new Set((single.body?.auctions ?? []).map((a) => a.item.id));
const known = new Set(JSON.parse(await readFile(new URL("arms-ids.json", import.meta.url))));
const wanted = new Set([...known, ...[...listed].filter((id) => id > 200000), ...Object.values(out.named).flat().filter(Array.isArray).map((x) => x[0]), 873, 11904, 20035, 221344]);
out.count = [listed.size, wanted.size];
const all = await each([...wanted].slice(0, 6000), async (id) => { const b = (await g(`item/${id}`)).body, p = b?.preview_item; if (!b || !(b.item_class?.id === 2 && ["Sword", "Staff", "Dagger", "Wand"].includes(b.item_subclass?.name) || b.inventory_type?.type === "HOLDABLE") || b.level < 35) return null; return { name: b.name, q: b.quality?.type, cls: b.item_class?.id, sub: b.item_subclass?.name, slot: b.inventory_type?.type, level: b.level, need: b.required_level, sell: b.sell_price, bind: p?.binding?.type, stats: p?.stats?.map((s) => s.display.display_string), dps: p?.weapon?.dps?.value, dmg: p?.weapon?.damage?.display_string, speed: p?.weapon?.attack_speed?.value, fx: p?.spells?.map((s) => s.description), req: p?.requirements && JSON.stringify(p.requirements).slice(0, 400) }; });
out.items = Object.fromEntries(Object.entries(all).filter(([, v]) => v));
out.auctionsAt = single.at; out.offers = {};
for (const a of single.body?.auctions ?? []) if (out.items[a.item.id] && a.buyout) (out.offers[a.item.id] ??= []).push([a.buyout, a.item.bonus_lists, a.item.modifiers]);
for (const id in out.offers) out.offers[id] = out.offers[id].sort((a, b) => a[0] - b[0]).slice(0, 15);
await mkdir(new URL("../cache/", import.meta.url), { recursive: true });
await writeFile(new URL("../cache/arms.json", import.meta.url), JSON.stringify(out));
console.log(out.count, Object.keys(out.items).length, "items", Object.keys(out.offers).length, "listed", JSON.stringify(out.named));
