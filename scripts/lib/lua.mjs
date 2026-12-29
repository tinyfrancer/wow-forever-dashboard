// Reads Lua table literals as plain data. Nothing in the file is ever executed.
// Tables come back as Maps, so a table with holes keeps its positions.
export function parseLua(src, env = {}, start = 0) {
  let i = start;
  const fail = (what) => { throw new Error(`Lua: ${what} at ${i}: ${src.slice(i, i + 60)}`); };

  const space = () => {
    for (;;) {
      while (/\s/.test(src[i] ?? "")) i++;
      if (src.startsWith("--[[", i)) i = src.indexOf("]]", i) + 2;
      else if (src.startsWith("--", i)) i = src.indexOf("\n", i) + 1 || src.length;
      else return;
    }
  };
  const string = () => {
    const quote = src[i++];
    let out = "";
    while (src[i] !== quote) {
      if (i >= src.length) fail("open string");
      if (src[i] !== "\\") { out += src[i++]; continue; }
      const digits = /^\d{1,3}/.exec(src.slice(++i, i + 3));
      if (digits) { out += String.fromCharCode(+digits[0]); i += digits[0].length; }
      else out += { n: "\n", t: "\t" }[src[i]] ?? src[i], i++;
    }
    i++;
    return out;
  };
  const word = () => {
    const m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 100));
    if (!m) fail("unexpected token");
    i += m[0].length;
    return m[0];
  };
  const value = () => {
    space();
    let v;
    if (src[i] === "{") v = table();
    else if (src[i] === '"' || src[i] === "'") v = string();
    else if (src.startsWith("[[", i)) { const end = src.indexOf("]]", i); v = src.slice(i + 2, end); i = end + 2; }
    else if (src[i] === "(") { i++; v = expression(); space(); if (src[i++] !== ")") fail("expected )"); }
    else if (src[i] === "-") { i++; return -value(); }
    else if (/[\d.]/.test(src[i] ?? "")) { const m = /^(?:0x[\da-f]+|\d*\.?\d+(?:e[-+]?\d+)?)/i.exec(src.slice(i, i + 40))[0]; i += m.length; v = Number(m); }
    else { const name = word(); v = name === "nil" ? null : name === "true" ? true : name === "false" ? false : env[name]; }
    for (;;) {
      space();
      if (src[i] === "." && src[i + 1] !== ".") { i++; v = v?.[word()]; }
      else if (src[i] === "(") { // a call such as l10n("text"): keep its first argument
        i++; space();
        let first;
        while (src[i] !== ")") { const arg = expression(); first ??= arg; space(); if (src[i] === ",") i++; space(); }
        i++; v = first;
      } else if (src[i] === "[" && src[i + 1] !== "[") { i++; const key = expression(); space(); i++; v = v instanceof Map ? v.get(key) ?? null : v?.[key]; }
      else return v;
    }
  };
  const expression = () => {
    let v = value();
    for (;;) {
      space();
      if (src[i] === "+") { i++; v += value(); }
      else if (src[i] === "-" && src[i + 1] !== "-") { i++; v -= value(); }
      else if (src[i] === "*") { i++; v *= value(); }
      else if (src.startsWith("..", i)) { i += 2; v = `${v}${value()}`; }
      else return v;
    }
  };
  const table = () => {
    i++;
    const out = new Map();
    let next = 1;
    for (;;) {
      space();
      if (i >= src.length) fail("open table");
      if (src[i] === "}") { i++; return out; }
      let key, v;
      const named = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(src.slice(i, i + 100));
      if (src[i] === "[" && src[i + 1] !== "[") {
        i++; key = expression(); space();
        if (src[i++] !== "]") fail("expected ]");
        space();
        if (src[i++] !== "=") fail("expected =");
        v = expression();
      } else if (named) { i += named[0].length; key = named[1]; v = expression(); }
      else { key = next++; v = expression(); }
      if (v != null) out.set(key, v);
      space();
      if (src[i] === "," || src[i] === ";") i++;
    }
  };
  return expression();
}

// { 1 = a, 3 = c } -> [a, null, c]
export function list(map) {
  if (!(map instanceof Map)) return [];
  const out = [];
  for (const [k, v] of map) if (typeof k === "number") out[k - 1] = v;
  return Array.from(out, (v) => v ?? null);
}
export const object = (map) => (map instanceof Map ? Object.fromEntries([...map].map(([k, v]) => [k, object(v)])) : map);
