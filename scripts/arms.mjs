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
const out = { at: new Date().toISOString(), listed: {}, names: {}, icons: {} };
const profile = JSON.parse(await readFile(new URL("../data/raw/profile.json", import.meta.url)));
const old = JSON.parse(await readFile(new URL("../cache/prices.json", import.meta.url)));
const single = await get(token, `/data/wow/ruleset/${profile.ruleset.id}/auctions/${old.house}`, "dynamic", 60000);
const known = new Set([...JSON.parse(await readFile(new URL("arms-ids.json", import.meta.url))), 873, 7757, 12250, 12252, 249144, 249234, 249232, 13034, 15928, 7611, 20750, 20749, 20748, 20746, 20745, 20744]);
out.auctionsAt = single.at;
for (const a of single.body?.auctions ?? []) if (known.has(a.item.id) && a.buyout) (out.listed[a.item.id] ??= []).push([a.buyout, a.item.bonus_lists, a.item.modifiers, a.quantity]);
for (const id in out.listed) out.listed[id] = out.listed[id].sort((a, b) => a[0] - b[0]).slice(0, 12);
out.names = await each([873, 7757, 7713, 7714, 18082, 20035, 279886, 11784, 11750, 17719, 9527, 6505, 221344, 7515, 11263, 271803, 249234, 249144, 249232], async (id) => { const r = await g(`item/${id}`), m = await g(`media/item/${id}`); return [r.status, r.body?.name, r.body?.preview_item?.stats?.map((s) => s.display.display_string), m.status, m.body?.assets?.[0]?.value]; });
out.spells = await each([400574, 1326079, 5143, 12042, 12043, 116, 122, 6057, 11237, 11210, 11213, 400588, 11242, 18462, 11232, 15058, 11247, 18459, 11069, 11078, 29438], async (id) => { const r = await g(`spell/${id}`), m = await g(`media/spell/${id}`); return [r.status, r.body?.name, r.body?.description, m.status, m.body?.assets?.[0]?.value]; });
await writeFile(new URL("../cache/arms.json", import.meta.url), JSON.stringify(out));
console.log(Object.keys(out.listed).length, "listed", JSON.stringify(out.names).slice(0, 3000));
