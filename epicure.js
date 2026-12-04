// epicure.js - builds the "ingredient brief" in the browser from the epicure-cooc embedding.
//
// A port of tools/model_layer.py (the Python reference). tests/brief-parity checks that both
// give the same brief for the same prompt; change the two together. The model files in
// ./model/ come from tools/build_model_files.py (epicure-cooc by Radzikowski and Chen,
// KAIKAKU.AI, CC BY 4.0).

// Map user-facing cuisine words to the seven supervised cuisine poles (insertion order matters:
// the first phrase found wins, as in the Python dict).
const CUISINE_SYNONYMS = [
  ["east_asian", "East_Asian"], ["chinese", "East_Asian"], ["korean", "East_Asian"],
  ["cantonese", "East_Asian"], ["sichuan", "East_Asian"], ["szechuan", "East_Asian"],
  ["japanese", "Japanese"], ["japan", "Japanese"], ["izakaya", "Japanese"],
  ["sushi", "Japanese"], ["ramen", "Japanese"],
  ["southeast_asian", "Southeast_Asian"], ["thai", "Southeast_Asian"],
  ["vietnamese", "Southeast_Asian"], ["filipino", "Southeast_Asian"],
  ["indonesian", "Southeast_Asian"], ["malaysian", "Southeast_Asian"],
  ["south_asian", "South_Asian"], ["indian", "South_Asian"],
  ["pakistani", "South_Asian"], ["sri_lankan", "South_Asian"],
  ["bangladeshi", "South_Asian"], ["curry", "South_Asian"],
  ["mediterranean", "Mediterranean"], ["italian", "Mediterranean"],
  ["greek", "Mediterranean"], ["spanish", "Mediterranean"],
  ["lebanese", "Mediterranean"], ["turkish", "Mediterranean"],
  ["moroccan", "Mediterranean"], ["middle_eastern", "Mediterranean"],
  ["western_atlantic", "Western_Atlantic"], ["american", "Western_Atlantic"],
  ["british", "Western_Atlantic"], ["french", "Western_Atlantic"],
  ["german", "Western_Atlantic"], ["western", "Western_Atlantic"],
  ["latin_american", "Latin_American"], ["mexican", "Latin_American"],
  ["latin", "Latin_American"], ["peruvian", "Latin_American"],
  ["brazilian", "Latin_American"], ["tex_mex", "Latin_American"],
  ["cuban", "Latin_American"], ["argentinian", "Latin_American"],
];

// Lightweight dietary / style flags passed through to Claude.
const CONSTRAINT_KEYWORDS = [
  ["vegetarian", "vegetarian"], ["veggie", "vegetarian"],
  ["vegan", "vegan"], ["plant based", "vegan"], ["plant-based", "vegan"],
  ["pescatarian", "pescatarian"],
  ["gluten free", "gluten-free"], ["gluten-free", "gluten-free"],
  ["dairy free", "dairy-free"], ["dairy-free", "dairy-free"],
  ["spicy", "spicy"], ["mild", "mild"],
  ["quick", "quick"], ["fast", "quick"], ["weeknight", "quick"],
  ["healthy", "healthy"], ["low carb", "low-carb"], ["low-carb", "low-carb"],
  ["keto", "low-carb"], ["comfort", "comfort food"],
];

const STOPWORDS = new Set([
  "a", "an", "the", "with", "and", "or", "of", "for", "in", "on", "to",
  "some", "make", "made", "want", "like", "please", "recipe", "dish",
  "meal", "dinner", "lunch", "cook", "cooking", "using", "use", "give",
  "me", "something", "i", "id", "we", "my", "add", "more", "less", "it",
]);

/** Load the model files from `base` (a URL ending in /model/). */
export async function loadRecipeModel(base) {
  const get = (f) => fetch(base + f).then((r) => {
    if (!r.ok) throw new Error(`could not load ${f} (${r.status})`);
    return r;
  });
  const [buf, itos, cuisine] = await Promise.all([
    get("embeddings.f32").then((r) => r.arrayBuffer()),
    get("itos.json").then((r) => r.json()),
    get("cuisine.json").then((r) => r.json()),
  ]);
  return createRecipeModel({ E: new Float32Array(buf), itos, cuisine });
}

/** Build the model from loaded data: E (unit rows, float32), itos (names), cuisine. */
export function createRecipeModel({ E, itos, cuisine }) {
  const n = itos.length, d = E.length / n;
  const index = new Map(itos.map((name, i) => [name, i]));
  const cuisinePoles = new Set(Object.keys(cuisine));

  const row = (i) => E.subarray(i * d, (i + 1) * d);
  const vec = (name) => row(index.get(name));
  const dot = (a, b) => { let s = 0; for (let k = 0; k < d; k++) s += a[k] * b[k]; return s; };
  const simsTo = (q) => { const s = new Float64Array(n); for (let i = 0; i < n; i++) s[i] = dot(row(i), q); return s; };
  const order = (sims) => Array.from(sims.keys()).sort((a, b) => sims[b] - sims[a] || a - b);
  const unit = (v) => { const nv = Math.hypot(...v); return v.map((x) => x / Math.max(nv, 1e-9)); };

  function neighbors(name, k) {
    const sims = simsTo(vec(name));
    return order(sims).slice(1, 1 + k).map((i) => [itos[i], sims[i]]);
  }

  function slerp(seed, cuisineName, thetaDeg, k) {
    const seedIdx = index.get(seed), v = row(seedIdx);
    const dir = unit(Array.from(cuisine[cuisineName].pole));
    const dv = dot(dir, v);
    let perp = dir.map((x, i) => x - dv * v[i]);
    const nPerp = Math.hypot(...perp);
    if (nPerp < 1e-9) return neighbors(seed, k);
    perp = perp.map((x) => x / nPerp);
    const t = (thetaDeg * Math.PI) / 180;
    const q = unit(Array.from(v, (x, i) => Math.cos(t) * x + Math.sin(t) * perp[i]));
    const sims = simsTo(q);
    sims[seedIdx] = -Infinity;
    return order(sims).slice(0, k).map((i) => [itos[i], sims[i]]);
  }

  // ---------- parsing ----------

  function parse(text) {
    const low = " " + text.toLowerCase().trim() + " ";
    const constraints = [...new Set(CONSTRAINT_KEYWORDS.filter(([kw]) => low.includes(kw)).map(([, t]) => t))].sort();
    let cuisineHit = null;
    for (const [syn, pole] of CUISINE_SYNONYMS) {
      if (low.includes(syn.replaceAll("_", " ")) && cuisinePoles.has(pole)) { cuisineHit = pole; break; }
    }
    return { ingredients: extractIngredients(text), cuisine: cuisineHit, constraints };
  }

  function singular(w) {
    if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
    if (w.endsWith("es") && w.length > 4) return w.slice(0, -2);
    if (w.endsWith("s") && w.length > 3) return w.slice(0, -1);
    return w;
  }

  function extractIngredients(text) {
    const words = text.toLowerCase().match(/[a-z][a-z-]*/g) || [];
    const found = [], seen = new Set(), covered = new Set();
    // Prefer longer n-grams first (e.g. "black pepper" before "pepper").
    for (const size of [3, 2, 1]) {
      for (let i = 0; i + size <= words.length; i++) {
        const idxs = Array.from({ length: size }, (_, k) => i + k);
        if (idxs.some((j) => covered.has(j))) continue;
        const gram = words.slice(i, i + size);
        if (size === 1 && STOPWORDS.has(gram[0])) continue;
        const variants = [gram.join("_"), [...gram.slice(0, -1), singular(gram.at(-1))].join("_")];
        for (const token of variants) {
          if (index.has(token) && !seen.has(token)) {
            found.push(token); seen.add(token); idxs.forEach((j) => covered.add(j));
            break;
          }
        }
      }
    }
    // Fuzzy fallback only if nothing matched, on content words.
    if (!found.length) {
      for (const w of words) {
        if (STOPWORDS.has(w) || w.length < 4) continue;
        const m = closestMatch(w, itos, 0.85);
        if (m && !seen.has(m)) { found.push(m); seen.add(m); }
      }
    }
    return found;
  }

  // ---------- brief building ----------

  function buildBrief(parsed, maxCandidates = 14) {
    const seeds = parsed.ingredients, cuisineName = parsed.cuisine;
    const scored = new Map();
    const add = (name, score, source) => {
      if (seeds.includes(name)) return;
      const cur = scored.get(name);
      if (cur === undefined || score > cur.score) scored.set(name, { name, score: round3(score), source });
    };

    // 1) neighbours of each named ingredient
    for (const s of seeds) for (const [name, sc] of neighbors(s, 8)) add(name, sc, `pairs with ${s}`);

    // 2) bridges between multiple seeds
    if (seeds.length >= 2) {
      const mid = new Float32Array(d);
      for (const s of seeds) { const v = vec(s); for (let k = 0; k < d; k++) mid[k] += v[k]; }
      const nm = Math.hypot(...mid) + 1e-9;
      const q = Array.from(mid, (x) => x / nm);
      const sims = simsTo(q);
      for (const i of order(sims).slice(0, 20)) {
        const name = itos[i];
        // require a real link to *each* seed, not just the average
        if (seeds.every((s) => dot(vec(s), vec(name)) > 0.10)) add(name, sims[i], "bridges your ingredients");
      }
    }

    // 3) cuisine pull via SLERP + closest cuisine cluster
    if (cuisineName) {
      const label = cuisineName.replaceAll("_", " ");
      const slerpSeeds = seeds.length ? seeds : cuisineAnchor(cuisineName);
      for (const s of slerpSeeds) for (const [name, sc] of slerp(s, cuisineName, 30, 6)) add(name, sc, `${label} direction`);
      for (const name of cuisine[cuisineName].cluster.slice(0, 8)) {
        if (index.has(name)) {
          const base = seeds.length ? Math.max(...seeds.map((s) => dot(vec(s), vec(name)))) : 0.3;
          add(name, base, `${label} staple`);
        }
      }
    }

    const candidates = [...scored.values()].sort((a, b) => b.score - a.score).slice(0, maxCandidates);
    return {
      seeds, cuisine: cuisineName, constraints: parsed.constraints, candidates,
      rationale: rationale(seeds, cuisineName, candidates),
    };
  }

  function cuisineAnchor(cuisineName) {
    const pole = Array.from(cuisine[cuisineName].pole);
    const nv = Math.hypot(...pole) + 1e-9;
    const sims = simsTo(pole.map((x) => x / nv));
    return order(sims).slice(0, 2).map((i) => itos[i]);
  }

  function rationale(seeds, cuisineName, candidates) {
    const bits = [seeds.length ? "Seeded with " + seeds.map((s) => s.replaceAll("_", " ")).join(", ") : "No specific ingredient named"];
    if (cuisineName) bits.push(`pulled toward ${cuisineName.replaceAll("_", " ")}`);
    if (candidates.length) bits.push("top co-occurring partners: " + candidates.slice(0, 5).map((c) => c.name.replaceAll("_", " ")).join(", "));
    return bits.join("; ") + ".";
  }

  /** Parse a message and build its brief. On a refinement that names no new ingredient,
   *  seed from the current recipe's ingredients (as the server did before the move). */
  function briefFor(message, currentRecipe) {
    const parsed = parse(message);
    if (!parsed.ingredients.length && currentRecipe) {
      const reseed = (currentRecipe.ingredients || []).map((i) => i.item || "").join(" ");
      parsed.ingredients = parse(reseed).ingredients.slice(0, 4);
    }
    return buildBrief(parsed);
  }

  /** Cosine similarity of two vocabulary words ("black_pepper"), or null if either is unknown. */
  const sim = (a, b) => (index.has(a) && index.has(b) ? dot(vec(a), vec(b)) : null);
  return { parse, buildBrief, briefFor, neighbors, slerp, sim, cuisines: [...cuisinePoles].sort(), size: n };
}

// Python's round(x, 3) on the values seen here (no exact half-way ties in float data).
const round3 = (x) => Number(x.toFixed(3));

// difflib.get_close_matches(word, possibilities, n=1, cutoff): best SequenceMatcher ratio at or
// above cutoff; ties go to the larger string (heapq.nlargest on (score, x)).
function closestMatch(word, possibilities, cutoff) {
  let best = null, bestScore = -1;
  for (const x of possibilities) {
    const lt = x.length + word.length;
    if ((2 * Math.min(x.length, word.length)) / lt < cutoff) continue; // real_quick_ratio
    const r = ratio(x, word);
    if (r >= cutoff && (r > bestScore || (r === bestScore && x > best))) { best = x; bestScore = r; }
  }
  return best;
}

// difflib.SequenceMatcher(None, a, b).ratio() without junk (b is shorter than 200, so no autojunk).
function ratio(a, b) {
  const b2j = new Map();
  for (let j = 0; j < b.length; j++) { if (!b2j.has(b[j])) b2j.set(b[j], []); b2j.get(b[j]).push(j); }
  const longest = (alo, ahi, blo, bhi) => {
    let besti = alo, bestj = blo, bestsize = 0, j2len = new Map();
    for (let i = alo; i < ahi; i++) {
      const next = new Map();
      for (const j of b2j.get(a[i]) || []) {
        if (j < blo) continue;
        if (j >= bhi) break;
        const k = (j2len.get(j - 1) || 0) + 1;
        next.set(j, k);
        if (k > bestsize) { besti = i - k + 1; bestj = j - k + 1; bestsize = k; }
      }
      j2len = next;
    }
    while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) { besti--; bestj--; bestsize++; }
    while (besti + bestsize < ahi && bestj + bestsize < bhi && a[besti + bestsize] === b[bestj + bestsize]) bestsize++;
    return [besti, bestj, bestsize];
  };
  let matches = 0;
  const queue = [[0, a.length, 0, b.length]];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop();
    const [i, j, k] = longest(alo, ahi, blo, bhi);
    if (k) {
      matches += k;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
    }
  }
  return a.length + b.length ? (2 * matches) / (a.length + b.length) : 1;
}
