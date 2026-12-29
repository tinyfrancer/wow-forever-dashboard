// Temporary: prints the shape of a few API answers.
const id = process.env.BLIZZARD_CLIENT_ID, secret = process.env.BLIZZARD_CLIENT_SECRET;
const t = await fetch("https://oauth.battle.net/token", { method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${id.trim()}:${secret.trim()}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
const token = (await t.json()).access_token;
const get = async (path, ns) => { const r = await fetch(`https://us.api.blizzard.com${path}?namespace=${ns}-forever-us&locale=en_US`, { headers: { Authorization: `Bearer ${token}` } }); return { s: r.status, m: r.headers.get("last-modified"), b: r.ok ? await r.json() : null }; };
const show = (name, r, n = 1500) => console.log(`\n## ${name} ${r.s} ${r.m ?? ""}\n${JSON.stringify(r.b)?.slice(0, n)}`);
for (const i of [1, 2, 3, 4]) show("ruleset " + i, await get(`/data/wow/ruleset/${i}`, "dynamic"), 300); show("rulesets", await get("/data/wow/ruleset/index", "dynamic"));
import { readFile } from "node:fs/promises";
const p = JSON.parse(await readFile("data/raw/professions.json", "utf8"));
const list = p.primaries.flatMap((x) => x.tiers[0].known_recipes); let ok = 0;
for (const r of list) { const x = await get(`/data/wow/recipe/${r.id}`, "static"); if (x.b) ok++; const b = x.b; console.log(r.id, r.name, x.s, b && JSON.stringify({ c: b.crafted_item, q: b.crafted_quantity, g: b.reagents?.map((g) => [g.reagent.id, g.reagent.name, g.quantity]) })?.replace(/"key":\{[^}]*\},/g, "")); }
console.log("recipes ok", ok, list.length); show("one recipe", await get(`/data/wow/recipe/2377`, "static"), 3000);
