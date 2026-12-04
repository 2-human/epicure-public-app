// wine.js - suggest wines for the finished dish.
//
// The recipe comes with a "wine_profile": Claude's scores (0-4) for the dish as eaten (weight,
// sweet, acid, salt, piquant, fat, bitter, fish) and its dominant aromas. Every wine style below
// has the same scores. Rules first rule styles out, then two scores rank the rest:
//   echo     - the wine shares the dish's flavours (aroma words compared with epicure-cooc
//              vectors when the model is loaded, exact words otherwise) and its weight;
//   contrast - the wine balances the dish (acid or tannin against fat, sweetness or acid
//              against salt, a little sweetness against chilli).
// The method follows Schuring's RoboSomm rules as used by WineGraph (arXiv 2407.00107), with
// the acid rule the classic way round and one point of slack on sweetness and acidity; see docs/research/flavorgraph-winegraph.md.
// Scores: weight 0 very light - 4 full; sweet 0 bone dry - 4 dessert; acid 0 soft - 4 sharp;
// bitter = tannin (reds) or phenolic grip (whites, sherry).

const S = (name, kind, grapes, weight, sweet, acid, bitter, aromas) =>
  ({name, kind, grapes, weight, sweet, acid, bitter, aromas});

export const WINE_STYLES = [
  S("Champagne (brut)", "sparkling", "Chardonnay, Pinot Noir", 2, 0, 4, 0, ["lemon", "apple", "almond"]),
  S("Cava", "sparkling", "Macabeo, Xarel·lo", 2, 0, 3, 0, ["lemon", "apple", "almond"]),
  S("Prosecco", "sparkling", "Glera", 1, 1, 3, 0, ["pear", "apple", "melon"]),
  S("Moscato d'Asti", "sparkling", "Moscato", 1, 3, 2, 0, ["peach", "apricot", "orange"]),
  S("Lambrusco (dry)", "sparkling", "Lambrusco", 2, 1, 3, 1, ["cherry", "strawberry", "plum"]),
  S("Sauvignon Blanc", "white", "Loire, Marlborough", 1, 0, 4, 0, ["grapefruit", "lime", "bell_pepper"]),
  S("Pinot Grigio", "white", "Veneto, Alto Adige", 1, 0, 3, 0, ["lemon", "pear", "almond"]),
  S("Muscadet", "white", "Melon de Bourgogne", 1, 0, 4, 0, ["lemon", "apple"]),
  S("Vinho Verde", "white", "Alvarinho, Loureiro", 1, 1, 4, 0, ["lime", "lemon", "apple"]),
  S("Albariño", "white", "Rías Baixas", 2, 0, 4, 0, ["lime", "peach", "grapefruit"]),
  S("Riesling (dry)", "white", "Alsace, Clare Valley", 1, 0, 4, 0, ["lime", "apple", "peach"]),
  S("Riesling (off-dry)", "white", "Mosel Kabinett", 1, 2, 4, 0, ["apple", "peach", "honey"]),
  S("Grüner Veltliner", "white", "Austria", 2, 0, 3, 0, ["black_pepper", "lime", "pear"]),
  S("Chenin Blanc (off-dry)", "white", "Vouvray", 2, 1, 4, 0, ["apple", "pear", "honey"]),
  S("Chablis", "white", "unoaked Chardonnay", 2, 0, 3, 0, ["lemon", "apple"]),
  S("Oaked Chardonnay", "white", "Burgundy, California", 3, 0, 2, 0, ["butter", "vanilla", "hazelnut"]),
  S("Viognier", "white", "Condrieu, Languedoc", 3, 0, 2, 0, ["apricot", "peach", "orange"]),
  S("Gewürztraminer", "white", "Alsace", 3, 1, 2, 1, ["lychee", "ginger", "orange"]),
  S("Fino sherry", "fortified", "Palomino", 1, 0, 2, 1, ["almond", "olive"]),
  S("Provence rosé", "rosé", "Grenache, Cinsault", 1, 0, 3, 0, ["strawberry", "peach", "melon"]),
  S("Fuller rosé", "rosé", "Tavel, Rioja rosado", 2, 0, 3, 1, ["strawberry", "raspberry", "cherry"]),
  S("Beaujolais", "red", "Gamay", 1, 0, 3, 1, ["raspberry", "cherry", "strawberry"]),
  S("Pinot Noir", "red", "Burgundy, Oregon", 2, 0, 3, 1, ["cherry", "raspberry", "mushroom"]),
  S("Barbera", "red", "Piedmont", 2, 0, 4, 1, ["cherry", "plum", "blackberry"]),
  S("Chianti", "red", "Sangiovese", 2, 0, 4, 3, ["cherry", "plum", "thyme"]),
  S("Cabernet Franc", "red", "Chinon, Saumur", 2, 0, 3, 2, ["raspberry", "bell_pepper", "black_currant"]),
  S("Côtes du Rhône", "red", "Grenache, Syrah", 3, 0, 2, 2, ["raspberry", "plum", "black_pepper"]),
  S("Rioja Crianza", "red", "Tempranillo", 3, 0, 3, 2, ["cherry", "plum", "vanilla"]),
  S("Merlot", "red", "Bordeaux, Chile", 3, 0, 2, 2, ["plum", "cherry", "chocolate"]),
  S("Nebbiolo", "red", "Barolo, Barbaresco", 3, 0, 4, 4, ["cherry", "anise", "mushroom"]),
  S("Cabernet Sauvignon", "red", "Bordeaux, Napa", 4, 0, 3, 4, ["black_currant", "mint", "vanilla"]),
  S("Syrah / Shiraz", "red", "Northern Rhône, Barossa", 4, 0, 2, 3, ["blackberry", "black_pepper", "olive"]),
  S("Malbec", "red", "Mendoza", 4, 0, 2, 3, ["plum", "blackberry", "chocolate"]),
  S("Zinfandel", "red", "California, Primitivo", 4, 1, 2, 2, ["blackberry", "raisin", "black_pepper"]),
  S("Sauternes", "sweet", "Sémillon, Sauvignon Blanc", 3, 4, 3, 0, ["apricot", "honey", "peach"]),
  S("Tokaji Aszú", "sweet", "Furmint", 2, 4, 4, 0, ["apricot", "honey", "orange"]),
  S("Banyuls", "sweet", "Grenache", 3, 4, 2, 2, ["raisin", "chocolate", "coffee"]),
  S("Ruby Port", "fortified", "Touriga Nacional", 4, 4, 2, 2, ["blackberry", "plum", "chocolate"]),
  S("Tawny Port", "fortified", "Touriga Nacional", 3, 4, 2, 1, ["caramel", "walnut", "fig"]),
  S("Pedro Ximénez", "fortified", "PX sherry", 4, 4, 1, 0, ["raisin", "fig", "coffee"]),
];

const KEYS = ["weight", "sweet", "acid", "salt", "piquant", "fat", "bitter"];

/** The dish profile with every score a whole number 0-4, or null if it is unusable. */
export function cleanProfile(p) {
  if (!p || typeof p !== "object") return null;
  const out = {fish: p.fish === true};
  for (const k of KEYS) {
    const v = Number(p[k]);
    if (!Number.isFinite(v)) return null;
    out[k] = Math.max(0, Math.min(4, Math.round(v)));
  }
  out.aromas = (Array.isArray(p.aromas) ? p.aromas : [])
    .filter(a => typeof a === "string" && a.trim()).slice(0, 8)
    .map(a => a.trim().toLowerCase());
  return out;
}

// Why a style is ruled out for this dish, or "" if it may be served.
function ruledOut(w, d, weightGap) {
  // The scores are rough (a stew's onions make it "sweet 1"), so allow one point of slack.
  if (w.sweet < d.sweet - 1) return "less sweet than the dish";    // the wine turns sour
  if (w.sweet > d.sweet + 2 && !(d.salt >= 3 && d.fat >= 3)) return "too sweet for the dish";
  if (w.acid < d.acid - 1) return "less acidic than the dish";     // the wine tastes flat
  if (Math.abs(w.weight - d.weight) > weightGap) return "wrong weight";
  if (d.bitter >= 2 && w.bitter >= 2) return "bitter on bitter";
  if (d.piquant >= 2 && w.bitter >= 2) return "tannin fans the chilli";
  if (d.piquant >= 3 && w.weight >= 4) return "too strong for the chilli";
  if (d.fish && w.bitter >= 2) return "tannin turns metallic with fish";
  // Schuring's clash rules: strong tannin with salty or sharp food tastes harsh.
  if (d.salt >= 3 && w.bitter >= 3) return "salt makes tannin harsh";
  if (d.acid >= 3 && w.bitter >= 3) return "acid makes tannin harsh";
  return "";
}

const words = s => s.replace(/_/g, " ");

// Every style that may be served with the dish, scored: {w, congruent, contrast, echoReason,
// contrastReason, hasContrast}. Empty if the profile is unusable or nothing passes the rules.
function scoreWines(profile, sim) {
  const d = cleanProfile(profile);
  if (!d) return [];
  const key = a => a.replace(/\s+/g, "_");
  const dishAromas = d.aromas.map(key);
  // How well the wine's aromas fit the dish: half the closest single pair, half how well the
  // wine covers each of the dish's flavours (so one shared word can't carry a wrong wine).
  // Returns [score, wineAroma, dishAroma] for the closest pair.
  const echo = w => {
    let best = [0, "", ""], cover = 0;
    for (const da of dishAromas) {
      let top = 0;
      for (const wa of w.aromas) {
        const s = wa === da || wa === da.replace(/s$/, "") ? 1 : sim ? (sim(wa, da) ?? 0) : 0;
        top = Math.max(top, s);
        if (s > best[0]) best = [s, wa, da];
      }
      cover += top;
    }
    return [0.5 * best[0] + 0.5 * cover / Math.max(1, dishAromas.length), best[1], best[2], best[0]];
  };

  let pool = [];
  for (const gap of [1, 2]) {                                     // relax weight only if needed
    pool = WINE_STYLES.filter(w => !ruledOut(w, d, gap));
    if (pool.length) break;
  }
  if (!pool.length) return [];

  return pool.map(w => {
    const [a, wa, da, pair] = echo(w);
    const fit = 0.25 * (1 - Math.abs(w.weight - d.weight) / 4);
    // A contrast only matters when the dish's trait is pronounced: squaring the trait (0-4 -> 0-1)
    // keeps a mildly buttery dish from being "balanced" by any sharp wine.
    const t = v => (v / 4) ** 2, x = v => v / 4;
    const balance = [
      [t(d.fat) * x(w.acid), "Its acidity cuts through the richness."],
      [w.kind === "red" || w.kind === "fortified" ? t(d.fat) * x(w.bitter) : 0, "Its tannin grips the fat."],
      [t(d.salt) * x(w.sweet), "A touch of sweetness balances the salt."],
      [0.7 * t(d.salt) * x(w.acid), "Bright acidity lifts the salty notes."],
      [2 * t(d.piquant) * x(w.sweet), "A little sweetness cools the chilli."],   // the classic fix for heat
    ].sort((x, y) => y[0] - x[0]);
    const contrast = balance[0][0] + 0.5 * balance[1][0];
    const echoReason = pair >= 0.4
      ? (pair === 1 ? `Shares the dish's ${words(da)}.` : `Its ${words(wa)} notes suit the ${words(da)}.`)
      : `Its ${["very light", "light", "medium", "full", "very full"][w.weight]} body matches the dish.`;
    return {w, congruent: a + fit, contrast: contrast + fit + 0.2 * a, echoReason,
            contrastReason: balance[0][0] > 0 ? balance[0][1] : echoReason, hasContrast: contrast >= 0.15};
  });
}

const best = s => Math.max(s.congruent, s.contrast);
const bestReason = s => s.contrast > s.congruent && s.hasContrast ? s.contrastReason : s.echoReason;

/**
 * Up to three suggestions for the dish: one that echoes it, one that contrasts with it and one
 * more, each {style, role, reason}. `sim(a, b)` (optional) is the model's word similarity.
 */
export function pairWines(profile, sim = null) {
  const scored = scoreWines(profile, sim);
  const picks = [];
  const take = (list, role, reason) => {
    if (!list.length) return;
    picks.push({style: list[0].w, role, reason: reason(list[0])});
  };
  const left = () => scored.filter(s => !picks.some(p => p.style === s.w));
  take([...scored].sort((x, y) => y.congruent - x.congruent), "Echoes the dish", s => s.echoReason);
  take(left().filter(s => s.hasContrast).sort((x, y) => y.contrast - x.contrast), "Balances the dish", s => s.contrastReason);
  const rest = left().sort((x, y) => best(y) - best(x));
  // Prefer a different kind of wine (a white after two reds), unless it is clearly worse.
  const other = rest.filter(s => !picks.some(p => p.style.kind === s.w.kind));
  take(other.length && best(other[0]) >= 0.85 * best(rest[0]) ? other : rest, "Also good", bestReason);
  return picks;
}

// ---- A whole menu --------------------------------------------------------------------------
// One wine per course, poured in the classic order (Brillat-Savarin XII; standard service):
// sparkling -> white/rosé/dry sherry -> red -> sweet, and lighter before fuller within each.
// A side shares the main's glass; a palate cleanser gets none; a course that clashes with wine
// (artichoke, asparagus, a runny egg, a sharp dressing, fierce chilli) or that no style suits
// gets the course's other drink instead. The same style on neighbouring courses is one bottle.
// See docs/research/meal-planner-knowledge-base.md and docs/research/papers/.

const POUR = w => w.sweet >= 3 ? 3 : ({sparkling: 0, white: 1, "rosé": 1, fortified: 1, red: 2})[w.kind] ?? 1;
const CLASHES = {
  artichoke: "Artichoke makes the next sip taste sweet and flat.",
  asparagus: "Asparagus makes most wines taste green and bitter.",
  egg: "Runny egg coats the palate and dulls wine.",
  vinaigrette: "A sharp dressing makes wine taste flat.",
};

/**
 * For each course (as the menu API returns them), one of:
 *   {kind: "wine", style, reason, sameAs}   sameAs = index of the earlier course poured from the same bottle, or -1
 *   {kind: "withMain", main}                 a side: drink what goes with the main (course index)
 *   {kind: "none", reason, drink}            no wine; drink = what to have instead ("" if nothing needed)
 */
export function planMenuWines(courses, sim = null) {
  if (!Array.isArray(courses)) return [];
  const out = courses.map(() => null), slots = [];
  courses.forEach((c, i) => {
    c = c || {};
    const drink = typeof c.other_drink === "string" ? c.other_drink.trim() : "";
    const none = (reason, alt = drink) => { out[i] = {kind: "none", reason, drink: alt}; };
    if (c.role === "side") return void (out[i] = {kind: "withMain", main: courses.findIndex(x => x && x.role === "main")});
    if (c.role === "palate cleanser") return none("A palate cleanser needs no wine.", "");
    const d = cleanProfile(c.wine_profile);
    const clash = (Array.isArray(c.clashes) ? c.clashes : []).find(x => CLASHES[x]);
    if (clash) return none(CLASHES[clash]);
    if (d && d.piquant >= 4) return none("This much chilli burns hotter with wine.", drink || "a cold lager");
    const ranked = scoreWines(c.wine_profile, sim).sort((x, y) => best(y) - best(x)).slice(0, 6);
    if (!ranked.length) return none("No wine style suits this course.", drink || "sparkling water");
    slots.push({i, ranked});
  });

  // Best sequence of choices that keeps the pouring order (dynamic programming over the slots).
  const step = (a, b) => {                        // score of pouring b after a, or -Infinity
    if (a.w === b.w) return best(b) + 0.05;       // same bottle carries on
    if (POUR(b.w) < POUR(a.w)) return -Infinity;
    return best(b) - (POUR(b.w) === POUR(a.w) ? 0.1 * Math.max(0, a.w.weight - b.w.weight) : 0);
  };
  let rows = slots.length ? slots[0].ranked.map((s, j) => ({total: best(s), path: [j]})) : [];
  for (let k = 1; k < slots.length; k++) {
    rows = slots[k].ranked.map((s, j) => {
      let top = {total: -Infinity, path: []};
      rows.forEach(r => {
        if (r.total === -Infinity) return;      // no valid order reaches this choice
        const t = r.total + step(slots[k - 1].ranked[r.path[r.path.length - 1]], s);
        if (t > top.total) top = {total: t, path: [...r.path, j]};
      });
      return top;
    });
  }
  const done = rows.filter(r => r.total > -Infinity).sort((x, y) => y.total - x.total)[0];
  const path = done ? done.path : slots.map(() => 0);   // no valid order: best for each course
  slots.forEach(({i, ranked}, k) => {
    const s = ranked[path[k]];
    const prev = k > 0 && slots[k - 1].ranked[path[k - 1]].w === s.w ? slots[k - 1].i : -1;
    out[i] = {kind: "wine", style: s.w, reason: bestReason(s), sameAs: prev};
  });
  return out;
}
