#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DEFAULT_TIMEOUT_MS,
  commandOk,
  execute,
  inspectCommand,
  localExecutableAvailable,
  run,
} from "./pota-toolcheck-runtime.mjs";
import { buildRequirements, collectEntries, detectStacks } from "./pota-toolcheck-detect.mjs";

export {
  commandCandidates,
  commandOk,
  DEFAULT_TIMEOUT_MS,
  inspectCommand,
  isWithin,
  localExecutableAvailable,
  run,
  shouldUseShell,
  systemCommandCandidates,
} from "./pota-toolcheck-runtime.mjs";
export {
  addJvmBuildToolRequirements,
  addJvmRequirements,
  buildRequirements,
  collectEntries,
  composerInstall,
  detectStacks,
  installDev,
  jdtlsInstall,
  packageManager,
  packageManagerSource,
  pushUnique,
  pythonInstall,
  req,
  unsafeReq,
} from "./pota-toolcheck-detect.mjs";

const version = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const NO_INSTALLER_REASON = "no pinned installer is defined for this tool; install it through the platform toolchain";
const usage = "Usage: pota toolcheck [--root PATH] [--json] [--install --yes]";

if (isCliEntry()) {
  const args = process.argv.slice(2);
  try {
    const options = parseCliArgs(args);
    if (options.action === "help") {
      console.log(usage);
    } else if (options.action === "version") {
      console.log(`pota ${version}`);
    } else {
      const report = await createReport(options);
      if (options.json) console.log(JSON.stringify(report, null, 2));
      else printReport(report);
      if (report.install.refused || report.results.some((result) => !result.ok)) process.exitCode = 1;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (args.includes("--json")) {
      console.log(JSON.stringify({ schemaVersion: 1, error: { code: "CLI_USAGE", message } }, null, 2));
    } else {
      console.error(`Pota toolcheck error: ${message}`);
    }
    process.exitCode = 2;
  }
}

export function parseCliArgs(args, cwd = process.cwd()) {
  let root = cwd;
  let install = false;
  let yes = false;
  let json = false;
  let action = "check";
  const provided = new Set();

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (["--help", "--version", "--install", "--yes", "--json"].includes(argument)) {
      if (provided.has(argument)) throw new Error(`${argument} may only be provided once`);
      provided.add(argument);
      if (argument === "--help") action = "help";
      else if (argument === "--version") action = "version";
      else if (argument === "--install") install = true;
      else if (argument === "--yes") yes = true;
      else json = true;
    } else if (argument === "--root" || argument.startsWith("--root=")) {
      if (provided.has("--root")) throw new Error("--root may only be provided once");
      provided.add("--root");
      const value = argument === "--root" ? args[index + 1] : argument.slice("--root=".length);
      if (!value || value.startsWith("--")) throw new Error("--root requires a path");
      root = value;
      if (argument === "--root") index += 1;
    } else {
      throw new Error(`unknown option: ${argument}`);
    }
  }

  if (provided.has("--help") && provided.has("--version")) {
    throw new Error("--help and --version cannot be used together");
  }
  return { root: resolve(cwd, root), install, yes, json, action };
}

export async function createReport({
  root = process.cwd(),
  install = false,
  yes = false,
  runner = run,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  localChecker = localExecutableAvailable,
  platform = process.platform,
} = {}) {
  const resolvedRoot = resolve(root);
  const entries = await collectEntries(resolvedRoot);
  const detected = detectStacks(entries);
  const requirements = buildRequirements(detected, entries, commandOk, platform);
  const results = [];
  const installRefused = install && !yes;

  for (const requirement of requirements) {
    let check = inspectCommand(requirement, {
      root: resolvedRoot,
      runner,
      timeoutMs,
      localChecker,
      platform,
    });
    let satisfiedBy = null;
    for (const alternative of check.ok ? [] : requirement.alternatives) {
      const found = inspectCommand({ ...requirement, name: alternative, command: alternative }, { root: resolvedRoot, runner, timeoutMs, localChecker, platform });
      if (!found.ok) continue;
      check = found;
      satisfiedBy = alternative;
      break;
    }
    let installed = false;
    let installDiagnostic = null;
    let installRefusal = null;

    if (!check.ok && install) {
      if (!yes) {
        installRefusal = "explicit-confirmation-required";
      } else if (!requirement.install) {
        installRefusal = "installer-unavailable";
      } else {
        installDiagnostic = execute(requirement.install.command, requirement.install.args, {
          root: resolvedRoot,
          runner,
          timeoutMs,
        });
        installed = installDiagnostic.status === 0;
        if (installed) {
          check = inspectCommand(requirement, {
            root: resolvedRoot,
            runner,
            timeoutMs,
            localChecker,
            platform,
          });
        }
      }
    }

    results.push({
      name: requirement.name,
      reason: requirement.reason,
      stacks: detected.filter((stack) => buildRequirements([stack], entries, commandOk, platform).some(({ name }) => name === requirement.name)),
      ok: check.ok,
      satisfiedBy,
      availability: check.availability,
      source: check.source,
      candidate: check.candidate,
      check: check.diagnostic,
      installed,
      installCommand: requirement.install ? formatCommand(requirement.install) : null,
      installStatus: installDiagnostic?.status ?? null,
      install: {
        available: Boolean(requirement.install),
        unavailableReason: requirement.install ? null : requirement.installUnavailableReason ?? NO_INSTALLER_REASON,
        suggestedCommand: !check.ok && requirement.suggestedInstall ? formatCommand(requirement.suggestedInstall) : null,
        requested: install,
        attempted: Boolean(installDiagnostic),
        refusal: installRefusal,
        diagnostic: installDiagnostic,
      },
    });
  }

  return {
    schemaVersion: 1,
    root: resolvedRoot,
    timeoutMs,
    detected,
    install: {
      requested: install,
      confirmed: install && yes,
      refused: installRefused,
      refusalReason: installRefused ? "--install requires the additional --yes confirmation flag" : null,
    },
    results,
  };
}

function printReport(report) {
  for (const line of formatReport(report)) console.log(line);
}

export function formatReport(report) {
  const lines = [
    `Pota toolcheck: ${report.root}`,
    `Detected stacks: ${report.detected.length > 0 ? report.detected.join(", ") : "none"}`,
  ];
  if (report.install.refused) lines.push(`INSTALL REFUSED - ${report.install.refusalReason}`);
  for (const result of report.results) {
    const prefix = result.ok ? result.availability === "discovered" ? "DISCOVERED" : "OK" : "MISSING";
    const installedText = result.installed ? " installed" : "";
    lines.push(`${prefix}${installedText} ${result.name} - ${result.reason}${result.satisfiedBy ? ` (${result.satisfiedBy} does this here)` : ""}`);
    if (result.check?.timedOut) lines.push(`  check timed out after ${result.check.durationMs}ms`);
    if (result.ok) continue;
    if (result.install.unavailableReason) lines.push(`  install unavailable: ${result.install.unavailableReason}`);
    else if (result.installCommand) lines.push(`  install: ${result.installCommand}`);
    if (result.install.suggestedCommand) {
      lines.push(`  suggested command (manual, unpinned; toolcheck never runs it): ${result.install.suggestedCommand}`);
    }
  }
  const missing = report.results.filter((result) => !result.ok);
  if (missing.length > 0) {
    const byStack = new Map();
    for (const result of missing) {
      const stack = result.stacks.join("/");
      byStack.set(stack, [...(byStack.get(stack) ?? []), result.name]);
    }
    const listed = [...byStack].map(([stack, names]) => `${stack}: ${names.join(", ")}`).join("; ");
    lines.push(`Missing tools: ${missing.length} (${listed}). For each language whose files this work edits, ask the user once whether to install its tools, showing each command or unavailable reason above; record a blocker if declined or if no user can be asked. Do not ask about the other languages; name their missing tools in one line of the final report.`);
  }
  return lines;
}

function formatCommand(command) {
  return [command.command, ...command.args].join(" ");
}

function isCliEntry() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}
