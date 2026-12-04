// trn.js - lay out a recipe as a Tabular Recipe Notation table (Michael Chu, Cooking for
// Engineers, 2004): ingredients down the left in order of use, each step a cell to the right
// spanning exactly the rows it combines, later steps further right, the last step on the far
// right spanning the whole dish.
//
// Input: the recipe's `ingredients` and its written `steps`, each
//   {text, do, heat, time, uses}   text = the step as written, do = 1-4 word label for the
//                      table, heat/time = shown under the label (either may be ""),
//                      uses = ingredient indexes (numbers) and earlier steps ("s1" = step 1).
// A step with no `uses` (preheat, line a tin) becomes a full-width row above the table.
// The table is drawn from the same steps as the written method, so the two can't disagree.
// Output: the grid, or null if the steps aren't a clean tree (every ingredient and every
// step but the last used exactly once); the page then shows only the written method.

export function layoutTable(ingredients, steps) {
  if (!Array.isArray(ingredients) || !ingredients.length || !Array.isArray(steps)) return null;
  const before = [];
  const work = [];                      // steps that use something: {id, do, uses}
  const usedBy = new Map();             // "i3" / "s:s2" -> id of the step that uses it
  const seen = new Set();
  for (const [n, s] of steps.entries()) {
    if (!s || typeof s !== "object" || !Array.isArray(s.uses)) return null;
    const id = "s" + (n + 1), label = String(s.do || "").trim();
    if (!label) return null;
    if (!s.uses.length) { before.push(label); continue; }
    for (const u of s.uses) {
      let key;
      if (Number.isInteger(u) && u >= 0 && u < ingredients.length) key = "i" + u;
      else if (typeof u === "string" && seen.has(u)) key = "s:" + u;   // earlier steps only
      else return null;
      if (usedBy.has(key)) return null;   // each thing goes into one step only
      usedBy.set(key, id);
    }
    seen.add(id);
    const str = v => typeof v === "string" ? v.trim() : "";
    work.push({id, do: label, heat: str(s.heat), time: str(s.time), uses: s.uses});
  }
  if (!work.length) return null;
  const root = work[work.length - 1];
  for (const s of work) if (s !== root && !usedBy.has("s:" + s.id)) return null;
  for (let i = 0; i < ingredients.length; i++) if (!usedBy.has("i" + i)) return null;

  // Column of each step: one right of its furthest-right input (ingredients are column 0).
  const byId = new Map(work.map(s => [s.id, s]));
  const col = new Map();
  for (const s of work) col.set(s.id, 1 + Math.max(...s.uses.map(u => typeof u === "string" ? col.get(u) : 0)));
  const width = col.get(root.id);       // step columns; total columns = width + 1

  // Row order: walk the tree from the last step, so every step's ingredients sit on
  // neighbouring rows. Within a step, the branch begun earliest goes on top (the table then
  // reads top to bottom in cooking order), and the ingredients the step adds go below.
  const started = new Map();            // step id -> number of the earliest step in its branch
  for (const [n, s] of work.entries()) {
    started.set(s.id, Math.min(n, ...s.uses.filter(u => typeof u === "string").map(u => started.get(u))));
  }
  const order = [];                     // ingredient indexes, top to bottom
  const span = new Map();               // step id -> [firstRow, rowCount]
  (function walk(id) {
    const first = order.length;
    const uses = byId.get(id).uses;
    uses.filter(u => typeof u === "string").sort((a, b) => started.get(a) - started.get(b)).forEach(walk);
    uses.filter(u => typeof u !== "string").forEach(u => order.push(u));
    span.set(id, [first, order.length - first]);
  })(root.id);

  const rows = order.map(() => []);     // cells starting on each row, left to right
  const parentCol = key => col.get(usedBy.get(key));
  order.forEach((ing, r) => {
    rows[r].push({kind: "ing", ing, col: 0, colspan: 1, rowspan: 1});
    const gap = parentCol("i" + ing) - 1;
    if (gap > 0) rows[r].push({kind: "gap", col: 1, colspan: gap, rowspan: 1});
  });
  for (const s of work) {
    const [first, n] = span.get(s.id);
    const c = col.get(s.id);
    const end = s === root ? width : parentCol("s:" + s.id) - 1;
    rows[first].push({kind: "step", text: s.do, heat: s.heat, time: s.time, col: c, colspan: end - c + 1, rowspan: n});
  }
  rows.forEach(r => r.sort((a, b) => a.col - b.col));
  return {before, rows, cols: width + 1};
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);

export function tableHTML(ingredients, steps) {
  const t = layoutTable(ingredients, steps);
  if (!t) return null;
  const ingCell = i => {
    const x = ingredients[i] || {};
    const q = esc(x.quantity), item = esc(x.item ?? x);
    // "500 g beef", but "salt, to taste": only amounts that start with a number go first.
    if (!q || item.toLowerCase().includes(q.toLowerCase())) return `<td class="ti">${item}</td>`;
    return /^[\d½¼¾⅓⅔⅛]/.test(q)
      ? `<td class="ti"><span class="tq">${q}</span> ${item}</td>`
      : `<td class="ti">${item}, <span class="tq">${q}</span></td>`;
  };
  const out = [];
  for (const b of t.before) out.push(`<tr><td class="tb" colspan="${t.cols}"><span>${esc(b)}</span></td></tr>`);
  for (const r of t.rows) {
    out.push("<tr>" + r.map(c =>
      c.kind === "ing" ? ingCell(c.ing)
      : c.kind === "gap" ? `<td class="tg" colspan="${c.colspan}"></td>`
      : `<td class="ts" rowspan="${c.rowspan}" colspan="${c.colspan}">${esc(c.text)}${
          c.heat || c.time ? `<span class="th">${[c.heat, c.time].filter(Boolean).map(esc).join(" · ")}</span>` : ""}</td>`).join("") + "</tr>");
  }
  return `<table class="trn">${out.join("")}</table>`;
}
