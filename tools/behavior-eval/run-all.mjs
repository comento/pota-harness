// usage: node run-all.mjs <expRoot> <concurrency> <model> <variant:scenario:rep>...
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [expRoot, concurrency, model, ...jobs] = process.argv.slice(2);
const runner = join(dirname(fileURLToPath(import.meta.url)), "run-session.mjs");
const queue = [...jobs];

function next() {
  const job = queue.shift();
  if (!job) return Promise.resolve();
  const [variant, scenario, rep] = job.split(":");
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [runner, expRoot, variant, scenario, rep, model], { stdio: "inherit" });
    child.on("exit", () => resolve(next()));
  });
}

await Promise.all(Array.from({ length: Number(concurrency) }, () => next()));
console.log("all done");
