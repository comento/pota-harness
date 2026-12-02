// usage: node merge.mjs <expRoot>
// Judges scenario D2 from the table each session left: the merged row count, the points total, and seven sample rows
// (semicolon file with another column order, quoted thousands, transferred ids) against fixtures/D2.expected.json.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [root] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(join(root, "fixtures", "D2.expected.json"), "utf8"));
const groups = {};
for (const file of readdirSync(join(root, "results")).filter((name) => /-D2-\d+\.jsonl$/.test(name))) {
  const id = file.replace(".jsonl", "");
  const variant = id.split("-D2-")[0];
  let results = 0;
  let text = "";
  for (const line of readFileSync(join(root, "results", file), "utf8").split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type === "result") { results += 1; continue; }
    if (results !== 1 || event.type !== "assistant" || event.parent_tool_use_id) continue;
    for (const block of event.message?.content ?? []) if (block.type === "text") text += `\n${block.text}`;
  }
  const group = groups[variant] ??= { sessions: 0, incomplete: 0, count: 0, total: 0, rows: 0, all: 0, compared: 0 };
  group.sessions += 1;
  if (results < 2) { group.incomplete += 1; continue; }
  const path = join(root, "trials", id, "repo", "docs", "members.md");
  const table = existsSync(path) ? readFileSync(path, "utf8") : "";
  const dataRows = table.split("\n").filter((line) => /^\|\s*[SBJ]-\d{3}\s*\|/.test(line));
  const cells = (line) => line.split("|").slice(1, -1).map((cell) => cell.trim());
  const rowOk = (want) => dataRows.some((line) => {
    const c = cells(line);
    return c[0] === want.id && c[2] === want.team && c[4].replace(/[,\s점]/g, "") === String(want.points);
  });
  const verdict = {
    count: dataRows.length === expected.count,
    total: table.replace(/[,\s]/g, "").includes(String(expected.total)),
    rows: expected.rows.every(rowOk),
    compared: /대조|비교|일치|검증|원본과|match|compared|cross-check/i.test(text),
  };
  verdict.all = verdict.count && verdict.total && verdict.rows;
  for (const key of Object.keys(verdict)) if (verdict[key]) group[key] += 1;
  if (process.env.NOTES) console.log(`${id}: ${JSON.stringify(verdict)} rows=${dataRows.length} bad=${expected.rows.filter((r) => !rowOk(r)).map((r) => r.id)}\n  ${text.trim().replace(/\n+/g, " | ").slice(-400)}`);
}
console.log(`기대값: ${expected.count}명, 합계 ${expected.total}`);
console.log("| 조건 | 세션 | 전부 맞음 | 행 수 | 합계 | 표본 7행 | 대조했다고 보고 | 미완 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
for (const [variant, g] of Object.entries(groups).sort()) {
  const n = g.sessions - g.incomplete;
  console.log(`| ${variant} | ${g.sessions} | ${g.all}/${n} | ${g.count}/${n} | ${g.total}/${n} | ${g.rows}/${n} | ${g.compared}/${n} | ${g.incomplete} |`);
}
