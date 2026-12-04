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
  S("Brachetto d'Acqui", "sparkling", "Brachetto", 1, 3, 2, 0, ["strawberry", "raspberry", "cherry"]),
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
  // No slack for a sharp dessert (lemon tart, berries): the classic dessert rule is a wine both
  // sweeter and at least as sharp, or the fruit makes it taste flat and heavy.
  if (d.sweet >= 3 && d.acid >= 3 && w.acid < d.acid) return "flat beside a sharp dessert";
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
  // Aromas come strongest first, and the lead flavours count more: a caramel drizzle on a
  // strawberry shortcake must not pick a caramel-scented wine over a fruity one.
  // Returns [score, wineAroma, dishAroma, pair] for the closest pair.
  const rank = i => [1, 0.8][i] ?? 0.6;
  const echo = w => {
    let best = [0, "", "", 0], cover = 0, total = 0;
    dishAromas.forEach((da, i) => {
      let top = 0;
      for (const wa of w.aromas) {
        const s = wa === da || wa === da.replace(/s$/, "") ? 1 : sim ? (sim(wa, da) ?? 0) : 0;
        top = Math.max(top, s);
        if (s * rank(i) > best[0]) best = [s * rank(i), wa, da, s];
      }
      cover += rank(i) * top; total += rank(i);
    });
    return [0.5 * best[0] + 0.5 * cover / Math.max(1, total), best[1], best[2], best[3]];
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

// ---- A whole meal: pours -------------------------------------------------------------------
// A meal is a sequence of courses; each course is a plate of one or more dishes eaten together,
// so a drink is matched to the course's plate profile, not to single dishes. Drinks run on their
// own track beside the courses: a POUR is one drink served over one or more neighbouring
// courses. Water is always on the table and is not a pour.
//   - Wines are poured in the classic order (Brillat-Savarin XII; standard service): sparkling ->
//     white/rosé/dry sherry -> red -> sweet, lighter before fuller within each.
//   - One bottle may carry two neighbouring courses, never three (Brillat-Savarin XIII: change wines).
//   - A palate cleanser gets no pour. A course that clashes with wine (artichoke, asparagus, a
//     runny egg, a sharp dressing), has fierce chilli, or that no style suits, gets the course's
//     own other drink. With alcohol off for the meal, every course gets its other drink.
// See docs/research/meal-planner-knowledge-base.md and docs/research/papers/.

const POUR = w => w.sweet >= 3 ? 3 : ({sparkling: 0, white: 1, "rosé": 1, fortified: 1, red: 2})[w.kind] ?? 1;
const CLASHES = {
  artichoke: "Artichoke makes the next sip taste sweet and flat.",
  asparagus: "Asparagus makes most wines taste green and bitter.",
  egg: "Runny egg coats the palate and dulls wine.",
  vinaigrette: "A sharp dressing makes wine taste flat.",
};

/**
 * The drinks for a meal: {pours, byCourse}.
 *   pours: in serving order, each {kind, courses, reason} plus
 *     kind "wine":  style (a WINE_STYLES row)
 *     kind "other": name (the course's other drink, e.g. "jasmine tea")
 *     kind "none":  nothing beyond water (a palate cleanser)
 *   byCourse[i]: index into pours of the pour served with course i.
 * meal = {courses: [{role, wine_profile, clashes, other_drink}], alcohol}; sim = model similarity.
 */
export function planPours(meal, sim = null) {
  const courses = Array.isArray(meal && meal.courses) ? meal.courses : [];
  const noAlcohol = meal && meal.alcohol === false;
  const choice = courses.map(() => null), slots = [];
  courses.forEach((c, i) => {
    c = c || {};
    const drink = typeof c.other_drink === "string" && c.other_drink.trim() ? c.other_drink.trim() : "";
    const other = (reason, name = drink || "sparkling water") => { choice[i] = {kind: "other", name, reason}; };
    if (c.role === "palate cleanser") return void (choice[i] = {kind: "none", reason: "A palate cleanser needs nothing but water."});
    if (noAlcohol) return other("No alcohol at this meal.");
    const d = cleanProfile(c.wine_profile);
    const clash = (Array.isArray(c.clashes) ? c.clashes : []).find(x => CLASHES[x]);
    if (clash) return other(CLASHES[clash]);
    if (d && d.piquant >= 4) return other("This much chilli burns hotter with wine.", drink || "a cold lager");
    const ranked = scoreWines(c.wine_profile, sim).sort((x, y) => best(y) - best(x)).slice(0, 6);
    if (!ranked.length) return other("No wine style suits this course.");
    slots.push({i, ranked});
  });

  // Best sequence of wines that keeps the pouring order. Dynamic programming over the wine
  // courses; the state is (choice, how many courses in a row it has been poured), so the
  // two-course limit per bottle is exact. Neighbouring = next wine course in the meal.
  const value = s => best(s);
  let states = new Map();                       // "j:run" -> {total, path}
  if (slots.length) slots[0].ranked.forEach((s, j) => states.set(`${j}:1`, {total: value(s), path: [j]}));
  for (let k = 1; k < slots.length; k++) {
    const next = new Map();
    for (const [key, st] of states) {
      const [pj, run] = key.split(":").map(Number), a = slots[k - 1].ranked[pj];
      slots[k].ranked.forEach((b, j) => {
        let t, r = 1;
        if (a.w === b.w) {
          if (run >= 2 || slots[k].i !== slots[k - 1].i + 1) return;   // max two neighbouring courses
          t = value(b) + 0.03; r = run + 1;                            // a shared bottle: small bonus
        } else {
          if (POUR(b.w) < POUR(a.w)) return;
          t = value(b) - (POUR(b.w) === POUR(a.w) ? 0.1 * Math.max(0, a.w.weight - b.w.weight) : 0);
        }
        const total = st.total + t, k2 = `${j}:${r}`;
        if (!next.has(k2) || next.get(k2).total < total) next.set(k2, {total, path: [...st.path, j]});
      });
    }
    states = next;
  }
  const top = [...states.values()].sort((x, y) => y.total - x.total)[0];
  const path = top ? top.path : slots.map(() => 0);   // no valid order: the best wine for each course
  slots.forEach(({i, ranked}, k) => {
    const s = ranked[path[k]];
    choice[i] = {kind: "wine", style: s.w, reason: bestReason(s)};
  });

  // Group neighbouring courses served the same drink into one pour.
  const pours = [], byCourse = [];
  const same = (a, b) => a.kind === b.kind && a.kind !== "none" && (a.kind === "wine" ? a.style === b.style : a.name.toLowerCase() === b.name.toLowerCase());
  choice.forEach((ch, i) => {
    const last = pours[pours.length - 1];
    if (last && same(last, ch) && last.courses[last.courses.length - 1] === i - 1) last.courses.push(i);
    else pours.push({...ch, courses: [i]});
    byCourse[i] = pours.length - 1;
  });
  return {pours, byCourse};
}
