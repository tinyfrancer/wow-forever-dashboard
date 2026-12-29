// Temporary: prints the shape of a few API answers.
const id = process.env.BLIZZARD_CLIENT_ID, secret = process.env.BLIZZARD_CLIENT_SECRET;
const t = await fetch("https://oauth.battle.net/token", { method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${id.trim()}:${secret.trim()}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
const token = (await t.json()).access_token;
const get = async (path, ns) => { const r = await fetch(`https://us.api.blizzard.com${path}?namespace=${ns}-forever-us&locale=en_US`, { headers: { Authorization: `Bearer ${token}` } }); return { s: r.status, m: r.headers.get("last-modified"), b: r.ok ? await r.json() : null }; };
const show = (name, r, n = 1500) => console.log(`\n## ${name} ${r.s} ${r.m ?? ""}\n${JSON.stringify(r.b)?.slice(0, n)}`);
show("ruleset 2", await get("/data/wow/ruleset/2", "dynamic"));
const idx = await get("/data/wow/ruleset/2/auctions/", "dynamic"); show("houses", idx, 4000);
for (const a of idx.b?.auctions ?? idx.b?.auction_houses ?? []) { const r = await get(`/data/wow/ruleset/2/auctions/${a.id}`, "dynamic"); const c = await get(`/data/wow/ruleset/2/auctions/${a.id}/commodities`, "dynamic"); console.log("house", a.id, a.name, r.s, r.m, r.b?.auctions?.length, "| commodities", c.s, c.b?.auctions?.length); if (r.b?.auctions?.length) { console.log(JSON.stringify(r.b.auctions.slice(0, 3))); console.log(JSON.stringify(c.b?.auctions?.slice(0, 2))); } }
for (const [n, r] of [["Red Mageweave Gloves?", 12066], ["Bolt", 3839], ["Mooncloth", 18560], ["Azure Silk Belt", 8766], ["Crimson Silk Vest", 8791]]) show(`recipe ${n}`, await get(`/data/wow/recipe/${r}`, "static"), 1800);
for (const i of [14342, 4338, 7058, 10009, 10019]) show(`item ${i}`, await get(`/data/wow/item/${i}`, "static"), 3500);
show("profession", await get("/data/wow/profession/197", "static"), 800); show("tier", await get("/data/wow/profession/197/skill-tier/2948", "static"), 2500);
show("token", await get("/data/wow/token/", "dynamic"), 300);
