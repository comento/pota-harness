// Pure box-drawing graph of the DAG for the terminal: rows of toned spans in a cell grid.
// Compact 3-line cards; every line of a wave's cards hangs from a bus with one arrowhead per child.
// TypeScript reads this module's types from dag-term.d.mts.

import { STATE_GLYPH, STATE_TONE, cardLines, cellWidth, messages, roleLine, textRows, truncateCells, waveHeader } from "./dag-text.mjs";

/**
 * @typedef {{ text: string, tone: "plain" | "dim" | "ok" | "run" | "ready" | "bad", bold?: boolean }} TermSpan
 * @typedef {TermSpan[]} TermRow
 * @typedef {{ mode: "boxes" | "list", rows: TermRow[] }} TermGraph
 */

export const BOX_MIN_W = 24;
export const BOX_MAX_W = 40;
export const BOX_GAP = 2;

const columnsOf = (columns) => Math.floor(Number.isFinite(columns) ? columns : 80);

/**
 * Boxes per line and their width, or null when not even one box of the minimum width fits.
 * @param {number} columns
 * @param {number} widestWave
 */
export function termBoxLayout(columns, widestWave) {
  const width = columnsOf(columns);
  if (width < BOX_MIN_W) return null;
  const perMax = Math.max(1, Math.floor((width + BOX_GAP) / (BOX_MIN_W + BOX_GAP)));
  // An empty model has no wave; one box per line keeps the width finite.
  const per = Math.max(1, Math.min(perMax, widestWave));
  return { per, boxWidth: Math.min(BOX_MAX_W, Math.floor((width - BOX_GAP * (per - 1)) / per)) };
}

/** Appends a span, merging it into the last one when tone and bold match; empty text is dropped. */
function push(row, text, tone, bold = false) {
  if (text.length === 0) return;
  const last = row.at(-1);
  if (last && last.tone === tone && (last.bold === true) === bold) {
    last.text += text;
    return;
  }
  row.push(bold ? { text, tone, bold: true } : { text, tone });
}

const pad = (text, cells) => text + " ".repeat(Math.max(0, cells - cellWidth(text)));

// Wave connector by the merged state of edges, first match wins: [state, arrowhead, tone].
const CONNECTOR = [
  ["flow", "▼", "run"],
  ["blocked", "▽", "bad"],
  ["wait", "▽", "dim"],
  ["done", "▼", "ok"],
];

const connectorOf = (states) => CONNECTOR.find(([state]) => states.has(state));

/**
 * A title in at most two lines of `cells` cells, broken at spaces; a word wider than a line is cut by cells.
 * @param {string} title
 * @param {number} cells
 */
function titleLines(title, cells) {
  // Each line remembers whether a space separated it from the next, so the cut tail can be rejoined.
  const lines = [];
  let current = "";
  const close = (spaced) => {
    lines.push({ text: current, spaced });
    current = "";
  };
  for (const word of String(title).split(/\s+/).filter((one) => one.length > 0)) {
    if (current.length > 0 && cellWidth(`${current} ${word}`) <= cells) {
      current += ` ${word}`;
      continue;
    }
    if (current.length > 0) close(true);
    for (const char of word) {
      if (cellWidth(current + char) > cells) close(false);
      current += char;
    }
  }
  if (current.length > 0) close(true);
  if (lines.length <= 2) return lines.map((line) => line.text);
  const rest = lines.slice(1).map((line, index, all) => line.text + (index < all.length - 1 && line.spaced ? " " : "")).join("");
  return [lines[0].text, truncateCells(rest, cells).replace(/\s+…$/, "…")];
}

/**
 * The rows of one card, `height` rows tall: blank content lines fill it above the bottom border.
 * The glyph and id sit in the top border and the parents (or role) in the bottom border.
 * @param {DagNode} node
 * @param {string[] | undefined} parents
 * @param {TextContext} ctx
 * @param {number} boxWidth
 * @param {number} height
 * @returns {TermSpan[][]}
 */
function boxRows(node, parents, ctx, boxWidth, height) {
  const inner = boxWidth - 4;
  const context = node.role === "context";
  const tone = context ? "dim" : STATE_TONE[node.state];
  const titles = node.task.title === node.id ? [cardLines(node, ctx).status] : titleLines(node.task.title, inner);
  const label = parents ? `← ${parents.join(", ")}` : roleLine(node.task, "·");
  const line = (text) => {
    const row = [];
    push(row, "│ ", tone);
    push(row, pad(truncateCells(text, inner), inner), tone);
    push(row, " │", tone);
    return row;
  };
  // A border with its label after "─ "; the label is cut so at least one "─" stays before the corner.
  const edge = (left, right, glyph, text, textTone, bold) => {
    const row = [];
    if (text.length === 0) {
      push(row, `${left}${"─".repeat(boxWidth - 2)}${right}`, tone);
      return row;
    }
    const prefix = glyph === "" ? "" : `${glyph} `;
    const cut = truncateCells(text, boxWidth - 6 - cellWidth(prefix));
    push(row, `${left}─ `, tone);
    push(row, prefix, tone);
    push(row, cut, textTone, bold);
    push(row, ` ${"─".repeat(boxWidth - 5 - cellWidth(prefix) - cellWidth(cut))}${right}`, tone);
    return row;
  };
  const rows = [edge("╭", "╮", STATE_GLYPH[node.state], node.id, tone, !context), ...titles.map(line)];
  while (rows.length < height - 1) rows.push(line(""));
  rows.push(edge("╰", "╯", "", label, "dim", false));
  return rows;
}

/**
 * The two connector rows above a line of a wave's cards: a bus joining the children and an arrowhead per child.
 * @param {number[]} centers child center columns
 * @param {number} graphWidth
 * @param {Array<[string, string, string]>} wave connector of every edge into the wave
 * @param {Array<[string, string, string]>[]} own connector of each child's incoming edges
 */
function connectorRows(centers, graphWidth, wave, own) {
  const bus = Array.from({ length: graphWidth }, () => " ");
  const first = centers[0];
  const last = centers.at(-1);
  if (centers.length === 1) bus[first] = "│";
  else {
    bus.fill("─", first, last + 1);
    for (const center of centers) bus[center] = "┬";
    bus[first] = "╭";
    bus[last] = "╮";
    const middle = Math.floor((graphWidth - 1) / 2);
    bus[middle] = bus[middle] === " " || bus[middle] === "─" ? "┴" : "┼";
  }
  const drop = Array.from({ length: graphWidth }, () => " ");
  const tones = Array.from({ length: graphWidth }, () => "plain");
  centers.forEach((center, index) => {
    const [, head, tone] = own[index] ?? wave;
    drop[center] = head;
    tones[center] = tone;
  });
  const join = (chars, toneAt) => {
    const row = [];
    chars.join("").trimEnd().split("").forEach((char, index) => push(row, char, char === " " ? "plain" : toneAt(index)));
    return row;
  };
  return [join(bus, () => wave[2]), join(drop, (index) => tones[index])];
}

/**
 * The graph as terminal rows: boxes per wave when one box fits, else the text rows of `textRows`.
 * @param {DagModel} model
 * @param {TextContext} ctx
 * @param {{ columns: number }} options
 * @returns {TermGraph}
 */
export function termGraph(model, ctx, options) {
  const columns = columnsOf(options.columns);
  const words = messages(ctx.locale);
  const nodesOf = (wave) => model.nodes.filter((node) => node.wave === wave.index);
  const layout = termBoxLayout(columns, Math.max(0, ...model.waves.map((wave) => nodesOf(wave).length)));
  if (layout === null) {
    return { mode: "list", rows: textRows(model, ctx, columns).map((row) => [{ ...row }]) };
  }
  /** @type {TermRow[]} */
  const rows = [];
  const line = (text, tone, bold = false) => {
    const row = [];
    push(row, truncateCells(text, columns), tone, bold);
    rows.push(row);
  };
  if (model.empty) line(words.empty[model.empty], "dim");

  const waveOf = new Map(model.nodes.map((node) => [node.id, node.wave]));
  const parentsOf = new Map();
  for (const edge of model.edges) parentsOf.set(edge.to, [...(parentsOf.get(edge.to) ?? []), edge.from]);
  // Short box lines and the connector sit in the middle of the widest line of boxes.
  const spanOf = (count) => count * layout.boxWidth + BOX_GAP * (count - 1);
  const graphWidth = spanOf(layout.per);

  model.waves.forEach((wave, order) => {
    const nodes = nodesOf(wave);
    line(waveHeader(wave, ctx.locale, nodes.length), "dim", true);
    const incoming = model.edges.filter((edge) => waveOf.get(edge.to) === wave.index);
    const connector = connectorOf(new Set(incoming.map((edge) => edge.state)));
    for (let start = 0; start < nodes.length; start += layout.per) {
      const group = nodes.slice(start, start + layout.per);
      const indent = Math.floor((graphWidth - spanOf(group.length)) / 2);
      if (order > 0 && connector !== undefined) {
        const centers = group.map((_, column) => indent + column * (layout.boxWidth + BOX_GAP) + Math.floor(layout.boxWidth / 2));
        const own = group.map((node) => connectorOf(new Set(incoming.filter((edge) => edge.to === node.id).map((edge) => edge.state))));
        rows.push(...connectorRows(centers, graphWidth, connector, own));
      }
      const height = 2 + Math.max(1, ...group.map((node) => (node.task.title === node.id ? 1 : titleLines(node.task.title, layout.boxWidth - 4).length)));
      const boxes = group.map((node) => boxRows(node, parentsOf.get(node.id), ctx, layout.boxWidth, height));
      for (let index = 0; index < height; index += 1) {
        const row = [];
        push(row, " ".repeat(indent), "plain");
        boxes.forEach((box, column) => {
          if (column > 0) push(row, " ".repeat(BOX_GAP), "plain");
          for (const span of box[index]) push(row, span.text, span.tone, span.bold === true);
        });
        rows.push(row);
      }
    }
  });
  if (model.hiddenAfter > 0) line(words.hiddenAfter(model.hiddenAfter), "dim");
  return { mode: "boxes", rows };
}
