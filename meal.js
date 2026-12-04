// A cooked meal (SPEC.md "Cooking a whole meal"): dish ids, the plan's time labels and the
// shopping list. Pure functions, no page or network; tested by tests/meal/check.mjs.

// Every dish gets a stable, opaque id ("d1", "d2"...), as the API does: ids already there stay,
// missing or repeated ones get the next free number. Menus from before ids existed get them here.
export function ensureIds(menu) {
  const dishes = (menu.courses || []).flatMap(c => c.dishes || []);
  const seen = new Set(), fresh = [];
  for (const d of dishes) {
    if (typeof d.id === "string" && /^d\d+$/.test(d.id) && !seen.has(d.id)) seen.add(d.id);
    else fresh.push(d);
  }
  let n = Math.max(0, ...[...seen].map(i => Number(i.slice(1))));
  for (const d of fresh) d.id = `d${++n}`;
  return menu;
}

// id -> {ci, di, course, dish}
export function dishIndex(menu) {
  const m = new Map();
  (menu.courses || []).forEach((course, ci) => (course.dishes || []).forEach((dish, di) =>
    m.set(dish.id, {ci, di, course, dish})));
  return m;
}

// Minutes before the guests sit down -> words. 0 is sitting down; negative is during the meal.
export function whenLabel(min) {
  if (min >= 1200) return "The day before";
  if (min >= 720) return "That morning";
  if (min >= 60) return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""} before`;
  if (min > 0) return `${min} min before`;
  return min === 0 ? "As the guests sit down" : "During the meal";
}

// The plan's timeline as display rows: [{label, tasks: [{do, dish: title|null}]}]. Slots that
// read the same ("The day before") are merged.
export function timelineRows(plan, menu) {
  const idx = dishIndex(menu), rows = [];
  for (const slot of (plan && plan.timeline) || []) {
    if (!Number.isInteger(slot.before_min)) continue;
    const label = whenLabel(slot.before_min);
    const tasks = (slot.tasks || []).map(t => ({do: t.do || "", dish: idx.has(t.dish) ? idx.get(t.dish).dish.title : null}));
    const last = rows[rows.length - 1];
    if (last && last.label === label) last.tasks.push(...tasks);
    else rows.push({label, tasks});
  }
  return rows;
}

// One line per ingredient, the dishes' quantities side by side ("butter: 50 g tart, 2 tbsp
// sauce"). No adding up: mixed units would come out wrong. Left out: plain water, and anything
// made in another dish of the meal ("from": a dish id), which is cooked, not bought. Seasoning
// ("salt to taste" in every dish) goes into one cupboard line instead of a line per dish.
// recipes: Map id -> recipe. Returns {items: [{item, uses: [{quantity, dish}]}], cupboard: [names]}.
const WATER = /^((cold|hot|warm|boiling|iced?|tap|filtered|lukewarm) )?water$/;
const SEASONING = /^((fine|flaky|coarse|sea|kosher|table) )*salt$|^((freshly )?(ground |cracked )?(black|white) )?pepper(corns)?$/;
// "garlic cloves, unpeeled and crushed" -> "garlic cloves"; "boneless, skinless chicken thighs"
// keeps both parts: only preparation notes after a comma go (chopped, finely, to serve...).
const PREP = /(ed|ly)\b|\bto (serve|taste|garnish)\b|\bfor\b|\bplus\b|\bat room\b/;
function cleanItem(raw) {
  const parts = String(raw).replace(/\([^)]*\)/g, "").split(",").map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  const keep = [parts[0] || ""];
  for (const x of parts.slice(1)) { if (PREP.test(x)) break; keep.push(x); }
  return keep.join(" ");
}
export function shoppingList(menu, recipes) {
  const idx = dishIndex(menu), byKey = new Map(), cupboard = new Set();
  for (const [id, r] of recipes) {
    if (!idx.has(id) || !r) continue;
    for (const ing of r.ingredients || []) {
      const raw = typeof ing === "string" ? ing : ing && ing.item;
      if (!raw || (ing && ing.from)) continue;
      const item = cleanItem(raw);
      const key = item.toLowerCase().replace(/ies$/, "i").replace(/y$/, "i").replace(/(?<=\w{3})e?s$/, "");
      if (!key || WATER.test(key)) continue;
      if (SEASONING.test(item.toLowerCase())) { cupboard.add(item.toLowerCase()); continue; }
      if (!byKey.has(key)) byKey.set(key, {item, uses: []});
      byKey.get(key).uses.push({quantity: (ing && ing.quantity) || "", dish: idx.get(id).dish.title});
    }
  }
  return {items: [...byKey.values()].sort((a, b) => a.item.localeCompare(b.item)), cupboard: [...cupboard].sort()};
}

// The plan's shared components as the recipes actually wrote them: a dish that should use one
// counts only if its recipe lists it with "from" (dishes not written yet count as planned).
// A component no other dish really uses is dropped, so the plan never claims what no recipe does.
export function sharedComponents(plan, recipes) {
  const out = [];
  for (const c of (plan && plan.components) || []) {
    const users = (c.used_by || []).filter(id => id !== c.made_in && (!recipes.has(id) ||
      (recipes.get(id).ingredients || []).some(i => i && i.from === c.made_in)));
    if (users.length) out.push({...c, users});
  }
  return out;
}
