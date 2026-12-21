import {writeFile} from "node:fs/promises";
const {BLIZZARD_CLIENT_ID:i,BLIZZARD_CLIENT_SECRET:s}=process.env;
const t=(await (await fetch("https://oauth.battle.net/token",{method:"POST",headers:{Authorization:"Basic "+Buffer.from(i.trim()+":"+s.trim()).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials"})).json()).access_token;
const g=async(p,n="static")=>{const r=await fetch(`https://us.api.blizzard.com/data/wow/${p}?namespace=${n}-forever-us&locale=en_US`,{headers:{Authorization:"Bearer "+t}});return {p,status:r.status,body:r.ok?await r.json():null}};
const out=[];
for(const p of ["quest/338","quest/1106","quest/95697","quest/79624","quest/541","quest/1959","quest/1481","quest/index","quest/area/index","quest/category/index","quest/type/index","achievement/62031","achievement/760","achievement/62353","achievement/index","achievement-category/index","item/7054","profession/197","profession/197/skill-tier/2948","recipe/10395","media/spell/11366","media/achievement/760","zone/index","journal-instance/index","playable-class/8","reputation-faction/68","talent/135326","mount/3111"]) out.push(await g(p));
const areas=out.find(o=>o.p=="quest/area/index").body?.areas||[];
for(const n of ["Stranglethorn Vale","Desolace","Tanaris","Arathi Highlands","Badlands"]){const a=areas.find(a=>a.name===n);if(a)out.push(await g("quest/area/"+a.id))}
await writeFile("data/probe.json",JSON.stringify(out));
for(const o of out)console.log(o.status,o.p);
