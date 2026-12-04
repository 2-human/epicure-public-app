// trn.js - lay out a recipe as a Tabular Recipe Notation table (Michael Chu, Cooking for
// Engineers, 2004): ingredients down the left in order of use, each step a cell to the right
// spanning exactly the rows it combines, later steps further right, the last step on the far
// right spanning the whole dish.
//
// Input: the recipe's `ingredients` and `table` ({before: [...], steps: [{id, do, uses}]}),
// where `uses` holds ingredient indexes (numbers) and ids of earlier steps (strings).
// Output: {rows, cols} describing the grid, or null if the table isn't a proper tree
// (the page then shows only the written method).

export function layoutTable(ingredients, table) {
  if (!table || !Array.isArray(table.steps) || !table.steps.length || !Array.isArray(ingredients)) return null;
  const steps = new Map();
  const usedBy = new Map();             // "i3" / "s:mix1" -> parent step id
  for (const s of table.steps) {
    if (!s || typeof s.id !== "string" || steps.has(s.id) || !Array.isArray(s.uses) || !s.uses.length) return null;
    for (const u of s.uses) {
      let key;
      if (Number.isInteger(u) && u >= 0 && u < ingredients.length) key = "i" + u;
      else if (typeof u === "string" && steps.has(u)) key = "s:" + u;   // only earlier steps
      else return null;
      if (usedBy.has(key)) return null;   // each thing goes into one step only
      usedBy.set(key, s.id);
    }
    steps.set(s.id, s);
  }
  const root = table.steps[table.steps.length - 1];
  for (const s of table.steps) if (s !== root && !usedBy.has("s:" + s.id)) return null;

  // Column of each step: one right of its furthest-right input (ingredients are column 0).
  const col = new Map();
  for (const s of table.steps) {
    col.set(s.id, 1 + Math.max(...s.uses.map(u => typeof u === "string" ? col.get(u) : 0)));
  }
  const width = col.get(root.id);       // step columns; total columns = width + 1

  // Row order: walk the tree from the last step, inputs in the order given, so every step's
  // ingredients sit on neighbouring rows.
  const order = [];                     // ingredient indexes, top to bottom
  const span = new Map();               // step id -> [firstRow, rowCount]
  (function walk(id) {
    const first = order.length;
    for (const u of steps.get(id).uses) typeof u === "string" ? walk(u) : order.push(u);
    span.set(id, [first, order.length - first]);
  })(root.id);

  const rows = order.map(() => []);     // cells starting on each row, left to right
  const parentCol = key => col.get(usedBy.get(key));
  order.forEach((ing, r) => {
    rows[r].push({kind: "ing", ing, col: 0, colspan: 1, rowspan: 1});
    const gap = parentCol("i" + ing) - 1;
    if (gap > 0) rows[r].push({kind: "gap", col: 1, colspan: gap, rowspan: 1});
  });
  for (const s of table.steps) {
    const [first, n] = span.get(s.id);
    const c = col.get(s.id);
    const end = s === root ? width : parentCol("s:" + s.id) - 1;
    rows[first].push({kind: "step", text: String(s.do || ""), col: c, colspan: end - c + 1, rowspan: n});
  }
  rows.forEach(r => r.sort((a, b) => a.col - b.col));

  // Ingredients the steps never mention (shouldn't happen) still get listed, below the dish.
  const extra = ingredients.map((_, i) => i).filter(i => !usedBy.has("i" + i));
  const before = (Array.isArray(table.before) ? table.before : []).map(String).filter(Boolean);
  return {before, rows, extra, cols: width + 1};
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);

export function tableHTML(ingredients, table) {
  const t = layoutTable(ingredients, table);
  if (!t) return null;
  const ingCell = i => {
    const x = ingredients[i] || {};
    const q = esc(x.quantity), item = esc(x.item ?? x);
    // "500 g beef", but "salt, to taste": only amounts that start with a number go first.
    if (!q) return `<td class="ti">${item}</td>`;
    return /^[\d½¼¾⅓⅔⅛]/.test(q)
      ? `<td class="ti"><span class="tq">${q}</span> ${item}</td>`
      : `<td class="ti">${item}, <span class="tq">${q}</span></td>`;
  };
  const out = [];
  for (const b of t.before) out.push(`<tr><td class="tb" colspan="${t.cols}">${esc(b)}</td></tr>`);
  for (const r of t.rows) {
    out.push("<tr>" + r.map(c =>
      c.kind === "ing" ? ingCell(c.ing)
      : c.kind === "gap" ? `<td class="tg" colspan="${c.colspan}"></td>`
      : `<td class="ts" rowspan="${c.rowspan}" colspan="${c.colspan}">${esc(c.text)}</td>`).join("") + "</tr>");
  }
  for (const i of t.extra) out.push(`<tr>${ingCell(i)}<td class="tg" colspan="${t.cols - 1}"></td></tr>`);
  return `<table class="trn">${out.join("")}</table>`;
}
