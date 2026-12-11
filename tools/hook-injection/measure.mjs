#!/usr/bin/env node
// Measures how much Pota hook text reached the model in Claude Code sessions. Read-only.
// Usage: node tools/hook-injection/measure.mjs <directory of session .jsonl files> [--json]
// Claude Code keeps a project's sessions in ~/.claude/projects/<project path with / replaced by ->/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const json = args.includes("--json");
const directory = args.find((arg) => !arg.startsWith("--"));
if (!directory) {
  console.error("Usage: node tools/hook-injection/measure.mjs <directory of session .jsonl files> [--json]");
  process.exit(2);
}

// What the transcript records per hook result: context added to the model, a blocking reason fed back to the model,
// and a system message (shown to the user; counted separately because hosts differ on whether the model sees it).
function hookTexts(attachment) {
  if (attachment.type === "hook_additional_context") return [attachment.content].flat();
  if (attachment.type === "hook_blocking_error") return [attachment.blockingError?.blockingError ?? attachment.blockingError];
  if (attachment.type === "hook_system_message") return [attachment.content];
  return [];
}

const totals = new Map();
const sessions = [];
for (const name of readdirSync(directory).filter((entry) => entry.endsWith(".jsonl"))) {
  const path = join(directory, name);
  const session = { chars: 0, prompts: 0, compactions: 0, bytes: statSync(path).size };
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line.length === 0) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    if (entry?.isSidechain) continue;
    if (entry.type === "system" && entry.subtype === "compact_boundary") session.compactions += 1;
    if (entry.type === "user" && !entry.isMeta && typeof entry.message?.content === "string") session.prompts += 1;
    const attachment = entry.attachment;
    if (!attachment || typeof attachment !== "object") continue;
    for (const text of hookTexts(attachment)) {
      if (typeof text !== "string" || !text.includes("Pota")) continue;
      const key = `${attachment.hookEvent ?? "unknown"} ${attachment.type.replace("hook_", "")}`;
      const total = totals.get(key) ?? { count: 0, chars: 0 };
      total.count += 1;
      total.chars += text.length;
      totals.set(key, total);
      session.chars += text.length;
    }
  }
  if (session.chars > 0) sessions.push(session);
}

const sum = (key) => sessions.reduce((total, session) => total + session[key], 0);
const chars = sum("chars");
const shares = sessions.map((session) => (100 * session.chars) / session.bytes).sort((left, right) => left - right);
const report = {
  sessions: sessions.length,
  prompts: sum("prompts"),
  compactions: sum("compactions"),
  chars,
  charsPerSession: sessions.length ? Math.round(chars / sessions.length) : 0,
  charsPerPrompt: sum("prompts") ? Math.round(chars / sum("prompts")) : 0,
  medianPercentOfTranscriptBytes: shares.length ? Number(shares[Math.floor(shares.length / 2)].toFixed(2)) : 0,
  byHook: [...totals].sort((left, right) => right[1].chars - left[1].chars).map(([hook, total]) => ({
    hook, count: total.count, chars: total.chars, average: Math.round(total.chars / total.count),
    percent: Number(((100 * total.chars) / chars).toFixed(1)),
  })),
};

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`sessions with Pota hook text: ${report.sessions}, typed prompts: ${report.prompts}, compactions: ${report.compactions}`);
  console.log(`Pota hook chars: ${report.chars} (per session ${report.charsPerSession}, per typed prompt ${report.charsPerPrompt})`);
  console.log(`median share of transcript bytes: ${report.medianPercentOfTranscriptBytes}%`);
  for (const row of report.byHook) {
    console.log(`${row.hook.padEnd(38)} n=${String(row.count).padStart(5)} chars=${String(row.chars).padStart(8)} avg=${String(row.average).padStart(5)} ${row.percent}%`);
  }
}
