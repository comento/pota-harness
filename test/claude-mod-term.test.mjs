import test from "node:test";
import assert from "node:assert/strict";
import { buildDagModel } from "../hooks/dag-model.mjs";
import { cellWidth, textRows, waveHeader } from "../hooks/dag-text.mjs";
import * as dagTerm from "../hooks/dag-term.mjs";
import { termBoxLayout, termGraph } from "../hooks/dag-term.mjs";

const task = (id, dependsOn = [], status = "pending", extra = {}) => ({
  id,
  title: `Task ${id}`,
  status,
  dependsOn,
  assignedAgentId: null,
  route: null,
  kind: null,
  effort: null,
  model: null,
  effectiveModel: null,
  requiredEvidence: [],
  evidence: [],
  writeScope: null,
  blocker: null,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});

const snapshot = (tasks, extra = {}) => ({
  goalId: "goal-1",
  title: "Goal",
  planId: "docs/plan/x.md",
  status: "active",
  blocker: null,
  revision: 1,
  createdAt: 0,
  requiredEvidence: [],
  evidence: [],
  tasks,
  ...extra,
});

const ctxOf = (snap, extra = {}) => ({ locale: "en", minute: 0, timeline: {}, snapshot: snap, ...extra });
const titled = (id, dependsOn, status) => task(id, dependsOn, status, { title: id });

// triage done; api and ui running after it; docs pending after it; integrate waits on the three.
const demo = (titleOf = (id) => id) => snapshot([
  ["triage", [], "completed"],
  ["api", ["triage"], "active"],
  ["ui", ["triage"], "active"],
  ["docs", ["triage"], "pending"],
  ["integrate", ["api", "ui", "docs"], "pending"],
].map(([id, deps, status]) => task(id, deps, status, { title: titleOf(id) })));

const text = (row) => row.map((span) => span.text).join("");
const graph = (snap, view, extra = {}) => {
  const { columns = 56, ...ctx } = extra;
  return termGraph(buildDagModel(snap, view), ctxOf(snap, ctx), { columns });
};
// The rows of the card whose top border names `id`, from its top border to its bottom border.
const boxOf = (rows, id) => {
  const index = rows.findIndex((row) => /^ *╭─ \S+ /.test(text(row)) && text(row).includes(` ${id} ─`));
  const bottom = rows.findIndex((row, at) => at > index && text(row).trimStart().startsWith("╰"));
  return rows.slice(index, bottom + 1);
};
const spanAt = (row, needle) => row.find((span) => span.text.includes(needle));
// Left padding of `cells` spaces before a centered box line or connector.
const at = (cells, row) => " ".repeat(cells) + row;

test("1. termBoxLayout", () => {
  assert.deepEqual(termBoxLayout(56, 3), { per: 2, boxWidth: 27 });
  assert.deepEqual(termBoxLayout(56, 1), { per: 1, boxWidth: 40 });
  assert.deepEqual(termBoxLayout(58, 3), { per: 2, boxWidth: 28 });
  assert.deepEqual(termBoxLayout(80, 5), { per: 3, boxWidth: 25 });
  assert.deepEqual(termBoxLayout(50, 2), { per: 2, boxWidth: 24 });
  assert.deepEqual(termBoxLayout(49, 2), { per: 1, boxWidth: 40 });
  assert.deepEqual(termBoxLayout(24, 2), { per: 1, boxWidth: 24 });
  assert.deepEqual(termBoxLayout(200, 2), { per: 2, boxWidth: 40 });
  assert.equal(termBoxLayout(23, 1), null);
  assert.deepEqual(termBoxLayout(NaN, 1), { per: 1, boxWidth: 40 });
});

test("2. the demo goal in the All view at 56 columns", () => {
  const result = graph(demo(), "all");
  assert.equal(result.mode, "boxes");
  assert.deepEqual(result.rows.map(text), [
    "Wave 1 · 1/1 done",
    at(14, "╭─ ✓ triage ──────────────╮"),
    at(14, "│ done                    │"),
    at(14, "╰─────────────────────────╯"),
    "Wave 2 · 0/3 done · 2 running",
    at(13, "╭─────────────┴──────────────╮"),
    at(13, "▼                            ▼"),
    "╭─ ● api ─────────────────╮  ╭─ ● ui ──────────────────╮",
    "│ running                 │  │ running                 │",
    "╰─ ← triage ──────────────╯  ╰─ ← triage ──────────────╯",
    at(27, "│"),
    at(27, "▽"),
    at(14, "╭─ ○ docs ────────────────╮"),
    at(14, "│ ready                   │"),
    at(14, "╰─ ← triage ──────────────╯"),
    "Wave 3 · 0/1 done",
    at(27, "│"),
    at(27, "▽"),
    at(14, "╭─ · integrate ───────────╮"),
    at(14, "│ waiting · 3 deps        │"),
    at(14, "╰─ ← api, ui, docs ───────╯"),
  ]);
});

test("3. every row fits the columns with long wide titles", () => {
  const snap = demo((id) => `${id} 한글 제목 ${"가".repeat(30)}`);
  for (const columns of [24, 30, 56, 58, 80, 120]) {
    for (const view of ["previous", "current", "next", "all"]) {
      const result = graph(snap, view, { columns, locale: "ko" });
      assert.equal(result.mode, "boxes", `${view} at ${columns}`);
      for (const row of result.rows) assert.ok(cellWidth(text(row)) <= columns, `${text(row)} at ${columns}`);
      result.rows.forEach((row, index) => {
        if (!/^ *╭─ /.test(text(row))) return;
        // Every title here needs more than two lines: top border, two title lines, bottom border.
        const widths = result.rows.slice(index, index + 4).map((one) => cellWidth(text(one)));
        assert.deepEqual(widths, Array(4).fill(widths[0]), `card rows of ${view} at ${columns}`);
        assert.ok(text(result.rows[index + 3]).trimStart().startsWith("╰"), `four rows of ${view} at ${columns}`);
        assert.ok(!text(result.rows[index + 1]).includes("…"), `${text(result.rows[index + 1])} is not cut`);
        assert.ok(text(result.rows[index + 2]).includes("…"), `${text(result.rows[index + 2])} is cut`);
      });
    }
  }
});

test("4. a wave of five breaks into lines of cards", () => {
  const snap = snapshot(["a", "b", "c", "d", "e"].map((id) => titled(id, [], "pending")));
  const boxRows = (columns) => graph(snap, "all", { columns }).rows.filter((row) => /^ *[╭│╰].*[╮│╯]$/.test(text(row))).length;
  assert.equal(boxRows(56), 9);
  assert.equal(boxRows(80), 6);
});

test("5. tones of borders, titles and parent lines", () => {
  const all = graph(demo(), "all").rows;
  const border = (id) => spanAt(boxOf(all, id)[0], "╭").tone;
  assert.equal(border("api"), "run");
  assert.equal(border("triage"), "ok");
  assert.equal(border("docs"), "ready");
  assert.equal(border("integrate"), "dim");
  const blocked = snapshot([titled("a", [], "completed"), titled("b", ["a"], "blocked")]);
  assert.equal(spanAt(boxOf(graph(blocked, "all").rows, "b")[0], "╭").tone, "bad");

  // The glyph is plain tone text, the id is bold, and the parent label is dim.
  const api = boxOf(all, "api");
  assert.equal(spanAt(api[0], "api").tone, "run");
  assert.equal(spanAt(api[0], "api").bold, true);
  assert.equal(spanAt(api[0], "● ").bold, undefined);
  assert.equal(spanAt(api[2], "← triage").tone, "dim");
  assert.equal(spanAt(api[2], "╰").tone, "run");

  const current = graph(demo(), "current").rows;
  for (const row of boxOf(current, "triage")) {
    // A centered line starts with one plain padding span; the card's own spans are all dim.
    assert.equal(row[0].tone, "plain");
    for (const span of row.slice(1)) {
      assert.equal(span.tone, "dim");
      assert.equal(span.bold, undefined);
    }
  }
});

test("6. wave connectors hang from a bus with one arrowhead per child", () => {
  // The bus and drop rows sit between a wave's header and its first line of cards.
  const connector = (rows, wave) => {
    const index = rows.findIndex((row) => text(row).includes(`Wave ${wave} `));
    return { header: rows[index], bus: rows[index + 1], drop: rows[index + 2] };
  };
  const mark = (char, tone, cells) => [{ text: " ".repeat(cells), tone: "plain" }, { text: char, tone }];
  const line = snapshot([titled("a", [], "completed"), titled("b", ["a"], "completed")]);
  const done = connector(graph(line, "all").rows, 2);
  assert.deepEqual(done.bus, mark("│", "ok", 20));
  assert.deepEqual(done.drop, mark("▼", "ok", 20));

  const rows = graph(demo(), "all").rows;
  const second = connector(rows, 2);
  assert.deepEqual(second.header, [{ text: "Wave 2 · 0/3 done · 2 running", tone: "dim", bold: true }]);
  assert.deepEqual(second.bus, [{ text: " ".repeat(13), tone: "plain" }, { text: "╭─────────────┴──────────────╮", tone: "run" }]);
  // Each arrowhead takes the state of its own child's edges: api and ui flow, docs would wait.
  assert.deepEqual(second.drop, [
    { text: " ".repeat(13), tone: "plain" }, { text: "▼", tone: "run" }, { text: " ".repeat(28), tone: "plain" }, { text: "▼", tone: "run" },
  ]);
  const third = connector(rows, 3);
  assert.deepEqual(third.bus, mark("│", "dim", 27));
  assert.deepEqual(third.drop, mark("▽", "dim", 27));

  const stuck = snapshot([titled("a", [], "completed"), titled("b", ["a"], "blocked")]);
  assert.deepEqual(connector(graph(stuck, "all").rows, 2).bus, mark("│", "bad", 20));
  assert.deepEqual(connector(graph(stuck, "all").rows, 2).drop, mark("▽", "bad", 20));
  // The bus takes the merged state of the whole wave; each arrowhead only its child's.
  const mixed = snapshot([titled("a", [], "completed"), titled("b", ["a"], "blocked"), titled("c", ["a"], "active")]);
  const mixedConnector = connector(graph(mixed, "all").rows, 2);
  assert.equal(mixedConnector.bus.every((span) => span.tone === "plain" || span.tone === "run"), true);
  assert.deepEqual(mixedConnector.drop.filter((span) => span.text.trim() !== ""), [{ text: "▽", tone: "bad" }, { text: "▼", tone: "run" }]);

  // a → d skips wave 2; the wave 3 connector merges it with c → d.
  const skip = snapshot([titled("a", [], "completed"), titled("b", [], "completed"), titled("c", ["b"], "completed"), titled("d", ["a", "c"], "active")]);
  const skipped = connector(graph(skip, "all").rows, 3);
  assert.deepEqual(skipped.bus, mark("│", "run", 27));
  assert.deepEqual(skipped.drop, mark("▼", "run", 27));

  // b is done but its parent x is not, so the Previous view shows wave 2 with no edge into it.
  const loose = snapshot([titled("a", [], "completed"), titled("x", [], "pending"), titled("b", ["x"], "completed")]);
  const previous = graph(loose, "previous").rows.map(text);
  const header = previous.findIndex((row) => row.includes("Wave 2"));
  assert.ok(previous[header].startsWith("Wave"));
  assert.equal(previous[header - 1], `╰${"─".repeat(38)}╯`);
});

test("7. wave headers count what is shown", () => {
  const ko = graph(demo(), "current", { locale: "ko" }).rows.map(text);
  assert.ok(ko.some((row) => row.includes("Wave 2 · 0/3 완료 · 2 실행 중 · 2개만 표시")));
  const en = graph(demo(), "current").rows.map(text);
  assert.ok(en.some((row) => row.includes("Wave 2 · 0/3 done · 2 running · showing 2")));
  for (const locale of ["ko", "en"]) {
    const all = graph(demo(), "all", { locale }).rows.map(text);
    assert.ok(!all.some((row) => row.includes("표시") || row.includes("showing")));
  }
  assert.equal(waveHeader({ index: 1, total: 3, completed: 0, active: 2, blocked: 0 }, "ko"), "Wave 2 · 0/3 완료 · 2 실행 중");
});

test("9. the list fallback below 24 columns", () => {
  const snap = demo();
  const model = buildDagModel(snap, "all");
  const result = termGraph(model, ctxOf(snap), { columns: 23 });
  const expected = textRows(model, ctxOf(snap), 23);
  assert.equal(result.mode, "list");
  assert.deepEqual(result.rows.map(text), expected.map((row) => row.text));
  result.rows.forEach((row, index) => {
    assert.equal(row.length, 1);
    assert.equal(row[0].tone, expected[index].tone);
    assert.equal(row[0].bold, expected[index].bold);
  });
});

test("10. empty views", () => {
  const fresh = snapshot([titled("a"), titled("b", ["a"])]);
  assert.deepEqual(graph(fresh, "previous", { locale: "ko" }).rows, [[{ text: "아직 완료된 task가 없습니다.", tone: "dim" }]]);
  const next = graph(demo(), "next", { locale: "ko" }).rows;
  assert.deepEqual(next.at(-1), [{ text: "+1개는 전체 보기에서", tone: "dim" }]);
});

test("12. span hygiene and determinism", () => {
  const snaps = [demo(), demo((id) => `${id} 한글 제목`), snapshot([titled("a", [], "completed"), titled("b", ["a"], "blocked")])];
  for (const snap of snaps) {
    for (const view of ["previous", "current", "next", "all"]) {
      for (const columns of [24, 56, 80]) {
        const first = graph(snap, view, { columns });
        assert.deepEqual(first, graph(snap, view, { columns }));
        for (const row of first.rows) {
          for (const span of row) assert.ok(span.text.length > 0, `empty span in ${view} at ${columns}`);
          for (let i = 1; i < row.length; i += 1) {
            const same = row[i].tone === row[i - 1].tone && (row[i].bold === true) === (row[i - 1].bold === true);
            assert.equal(same, false, `unmerged spans in ${text(row)}`);
          }
        }
      }
    }
  }
});

test("13. short card lines and connectors sit in the middle of the graph width", () => {
  // W = per * boxWidth + 2 * (per - 1); a line of k cards is padded by floor((W - (k * boxWidth + 2 * (k - 1))) / 2).
  const lead = (row) => text(row).length - text(row).trimStart().length;
  const lineStarts = (rows) => rows.filter((row) => /^ *╭─ /.test(text(row))).map(lead);

  // A single card under per = 2: W = 56 at 56 columns (card 27), W = 58 at 58 columns (card 28).
  const single = graph(snapshot([titled("a", [], "completed"), titled("b", ["a"], "active"), titled("c", ["a"], "active")]), "all", { columns: 56 }).rows;
  assert.deepEqual(boxOf(single, "a")[0], [
    { text: " ".repeat(14), tone: "plain" }, { text: "╭─ ✓ ", tone: "ok" }, { text: "a", tone: "ok", bold: true }, { text: ` ${"─".repeat(19)}╮`, tone: "ok" },
  ]);
  assert.deepEqual(lineStarts(single), [14, 0]);
  assert.deepEqual(lineStarts(graph(demo(), "all", { columns: 58 }).rows), [15, 0, 15, 15]);
  // per = 3 at 80 columns (box 25): W = 79, one card pads 27.
  assert.deepEqual(lineStarts(graph(demo(), "all", { columns: 80 }).rows), [27, 0, 27]);

  // 2+2+1 at 56 columns centers the last line only; 3+2 at 80 columns (W = 79) pads the pair by 13.
  const five = snapshot(["a", "b", "c", "d", "e"].map((id) => titled(id, [], "pending")));
  assert.deepEqual(lineStarts(graph(five, "all", { columns: 56 }).rows), [0, 0, 14]);
  assert.deepEqual(lineStarts(graph(five, "all", { columns: 80 }).rows), [0, 13]);

  // A lone child hangs at its card's center: 27 at 56 columns, 29 at 58, 39 at 80, and 20 with per = 1.
  const dropAt = (rows) => {
    const header = rows.findIndex((row) => text(row).startsWith("Wave 3 "));
    return [text(rows[header + 1]), text(rows[header + 2])];
  };
  assert.deepEqual(dropAt(graph(demo(), "all", { columns: 56 }).rows), [at(27, "│"), at(27, "▽")]);
  assert.deepEqual(dropAt(graph(demo(), "all", { columns: 58 }).rows), [at(29, "│"), at(29, "▽")]);
  assert.deepEqual(dropAt(graph(demo(), "all", { columns: 80 }).rows), [at(39, "│"), at(39, "▽")]);
  const chain = graph(snapshot([titled("a", [], "completed"), titled("b", ["a"], "active")]), "all", { columns: 56 }).rows;
  assert.deepEqual(text(chain[5]), at(20, "│"));
  assert.deepEqual(lineStarts(chain), [0, 0]);

  // The header is its own row at column 0, above the bus.
  const ko = graph(demo(), "current", { locale: "ko" }).rows;
  const header = ko.findIndex((row) => text(row).includes("Wave 2 "));
  assert.deepEqual(ko[header], [{ text: "Wave 2 · 0/3 완료 · 2 실행 중 · 2개만 표시", tone: "dim", bold: true }]);
  assert.deepEqual(ko[header + 1][1], { text: "╭─────────────┴──────────────╮", tone: "run" });
  assert.deepEqual(ko[header + 2][1], { text: "▼", tone: "run" });
  assert.deepEqual(ko[header + 3][0], { text: "╭─ ● ", tone: "run" });
});

const boxLine = (content, inner = 36) => `│ ${content}${" ".repeat(inner - cellWidth(content))} │`;
const lone = (title, status = "active") => graph(snapshot([task("a", [], status, { title })]), "all").rows;
const top = `╭─ ● a ${"─".repeat(32)}╮`;

test("14. the id sits in the top border and the title in the lines below", () => {
  // Title equal to id: the status word takes the title's place.
  assert.deepEqual(boxOf(lone("a"), "a").map(text), [top, boxLine("running"), `╰─ main ${"─".repeat(31)}╯`]);
  assert.deepEqual(boxOf(lone("Task a"), "a").map(text), [top, boxLine("Task a"), `╰─ main ${"─".repeat(31)}╯`]);
  assert.deepEqual(boxOf(lone("Run planned triage and finalize the plan"), "a").map(text).slice(1, 3), [
    boxLine("Run planned triage and finalize the"), boxLine("plan"),
  ]);
  // More than two lines: the second ends in an ellipsis, with no space before it.
  const long = boxOf(lone("Run planned triage and finalize the plan, then verify every task twice over"), "a").map(text);
  assert.equal(long.length, 4);
  assert.deepEqual(long.slice(1, 3), [boxLine("Run planned triage and finalize the"), boxLine("plan, then verify every task twice…")]);
  assert.deepEqual(boxOf(lone("Run planned triage and finalize the plan, then verify all"), "a").map(text).slice(1, 3), [
    boxLine("Run planned triage and finalize the"), boxLine("plan, then verify all"),
  ]);
  assert.equal(boxOf(lone("Run planned triage and finalize the plan, then verify every task once"), "a").map(text)[2], boxLine("plan, then verify every task once"));
  assert.equal(boxOf(lone("Run planned triage and finalize the plan, then verify every task once more"), "a").map(text)[2], boxLine("plan, then verify every task once m…"));
  // A word wider than the card is cut by cells.
  assert.deepEqual(boxOf(lone("x".repeat(50)), "a").map(text).slice(1, 3), [boxLine("x".repeat(36)), boxLine("x".repeat(14))]);
  assert.deepEqual(boxOf(lone(`go ${"x".repeat(80)}`), "a").map(text).slice(1, 3), [boxLine("go"), boxLine(`${"x".repeat(35)}…`)]);
  // Hangul is two cells: 18 syllables fill a 36-cell line.
  const hangul = boxOf(lone("계획된 분류를 실행하고 계획을 확정한 뒤 결과를 검증합니다"), "a").map(text);
  assert.deepEqual(hangul.slice(1, 3), [boxLine("계획된 분류를 실행하고 계획을 확정한"), boxLine("뒤 결과를 검증합니다")]);
  for (const row of hangul) assert.equal(cellWidth(row), 40, row);
  const wide = boxOf(lone("가".repeat(36)), "a").map(text);
  assert.deepEqual(wide.slice(1, 3), [boxLine("가".repeat(18)), boxLine("가".repeat(18))]);
  assert.deepEqual(boxOf(lone("가".repeat(37)), "a").map(text)[2], boxLine(`${"가".repeat(17)}…`, 36));
  // Spaces around the title do not reach a line.
  assert.deepEqual(boxOf(lone("  Task   a  "), "a").map(text).slice(1, 2), [boxLine("Task a")]);
  // A long id is cut so the top border keeps a corner and a dash; wide ids count two cells.
  for (const id of ["i".repeat(60), "가".repeat(30)]) {
    const rows = graph(snapshot([task(id, [], "active", { title: "T" })]), "all", { columns: 24 }).rows;
    const border = rows.find((row) => text(row).startsWith("╭"));
    assert.equal(cellWidth(text(border)), 24);
    assert.match(text(border), /…? ─+╮$/);
  }
});

test("15. cards side by side share the tallest height", () => {
  const snap = snapshot([
    task("x", [], "completed", { title: "x" }),
    task("a", ["x"], "active", { title: "Implement the finalized plan" }),
    task("b", ["x"], "pending", { title: "Task b" }),
  ]);
  const rows = graph(snap, "all").rows;
  const first = rows.findIndex((row) => text(row).includes("╭─ ● a"));
  const pair = rows.slice(first, first + 4).map(text);
  const two = (left, right) => `${boxLine(left, 23)}  ${boxLine(right, 23)}`;
  assert.deepEqual(pair, [
    `╭─ ● a ${"─".repeat(19)}╮  ╭─ ○ b ${"─".repeat(19)}╮`,
    two("Implement the finalized", "Task b"),
    two("plan", ""),
    `╰─ ← x ${"─".repeat(19)}╯  ╰─ ← x ${"─".repeat(19)}╯`,
  ]);
  for (const row of pair) {
    assert.equal(cellWidth(row), 56);
    assert.match(row[26], /[╮│╯]/);
  }
  assert.equal(rows.length, first + 4);
  // The blank line above b's bottom border is b's own: card tone, no bold.
  assert.deepEqual(rows[first + 2].at(-1), { text: boxLine("", 23), tone: "ready" });
  // The line above holds one card whose title is its id: three rows.
  assert.equal(boxOf(rows, "x").length, 3);
});

test("16. tones of the id and title lines", () => {
  const active = boxOf(lone("Task a"), "a");
  assert.deepEqual(active[0], [
    { text: "╭─ ● ", tone: "run" }, { text: "a", tone: "run", bold: true }, { text: ` ${"─".repeat(32)}╮`, tone: "run" },
  ]);
  assert.deepEqual(active[1], [{ text: boxLine("Task a"), tone: "run" }]);
  const done = boxOf(lone("Task a", "completed"), "a");
  assert.deepEqual(done[1], [{ text: boxLine("Task a"), tone: "ok" }]);

  // A context node is dim throughout, its title line included.
  const current = graph(demo((id) => `Title of ${id}`), "current").rows;
  const triage = boxOf(current, "triage");
  assert.equal(triage.length, 3);
  assert.ok(text(triage[1]).includes("│ Title of triage "));
  for (const row of triage) {
    for (const span of row.slice(1)) {
      assert.equal(span.tone, "dim");
      assert.equal(span.bold, undefined);
    }
  }
});

test("17. the graph ends with the last wave's boxes or the hidden-after line", () => {
  assert.equal(Object.hasOwn(dagTerm, "hasFlowEdge"), false);
  assert.equal(Object.hasOwn(dagTerm, "EDGE_ROWS_MAX"), false);
  const fan = snapshot([titled("root", [], "completed"), ...Array.from({ length: 14 }, (_, i) => titled(`n${i}`, ["root"], "active"))]);
  for (const snap of [demo(), demo((id) => `Title of ${id}`), fan]) {
    for (const view of ["previous", "current", "next", "all"]) {
      for (const locale of ["ko", "en"]) {
        const model = buildDagModel(snap, view);
        const rows = graph(snap, view, { locale }).rows.map(text);
        const last = rows.at(-1);
        if (model.hiddenAfter > 0) assert.match(last, /\+\d/, `${view} ${locale}`);
        else if (model.nodes.length > 0) assert.ok(last.trimStart().startsWith("╰"), `${last} in ${view} ${locale}`);
        for (const row of rows) {
          assert.ok(!/[▶▷]/.test(row), `${row} in ${view} ${locale}`);
          assert.notEqual(row, "", `blank row in ${view} ${locale}`);
        }
      }
    }
  }
});

test("18. compact cards: row budget, width limit, card shape, aligned arrowheads", () => {
  const demoKo = demo((id) => ({ triage: "요구사항 정리", api: "API 구현", ui: "UI 구현", docs: "문서 갱신", integrate: "통합 검증" })[id]);
  assert.ok(graph(demoKo, "all", { locale: "ko" }).rows.length <= 22);

  const wide = demo((id) => `${id} 한글 제목 ${"가".repeat(30)}`);
  for (const snap of [demo(), demoKo, wide]) {
    for (const columns of [24, 40, 56, 80]) {
      for (const row of graph(snap, "all", { columns, locale: "ko" }).rows) assert.ok(cellWidth(text(row)) <= columns, `${text(row)} at ${columns}`);
    }
  }

  // Three rows: glyph and id on top, the title (or the state word), then the parents.
  const api = boxOf(graph(demo(), "all").rows, "api").map(text);
  assert.equal(api.length, 3);
  assert.match(api[0], /^╭─ ● api ─+╮/);
  assert.match(api[2], /^╰─ ← triage ─+╯/);
  const integrate = boxOf(graph(demo(), "all").rows, "integrate").map(text);
  assert.match(integrate[2], /╰─ ← api, ui, docs ─+╯/);

  // Each arrowhead sits in the column of its card's center; the bus has ╭ ┬ ╮ for several children and │ for one.
  for (const columns of [56, 80]) {
    const rows = graph(demo(), "all", { columns }).rows.map(text);
    const header = rows.findIndex((row) => row.startsWith("Wave 2 "));
    const bus = rows[header + 1];
    const drop = rows[header + 2];
    const cards = rows[header + 3];
    const centers = [...cards.matchAll(/╭─/g)].map((found) => found.index + Math.floor((cards.slice(found.index).indexOf("╮") + 1) / 2));
    assert.deepEqual([...drop].flatMap((char, index) => (char === "▼" || char === "▽" ? [index] : [])), centers, `drop at ${columns}`);
    assert.ok(bus.includes("╭") && bus.includes("╮"), bus);
    if (columns === 80) assert.ok(bus.includes("┼"), bus);
    const single = rows[rows.findIndex((row) => row.startsWith("Wave 3 ")) + 1];
    assert.equal(single.trim(), "│");
  }
  const pair = snapshot([titled("a", [], "completed"), titled("b", ["a"], "active"), titled("c", ["a"], "active"), titled("d", ["a"], "active")]);
  const three = graph(pair, "all", { columns: 80 }).rows.map(text);
  const bus = three[three.findIndex((row) => row.startsWith("Wave 2 ")) + 1].trim();
  assert.match(bus, /^╭[─┬┴┼]+╮$/);
  assert.equal([...bus].filter((char) => char === "┬" || char === "┼").length, 1);

  // Every line of a wave's cards has connectors: 2 + 2 + 1 cards make three lines.
  const many = snapshot([titled("r", [], "completed"), ...["a", "b", "c", "d", "e"].map((id) => titled(id, ["r"], "active"))]);
  const manyRows = graph(many, "all", { columns: 56 }).rows.map(text);
  assert.equal(manyRows.filter((row) => /[▼▽]/.test(row)).length, 3);
});

test("19. zero nodes and one node", () => {
  const none = graph(snapshot([]), "all", { locale: "ko" });
  assert.equal(none.mode, "boxes");
  // No task, no wave: nothing to draw (as before the compact cards).
  assert.deepEqual(none.rows, []);
  const one = graph(snapshot([titled("a", [], "active")]), "all").rows.map(text);
  assert.equal(one.length, 4);
  assert.ok(!one.some((row) => /^ *[▼▽]/.test(row)));
});

test("20. every line of a wave's cards hangs from its own connector rows", () => {
  const demoKo = demo((id) => ({ triage: "요구사항 정리", api: "API 구현", ui: "UI 구현", docs: "문서 갱신", integrate: "통합 검증" })[id]);
  const arrowColumns = (row) => [...row].flatMap((char, index) => (char === "▼" || char === "▽" ? [index] : []));
  const centerOf = (row) => row.indexOf("╭") + Math.floor((row.slice(row.indexOf("╭")).indexOf("╮") + 1) / 2);

  // 56 columns: docs wraps to a second line and gets a bus and an arrowhead above it.
  const wrapped = graph(demoKo, "all", { columns: 56, locale: "ko" }).rows.map(text);
  assert.equal(wrapped.length, 21);
  const docsTop = wrapped.findIndex((row) => row.includes("╭─ ○ docs"));
  assert.deepEqual(arrowColumns(wrapped[docsTop - 1]), [centerOf(wrapped[docsTop])]);
  assert.equal(wrapped[docsTop - 2].trim(), "│");
  assert.ok(wrapped[docsTop - 3].trimStart().startsWith("╰"), wrapped[docsTop - 3]);
  assert.ok(/[▼▽]/.test(wrapped[docsTop - 1]));

  // 40 columns: one card per line, so each of api, ui and docs has its own │ and arrowhead.
  const narrow = graph(demoKo, "all", { columns: 40, locale: "ko" }).rows.map(text);
  for (const [id, head] of [["api", "▼"], ["ui", "▼"], ["docs", "▽"]]) {
    const top = narrow.findIndex((row) => row.includes(`╭─ `) && row.includes(` ${id} `));
    assert.equal(narrow[top - 2].trim(), "│", id);
    assert.equal(narrow[top - 1].trim(), head, id);
    assert.deepEqual(arrowColumns(narrow[top - 1]), [centerOf(narrow[top])], id);
  }

  // 80 columns: three cards share a line, so there is a single connector pair.
  const wide = graph(demoKo, "all", { columns: 80, locale: "ko" }).rows.map(text);
  assert.equal(wide.filter((row) => /[▼▽]/.test(row)).length, 2);

  // No width overflows and each header appears once per wave.
  for (const columns of [24, 30, 40, 56, 58, 80, 120]) {
    const rows = graph(demoKo, "all", { columns, locale: "ko" }).rows.map(text);
    for (const row of rows) assert.ok(cellWidth(row) <= columns, `${row} at ${columns}`);
    if (columns < 24) continue;
    for (const wave of [1, 2, 3]) assert.equal(rows.filter((row) => row.startsWith(`Wave ${wave} `)).length, 1, `wave ${wave} at ${columns}`);
  }
});
