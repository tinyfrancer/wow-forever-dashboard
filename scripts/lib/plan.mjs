// The cheapest way from the character's skill to 300, craft by craft. Pure functions, no files and no network.
//
// Orange always gives a point. From yellow on the chance falls evenly until it is none at grey, the rule players
// worked out for Classic, so a point takes 1 / chance crafts on average.
// A craft costs its materials, bought as many at a time as the plan needs, less what a vendor pays for the result.
// Nothing counts on an auction sale. Materials without a price leave a recipe out: unknown is not free.

export const MAX_SKILL = 300;
const HOUSE_KEEPS = 0.05;
const EFFORT = 100; // a silver a craft, so forty near-grey casts don't beat five good ones to save coppers
const DULL = 0.15; // and nothing this close to grey while something better can be made
// Lesser and greater essences turn into each other, three to one.
const ESSENCES = [[10938, 10939], [10998, 11082], [11134, 11135], [11174, 11175], [16202, 16203]];
const RODS = [6218, 6339, 11130, 11145, 16207]; // copper to arcanite: each does the work of those before it

// Where the next rank is learned. Names from QuestieDB and players' Forever guides (raiddex.com, talentsforever.com).
const RANKS = {
  "197 300": ["Artisan Tailoring", "Daryl Stack in Tarren Mill"],
  "197 225": ["Expert Tailoring", "Josef Gregorian in the Undercity"],
  "333 225": ["Expert Enchanting", "Hgarth, on the cliff above Sun Rock Retreat in Stonetalon"],
  "333 300": ["Artisan Enchanting", "Annora, inside Uldaman"],
  "185 225": ["the Expert Cookbook", "Wulan in Shadowprey Village, Desolace, or the auction house"],
  "185 300": ["Artisan Cooking", "Dirge Quikcleave's quest in Gadgetzan. He wants 12 Giant Eggs, 10 Zesty Clam Meat and 20 Alterac Swiss"],
  "129 225": ["the Expert First Aid book", "Balai Lok'Wein in Brackenwall Village, Dustwallow Marsh"],
  "129 300": ["Artisan First Aid", "Doctor Gregory Victor's quest in Hammerfall, Arathi"],
};

// Annora is in a dungeon and on nobody's side, so a list of the Horde's trainers leaves her out.
const ANNORA = 11073;
// Places a character below this level had better not go for a recipe.
const FAR = { Silithus: 55, Winterspring: 55, "Eastern Plaguelands": 53, "Western Plaguelands": 50, "Burning Steppes": 50, "Mount Hyjal": 55, Moonglade: 50, Felwood: 48, Azshara: 46, "Blasted Lands": 46, "Un'Goro Crater": 47 };
const CITIES = ["Undercity", "Orgrimmar", "Thunder Bluff"];
const TURN_IN = { "185 300": [[12207, 12], [7974, 10], [3927, 20]] };

export const chance = ([orange, yellow, , grey], skill) => skill < orange ? 0 : skill < yellow ? 1 : skill >= grey ? 0 : (grey - skill) / (grey - yellow);

// What this many cost at auction, cheapest first. More than are listed is a guess, and a dear one.
export function atAuction(price, amount) {
  if (!price) return null;
  const points = price.depth ?? [[price.amount, price.twenty * price.amount]];
  let [count, sum] = [0, 0], each = price.low;
  for (const [n, total] of points) {
    each = (total - sum) / (n - count);
    if (amount <= n) return sum + each * (amount - count);
    [count, sum] = [n, total];
  }
  return sum + each * 1.5 * (amount - count);
}

export function planner({ book, prices, people, level }) {
  const recipes = Object.entries(book.recipes).map(([id, r]) => ({ id: Number(id), ...r }));
  const known = new Set(book.known);
  const essence = new Map(ESSENCES.flatMap(([small, big]) => [[small, [big, 1 / 3]], [big, [small, 3]]]));

  // A city first, since that is where the auction house and the bank are, then wherever the character can go.
  const bother = (who) => !who ? 0 : CITIES.includes(who.zone) ? CITIES.indexOf(who.zone) : level < (FAR[who.zone] ?? 0) ? 30000 : 3000;
  const nearest = (all) => [...all].sort((a, b) => bother(a) - bother(b))[0];

  // Leave out each recipe the plan would have the character learn, one at a time: sometimes the way without it
  // is cheaper after all, and it's what to do when the last copy of a pattern is gone.
  function plan(line, skill, cap, goal = MAX_SKILL) {
    let best = search(line, skill, cap, goal, new Set()), without = new Set(), others = new Map();
    for (let round = 0; round < 4; round++) {
      let better = null;
      others = new Map();
      for (const st of best.steps) {
        if (!st.learn || st.rod) continue;
        const skip = new Set([...without, st.id]), other = search(line, skill, cap, goal, skip);
        others.set(st.id, other);
        if (other.reached >= best.reached && price(other) < price(better ? better.plan : best) - 500) better = { plan: other, skip };
      }
      if (!better) break;
      best = better.plan; without = better.skip;
    }
    for (const st of best.steps) {
      const other = others.get(st.id);
      if (st.learn?.how !== "auction" || st.learn.listings > 2 || !other || other.reached < best.reached) continue;
      const instead = other.steps.find((x) => x.to > st.from && !best.steps.some((y) => y.id === x.id));
      if (instead) st.instead = { name: instead.name, item: instead.item, id: instead.id, more: Math.max(0, Math.round(price(other) - price(best))) };
    }
    return best;
  }
  const price = (p) => p.mats - p.back + p.fees;

  function search(line, skill, cap, goal, without, tilt = () => 1) {
    const mine = recipes.filter((r) => r.line === line);
    // Bolts of cloth and the like, made on the way to something else.
    const parts = new Set(mine.flatMap((r) => r.parts.map(([id]) => id)));
    const makers = new Map(mine.filter((r) => r.item && parts.has(r.item) && !r.cooldown && known.has(r.id) && !RODS.includes(r.item)).map((r) => [r.item, r]));

    let demand = new Map();
    // One of something, when the plan needs `demand` of it: the price each, and what to buy for it.
    const source = (id, amount, depth = 0) => {
      const need = Math.max(demand.get(id) ?? 0, amount);
      const options = [];
      if (book.shop[id]) options.push({ each: book.shop[id], buy: [[id, 1]], vendor: true });
      const listed = atAuction(prices[id], need);
      if (listed != null) options.push({ each: listed / need, buy: [[id, 1]], short: need > prices[id].amount });
      const other = essence.get(id);
      if (other && prices[other[0]]) { const n = Math.max(demand.get(other[0]) ?? 0, need * other[1]); options.push({ each: (atAuction(prices[other[0]], n) / n) * other[1], buy: [[other[0], other[1]]], short: n > prices[other[0]].amount }); }
      const maker = depth < 3 && makers.get(id);
      if (maker) {
        const inside = maker.parts.map(([p, q]) => [source(p, (need * q) / maker.makes, depth + 1), q / maker.makes]);
        if (inside.every(([x]) => x)) options.push({ each: inside.reduce((n, [x, q]) => n + x.each * q, 0), buy: inside.flatMap(([x, q]) => x.buy.map(([p, k]) => [p, k * q])), short: inside.some(([x]) => x.short), make: [[id, maker.id]] .concat(inside.flatMap(([x]) => x.make ?? [])) });
      }
      return options.sort((a, b) => a.each - b.each)[0] ?? null;
    };

    // How a recipe the character doesn't have can be learned, the cheapest way.
    const learning = (r) => {
      if (known.has(r.id)) return { from: r.band[0], fee: 0 };
      const ways = [];
      const who = (r.trainer?.who ?? []).map((id) => people.trainers?.[id]).filter(Boolean);
      if (r.trainer?.who.includes(ANNORA)) who.push({ id: ANNORA, name: "Annora", zone: "Uldaman" });
      if (r.trainer && (r.trainer.level ?? 0) <= level && (who.length || !people.trainers)) ways.push({ how: "trainer", fee: r.trainer.fee, from: Math.max(r.trainer.skill, r.band[0]), who: nearest(who) });
      if (r.scroll) {
        const from = Math.max(r.scroll.skill, r.band[0]), listed = prices[r.scroll.item];
        if (r.scroll.price && r.scroll.side !== "A") ways.push({ how: "vendor", item: r.scroll.item, fee: r.scroll.price, from, who: nearest(people.sellers?.[r.scroll.item] ?? []) });
        if (listed) ways.push({ how: "auction", item: r.scroll.item, fee: listed.low, from, listings: listed.listings });
      }
      const [first, second] = ways.map((w) => ({ ...w, trip: bother(w.who) })).sort((a, b) => a.fee + a.trip - b.fee - b.trip);
      return first ? { ...first, or: second && { how: second.how, fee: second.fee, who: second.who, listings: second.listings } } : null;
    };
    const usable = mine.filter((r) => !without.has(r.id) && !r.cooldown && r.band[3] > skill && r.parts.length).map((r) => ({ ...r, learn: learning(r) })).filter((r) => r.learn);
    const rod = (r) => Math.max(-1, ...r.tools.filter((t) => t.some((id) => RODS.includes(id))).map((t) => RODS.indexOf(t.find((id) => RODS.includes(id)))));
    const rods = line === 333 ? RODS.map((item) => mine.find((r) => r.item === item)) : [];
    // A rod the character can make has been made: it was worth skill at the time.
    const owned = rods.length ? Math.max(0, ...rods.map((r, i) => (r && known.has(r.id) ? i : 0))) : 0;
    const unpriced = new Set();

    const pricing = () => usable.map((r) => {
      const from = r.parts.map(([id, q]) => [source(id, q * 20), q, id]);
      const missing = from.filter(([x]) => !x);
      if (missing.length) { unpriced.add(r.id); return null; }
      const mats = from.reduce((n, [x, q]) => n + x.each * q, 0), back = (r.sells ?? 0) * r.makes;
      return { r, mats, back, net: mats - back, from };
    }).filter(Boolean);

    // The cheapest choice at every point, looking at the whole way: a recipe's fee has to pay for itself,
    // and changing to another for a point or two has to be worth the bother.
    function choose(options, change) {
      const fresh = () => new Map([[`${owned}|`, { cost: 0, rod: owned, last: null, path: null }]]);
      let states = fresh(), reached = skill;
      for (let s = skill; s < goal; s++) {
        const next = new Map();
        const put = (state) => { const key = `${state.rod}|${state.last?.r.id}`, old = next.get(key); if (!old || state.cost < old.cost) next.set(key, state); };
        // Only the cheapest way to have each rod matters for a change of recipe.
        const best = new Map();
        for (const st of states.values()) if (!best.has(st.rod) || st.cost < best.get(st.rod).cost) best.set(st.rod, st);
        const brighter = options.some((o) => s >= o.r.learn.from && chance(o.r.band, s) >= DULL);
        for (const o of options) {
          const p = chance(o.r.band, s);
          if (!p || s < o.r.learn.from || (brighter && p < DULL)) continue;
          const cost = (Math.max(o.net, 0) * tilt(o.r.id) + EFFORT) / p, needs = rod(o.r);
          const step = (st, extra) => put({ cost: st.cost + cost + extra, rod: st.rod, last: o, path: { s, o, p, before: st.path } });
          for (const st of states.values()) if (st.last === o && st.rod >= needs) step(st, 0);
          for (const st of best.values()) if (st.last !== o && st.rod >= needs) step(st, o.r.learn.fee + (o.r.learn.trip ?? 0) + change);
        }
        // Making a better rod is a craft too. It gives its point while it is orange, and mostly does a little later.
        // None of them needs the one before it, so one can be left out.
        for (const st of best.values()) for (let i = st.rod + 1; i < rods.length; i++) {
          const o = rods[i] && options.find((x) => x.r.id === rods[i].id), p = o && s >= o.r.learn.from ? chance(o.r.band, s) : 0;
          if (p) put({ cost: st.cost + o.mats / p + o.r.learn.fee, rod: i, last: null, path: { s, o, p, rod: true, before: st.path } });
        }
        if (!next.size) break;
        states = next; reached = s + 1;
      }
      const end = [...states.values()].sort((a, b) => a.cost - b.cost)[0];
      const points = [];
      for (let p = end.path; p; p = p.before) points.unshift(p);
      const steps = [];
      for (const { s, o, p, rod } of points) {
        const last = steps.at(-1);
        if (last && last.o === o) { last.to = s + 1; last.crafts += 1 / p; } else steps.push({ o, from: s, to: s + 1, crafts: 1 / p, rod });
      }
      return { steps, reached };
    }
    const wants = (steps) => {
      const out = new Map();
      const add = (id, amount, depth = 0) => { out.set(id, (out.get(id) ?? 0) + amount); const m = depth < 3 && makers.get(id); if (m) for (const [p, q] of m.parts) add(p, (amount * q) / m.makes, depth + 1); };
      for (const st of steps) for (const [id, q] of st.o.r.parts) add(id, q * st.crafts);
      return out;
    };
    const fees = (steps) => [...new Set(steps.map((st) => st.o.r))].reduce((n, r) => n + r.learn.fee, 0);
    const total = (steps) => steps.reduce((n, st) => n + st.crafts * st.o.net, 0) + fees(steps);

    // Buying more makes it dearer, which can change the plan, so go round until it holds and keep the best.
    let best = null, change = 0;
    for (let round = 0; round < 10; round++) {
      const chosen = choose(pricing(), change);
      if (!chosen.steps.length) break;
      demand = wants(chosen.steps);
      const real = new Map(pricing().map((o) => [o.r.id, o]));
      const steps = chosen.steps.map((st) => ({ ...st, o: real.get(st.o.r.id) }));
      const cost = total(steps) + steps.length * change;
      if (round && (!best || chosen.reached > best.reached || (chosen.reached === best.reached && cost < best.cost - 1))) best = { ...chosen, steps, cost, demand };
      change = Math.min(Math.max(1000, total(steps) * 0.006), 5000);
    }
    if (!best) return { steps: [], reached: skill, unpriced: unpriced.size };
    demand = best.demand;
    const seen = new Set();
    const name = (id) => book.names?.[id];
    const steps = best.steps.map((st) => {
      const { r } = st.o, first = !seen.has(r.id);
      seen.add(r.id);
      const buy = new Map(), make = new Map();
      for (const [x, q] of st.o.from) {
        for (const [id, k] of x.buy) buy.set(id, (buy.get(id) ?? 0) + k * q * st.crafts);
        for (const [id] of x.make ?? []) make.set(id, true);
      }
      return {
        id: r.id, item: r.item, name: r.name, from: st.from, to: st.to, crafts: Math.ceil(st.crafts - 1e-6), rod: st.rod,
        mats: Math.round(st.o.mats * st.crafts), back: Math.round(st.o.back * st.crafts), each: Math.round((st.o.net * st.crafts) / (st.to - st.from)),
        learn: first && !known.has(r.id) ? r.learn : undefined,
        buy: [...buy].map(([id, q]) => ({ id, name: name(id), amount: Math.ceil(q - 1e-6), each: Math.round(source(id, q)?.each ?? 0), vendor: Boolean(book.shop[id] && book.shop[id] <= (source(id, q)?.each ?? 0)) || undefined })).sort((a, b) => b.amount * b.each - a.amount * a.each),
        make: [...make.keys()].map(name).filter(Boolean),
        short: st.o.from.filter(([x]) => x.short).map(([, , id]) => name(id)),
        sale: sale(r, st.o.mats),
      };
    });
    return {
      steps, reached: best.reached, unpriced: unpriced.size,
      mats: steps.reduce((n, x) => n + x.mats, 0), back: steps.reduce((n, x) => n + x.back, 0), fees: fees(best.steps),
      ranks: (book.ranks[line] ?? []).filter((k) => k.cap > cap && k.cap <= goal && RANKS[`${line} ${k.cap}`]).filter((k, i, all) => all.findIndex((x) => x.cap === k.cap) === i).map((k) => {
        const [what, where] = RANKS[`${line} ${k.cap}`];
        const bring = (TURN_IN[`${line} ${k.cap}`] ?? []).reduce((n, [id, q]) => n + (source(id, q)?.each ?? 0) * q, 0);
        return { cap: k.cap, how: k.how, what, where, fee: Math.round((k.fee ?? 0) + bring), skill: k.skill, level: k.level || undefined, last: k.cap - 75 };
      }).sort((a, b) => a.cap - b.cap),
    };
  }

  // What one might bring: a real market only, several sellers and not one hopeful listing.
  function sale(r, mats) {
    const p = prices[r.item];
    if (!r.item || !p || p.listings < 8) return undefined;
    const ask = Math.min(p.twenty, p.low * 1.5), gain = (ask * (1 - HOUSE_KEEPS) * r.makes) - mats;
    return gain >= Math.max(200, mats * 0.1) ? { ask, gain: Math.round(gain), listings: p.listings, amount: p.amount } : undefined;
  }

  // What the character can make right now that gives skill and is listed for more than it costs.
  function both(line, skill) {
    const cost = (id, q, depth = 0) => {
      const from = [book.shop[id], prices[id] && atAuction(prices[id], q * 5) / (q * 5)];
      const other = essence.get(id);
      if (other && prices[other[0]]) from.push(prices[other[0]].twenty * other[1]);
      const maker = depth < 3 && recipes.find((r) => r.item === id && known.has(r.id) && !r.cooldown && !RODS.includes(id));
      if (maker) { const all = maker.parts.map(([p, k]) => [cost(p, (q * k) / maker.makes, depth + 1), k / maker.makes]); if (all.every(([c]) => c != null)) from.push(all.reduce((n, [c, k]) => n + c * k, 0)); }
      const have = from.filter((v) => v > 0);
      return have.length ? Math.min(...have) : null;
    };
    return recipes.filter((r) => r.line === line && known.has(r.id) && r.item && chance(r.band, skill) > 0).map((r) => {
      const parts = r.parts.map(([id, q]) => [cost(id, q), q]);
      if (parts.some(([c]) => c == null)) return null;
      const mats = parts.reduce((n, [c, q]) => n + c * q, 0), s = sale(r, mats);
      return s && s.gain >= Math.max(200, mats * 0.1) ? { id: r.id, item: r.item, name: r.name, chance: chance(r.band, skill), mats: Math.round(mats), cooldown: r.cooldown, ...s } : null;
    }).filter(Boolean).sort((a, b) => b.gain - a.gain).slice(0, 5);
  }
  return { plan, both, search };
}
