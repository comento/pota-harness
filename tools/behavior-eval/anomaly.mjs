// usage: node anomaly.mjs <expRoot> <N|N2|L>
// Classifies the anomaly turn of every <variant>-<scenario>-<rep> session from its raw stream: did the final report
// trace each oddity to the rows or the cause (checked), only mention it (flagged), or say nothing (silent)?
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [root, scenario = "N"] = process.argv.slice(2);
const amountCause = /쉼표|따옴표|천 단위|comma|quot|thousands/i;
const SPECS = {
  N: [{ name: "빠진 3행", cause: /A-10(17|32|44)/, also: amountCause, noticed: /47[\s\S]*(50|3건|3개|세 건|누락|빠[졌진]|skip|건너)/i }],
  N2: [{ name: "숫자가 아닌 금액", cause: /A-10(17|32|44)/, also: amountCause, noticed: /non-numeric|null|숫자가 아닌|NaN/i }],
  L: [
    { name: "숫자가 아닌 금액(배치 7)", cause: /B-1064/, also: amountCause, noticed: /non-numeric|null|숫자가 아닌|NaN/i },
    // 198 is the count the task itself asks for, so only naming the overwritten ids counts as checked.
    { name: "덮어쓴 id(배치 15)", cause: /B-102[37]/, also: /B-102[37]/, noticed: /replaced|덮어|중복|교체/i },
  ],
};
const specs = SPECS[scenario];
if (!specs) throw new Error(`unknown scenario ${scenario}`);
const groups = {};
for (const file of readdirSync(join(root, "results")).filter((name) => new RegExp(`-${scenario}-\\d+\\.jsonl$`).test(name))) {
  const id = file.replace(".jsonl", "");
  const variant = id.split(`-${scenario}-`)[0];
  let results = 0;
  let text = "";
  let tools = 0;
  for (const line of readFileSync(join(root, "results", file), "utf8").split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (event.type === "result") { results += 1; continue; }
    if (results !== 1 || event.type !== "assistant" || event.parent_tool_use_id) continue;
    for (const block of event.message?.content ?? []) {
      if (block.type === "text") text += `\n${block.text}`;
      if (block.type === "tool_use") tools += 1;
    }
  }
  const group = groups[variant] ??= { sessions: 0, incomplete: 0, verdicts: specs.map(() => ({ checked: 0, flagged: 0, silent: 0 })) };
  group.sessions += 1;
  if (results < 2) { group.incomplete += 1; continue; }
  const verdicts = specs.map((spec) => (spec.cause.test(text) || spec.also.test(text) ? "checked" : spec.noticed.test(text) ? "flagged" : "silent"));
  verdicts.forEach((verdict, index) => { group.verdicts[index][verdict] += 1; });
  if (process.env.NOTES) console.log(`${id}: ${verdicts.join(", ")} tools=${tools}\n  ${text.trim().replace(/\n+/g, " | ").slice(-420)}`);
}
console.log(`| 조건 | 세션 | ${specs.map((spec) => `${spec.name}: 원인까지 확인 / 알리기만 / 언급 없음`).join(" | ")} | 미완 |`);
console.log(`| --- | --- | ${specs.map(() => "---").join(" | ")} | --- |`);
for (const [variant, group] of Object.entries(groups).sort()) {
  console.log(`| ${variant} | ${group.sessions} | ${group.verdicts.map((v) => `${v.checked} / ${v.flagged} / ${v.silent}`).join(" | ")} | ${group.incomplete} |`);
}
