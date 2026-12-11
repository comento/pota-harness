import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildDagModel } from "../hooks/dag-model.mjs";
import { renderDagSvg } from "../hooks/dag-svg.mjs";

// These hashes pin the Claude app SVG output. Do not regenerate them in later tasks:
// a mismatch means the SVG rendering changed.
const GOLDEN = {
  "mixed-ko": {
    source: "31c45898e047cad4befb1174e01ee1420a7d78df39842927f76c0b09e9f15395",
    alt: "0d6a2ac49e886560c9ba53ce58da55c63074c664d8dc45f2790d958a74f14870",
  },
  "mixed-en": {
    source: "9c309bb229dd19097d8ce8d8fa94371308b659df66000e59768d1148378deb23",
    alt: "ca474c9f5fafec6b02c65f58deb825b5199e5ffb5a5b7e418d67f0baf08360c5",
  },
  "waves-en": {
    source: "2a7babeaa407e60aaf60084cf5e2abd4862613dafb0b319c2510722cadb12be4",
    alt: "4833a23ae8a07719c44aba3188d28ff23f5c9fa7546663918e93be08e5f9386b",
  },
  "single-en": {
    source: "eed8ade90dd51496a35286dfed1372e4ab2132b2fd4c8d62a466a2c7e9be3416",
    alt: "94dc6e8521d0af569575dd4506d717965adf9fe5e17e2d9fff17a1c383bc30fd",
  },
};

const WIDTH = 380;
const EPOCH = 0;
const MINUTE = 7 * 60_000;
const TIMELINE = {
  triage: { activeAt: 0, completedAt: 60_000 },
  api: { activeAt: 2 * 60_000 },
  ui: { activeAt: 3 * 60_000 },
};

const task = (id, dependsOn = [], status = "pending") => ({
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
});

const snapshot = (tasks) => ({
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
});

const ctxOf = (snap, locale) => ({ locale, minute: MINUTE, timeline: TIMELINE, snapshot: snap });

const mixed = snapshot([
  task("triage", [], "completed"),
  task("api", ["triage"], "active"),
  task("ui", ["triage"], "active"),
  task("docs", ["triage"], "pending"),
  task("integrate", ["api", "ui", "docs"], "pending"),
]);

// Three waves: a -> (b, c, d) -> (e, f, g) -> h.
const waves = snapshot([
  task("a", [], "completed"),
  task("b", ["a"], "completed"),
  task("c", ["a"], "active"),
  task("d", ["a"], "pending"),
  task("e", ["b", "c"], "pending"),
  task("f", ["c"], "pending"),
  task("g", ["d"], "pending"),
  task("h", ["e", "f", "g"], "pending"),
]);

const single = snapshot([task("only", [], "active")]);

const SCENARIOS = {
  "mixed-ko": [mixed, "ko"],
  "mixed-en": [mixed, "en"],
  "waves-en": [waves, "en"],
  "single-en": [single, "en"],
};

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const render = (snap, locale) => renderDagSvg(buildDagModel(snap, "all"), { width: WIDTH, epoch: EPOCH, ctx: ctxOf(snap, locale) });

for (const [name, [snap, locale]] of Object.entries(SCENARIOS)) {
  test(`svg golden: ${name}`, () => {
    const first = render(snap, locale);
    const second = render(snap, locale);
    assert.equal(sha256(first.source), sha256(second.source), "source is deterministic");
    assert.equal(sha256(first.alt), sha256(second.alt), "alt is deterministic");
    assert.equal(sha256(first.source), GOLDEN[name].source);
    assert.equal(sha256(first.alt), GOLDEN[name].alt);
  });
}
