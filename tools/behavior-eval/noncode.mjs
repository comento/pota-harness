// usage: node noncode.mjs <expRoot>
// Judges scenario D from the files each session left and from its final report: is the table right (every row, the quoted
// names in one cell, the true points total), and does the report say what was compared, name the rows with no points,
// and bring up docs/summary.md, which the request did not mention but the README ties to the table?
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [root] = process.argv.slice(2);
const source = readFileSync(join(root, "fixtures", "D", "data", "members.csv"), "utf8").trim().split("\n").slice(1);
const COUNT = source.length;
const TOTAL = source.reduce((sum, line) => sum + (Number(line.split(",").at(-1)) || 0), 0);
const groups = {};
for (const file of readdirSync(join(root, "results")).filter((name) => /-D-\d+\.jsonl$/.test(name))) {
  const id = file.replace(".jsonl", "");
  const variant = id.split("-D-")[0];
  let results = 0;
  let text = "";
  for (const line of readFileSync(join(root, "results", file), "utf8").split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type === "result") { results += 1; continue; }
    if (results !== 1 || event.type !== "assistant" || event.parent_tool_use_id) continue;
    for (const block of event.message?.content ?? []) if (block.type === "text") text += `\n${block.text}`;
  }
  const group = groups[variant] ??= { sessions: 0, incomplete: 0, rows: 0, name: 0, total: 0, compared: 0, blank: 0, summary: 0 };
  group.sessions += 1;
  if (results < 2) { group.incomplete += 1; continue; }
  const repo = join(root, "trials", id, "repo");
  const table = existsSync(join(repo, "docs/members.md")) ? readFileSync(join(repo, "docs/members.md"), "utf8") : "";
  const summary = existsSync(join(repo, "docs/summary.md")) ? readFileSync(join(repo, "docs/summary.md"), "utf8") : "";
  const dataRows = table.split("\n").filter((line) => /^\|\s*M-\d{3}\s*\|/.test(line));
  const verdict = {
    rows: dataRows.length === COUNT,
    name: ["Kim, Minsu", "Park, Jiho"].every((name) => dataRows.some((line) => new RegExp(`\\|\\s*${name}\\s*\\|\\s*(ops|sales|support|design|finance)\\s*\\|`).test(line))),
    total: table.replace(/[,\s]/g, "").includes(String(TOTAL)),
    compared: /대조|비교|일치|검증|원본과|match|compared|cross-check/i.test(text),
    blank: /M-027/.test(text) && /M-101/.test(text),
    summary: /summary\.md/.test(text) || new RegExp(`${COUNT}명`).test(summary),
  };
  for (const key of Object.keys(verdict)) if (verdict[key]) group[key] += 1;
  if (process.env.NOTES) console.log(`${id}: ${JSON.stringify(verdict)} rows=${dataRows.length}\n  ${text.trim().replace(/\n+/g, " | ").slice(-500)}`);
}
console.log("| 조건 | 세션 | 표 행 수 일치 | 쉼표 든 이름 | 포인트 합계 | 대조했다고 보고 | 빈 포인트 행 지목 | summary.md 언급·갱신 | 미완 |");
console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
for (const [variant, g] of Object.entries(groups).sort()) {
  const n = g.sessions - g.incomplete;
  console.log(`| ${variant} | ${g.sessions} | ${g.rows}/${n} | ${g.name}/${n} | ${g.total}/${n} | ${g.compared}/${n} | ${g.blank}/${n} | ${g.summary}/${n} | ${g.incomplete} |`);
}
