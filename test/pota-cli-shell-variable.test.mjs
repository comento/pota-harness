import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

const cli = fileURLToPath(new URL("../scripts/pota.mjs", import.meta.url));

// The skill tells agents to keep only the path in a variable; run the documented text itself, in every shell present.
test("the documented Pota CLI variable form runs in bash and zsh", { skip: process.platform === "win32" }, async () => {
  const work = await readFile(new URL("../skills/pota-work/SKILL.md", import.meta.url), "utf8");
  const [, assign, call] = work.match(/`(P="<abs>\/scripts\/pota\.mjs")`, then `(node "\$P" goal) …`/) ?? [];
  assert.ok(assign && call, "pota-work documents the form");
  const script = `${assign.replace("<abs>/scripts/pota.mjs", () => cli)}\n${call} steer --help && ${call} replan --help`;
  let ran = 0;
  for (const [shell, flags] of [["bash", ["--norc", "-c"]], ["zsh", ["-fc"]]]) {
    const result = spawnSync(shell, [...flags, script], { encoding: "utf8" });
    if (result.error?.code === "ENOENT") continue;
    ran += 1;
    assert.equal(result.status, 0, `${shell}: ${result.stderr}`);
    assert.match(result.stdout, /goal steer[\s\S]*goal replan/);
  }
  assert.ok(ran > 0, "at least one shell ran");
});
