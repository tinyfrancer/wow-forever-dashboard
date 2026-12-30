// Reads Questie's list of quests that aren't in the game. Only the few forms the list uses are understood.
const CONST = { Era: 1, Tbc: 2, Wotlk: 3, Cata: 4, MoP: 5 };
function truth(expr) { // on Forever, Expansions.Current is 1 and Questie.IsForever is the only flag that holds
  const t = expr.replace(/--.*$/, "").trim().replace(/HIDE_ON_MAP/g, "false")
    .replace(/Expansions\.Current/g, "1").replace(/Expansions\.(\w+)/g, (_, k) => CONST[k] ?? 99)
    .replace(/ContentPhases\.[\w.]+/g, "1").replace(/Questie\.Is(\w+)/g, (_, k) => String(k === "Forever"));
  const tokens = t.match(/true|false|\d+|>=|<=|==|~=|<|>|and|or|not|\(|\)/g) ?? [];
  let i = 0;
  const atom = () => {
    const x = tokens[i++];
    if (x === "not") return !atom();
    if (x === "(") { const v = or(); i++; return v; }
    if (x === "true" || x === "false") return x === "true";
    const op = tokens[i++], a = +x, b = +tokens[i++];
    return { ">=": a >= b, "<=": a <= b, "==": a === b, "~=": a !== b, "<": a < b, ">": a > b }[op];
  };
  const and = () => { let v = atom(); while (tokens[i] === "and") { i++; const w = atom(); v = v && w; } return v; };
  const or = () => { let v = and(); while (tokens[i] === "or") { i++; const w = and(); v = v || w; } return v; };
  return or();
}
export function notInGame(blacklist, phases) {
  const out = new Map();
  const section = (src, from, to, why) => {
    const a = src.indexOf(from); if (a < 0) throw new Error(`Questie has changed: no ${from}`);
    const b = to ? src.indexOf(to, a) : src.length;
    let ours = false; // the part of the list written for Forever itself, which outranks what players' logs show
    for (const line of src.slice(a, b).split("\n")) {
      const head = /^\s*---? ?(.*)$/.exec(line); if (head) { ours = /^Forever/.test(head[1]); continue; }
      const m = /^\s*\[(\d+)\]\s*=\s*(.+?),?\s*(?:--.*)?$/.exec(line);
      if (!m) continue;
      const hide = why === "later" ? m[2].startsWith("true") : truth(m[2]);
      if (hide) out.set(+m[1], { why, sure: why === "later" || ours }); else if (why !== "later") out.delete(+m[1]);
    }
  };
  section(blacklist, "local questsToBlacklist = {", "\n    }\n", "removed");
  const p = phases.indexOf("[3] = {");
  if (p < 0) throw new Error("Questie has changed: no phase 3");
  section(phases.slice(p), "[3] = {", "ContentPhases.BlacklistForever", "later");
  return out;
}
