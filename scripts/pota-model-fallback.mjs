import { rmSync } from "node:fs";
import { join } from "node:path";
import { classifyModel, tierRank, validCeiling } from "./pota-model-tier.mjs";
import { potaHome } from "./pota-paths.mjs";
import { readJsonFile, writeJsonAtomic } from "./pota-safe-fs.mjs";

// A dispatch the host rejected because the model is out of quota or not available to the account lowers the
// delegation ceiling for a while, without touching the user's own setting (POTA_MODEL_CEILING or config.json).
export const MODEL_FALLBACK_FILE = "model-fallback.json";
export const DISPATCH_HOURS = 5;
// The gates keep accepting the lowered model for a week, so a record that expires mid-goal cannot turn an accepted
// design or review dispatch back into a gate failure.
export const GATE_DAYS = 7;
const MAX_HOURS = 24 * 7;
const NEXT_CEILING = { strongest: "stronger", stronger: "balanced" };
const REASON_LENGTH = 160;

// Usage and availability errors. Overload (529, "overloaded") is transient and is retried on the same model instead.
const UNAVAILABLE_ERROR = /usage[\s_-]*limit|rate[\s_-]*limit|account[\s_-]*limit|limit[\s_-]*(?:reached|exceeded)|(?:weekly|daily|5-hour|session)[\s_-]*limit|quota|billing|credit balance|(?:not|un)[\s_-]*available|does not have access|no access to (?:the )?model|not allowed to use|model[^.\n]{0,40}not (?:supported|enabled)|사용\s*한도|한도[를에]?\s*(?:초과|도달)|사용할 수 없/i;

export function isModelUnavailableError(text) {
  return typeof text === "string" && text.length > 0 && UNAVAILABLE_ERROR.test(text.slice(0, 4000));
}

// The tier one below the rejected model's tier, or null when the model is unknown or already at balanced or below.
export function fallbackCeilingFor(model, host = null) {
  const tier = classifyModel(model, host)?.tier ?? null;
  return tier ? NEXT_CEILING[tier] ?? null : null;
}

// { ceiling, unavailableModel, reason, recordedAt, until } while the record counts for the purpose, else null.
// purpose "dispatch" counts it until `until`; "gate" counts it for GATE_DAYS after `recordedAt`. Never throws.
export function readModelFallback({ home, env = process.env, now = new Date(), purpose = "dispatch" } = {}) {
  try {
    const record = readJsonFile(join(home ?? potaHome(env), MODEL_FALLBACK_FILE));
    if (record.status !== "ok") return null;
    const value = record.value;
    const ceiling = validCeiling(value?.ceiling);
    const recordedAt = Date.parse(value?.recordedAt);
    const until = Date.parse(value?.until);
    if (!ceiling || !Number.isFinite(recordedAt) || !Number.isFinite(until)) return null;
    const end = purpose === "gate" ? recordedAt + GATE_DAYS * 86_400_000 : until;
    if (now.getTime() >= end) return null;
    return {
      ceiling,
      unavailableModel: typeof value.unavailableModel === "string" ? value.unavailableModel : null,
      reason: typeof value.reason === "string" ? value.reason : null,
      recordedAt: new Date(recordedAt).toISOString(),
      until: new Date(until).toISOString(),
    };
  } catch {
    return null;
  }
}

// Records that `model` was rejected. Keeps an active record whose ceiling is already lower. Returns
// { status: "recorded" | "kept" | "unsupported", ceiling, until }.
export function recordModelFallback({ model, host = null, reason = "", hours = DISPATCH_HOURS, home, env = process.env, now = new Date() } = {}) {
  const ceiling = fallbackCeilingFor(model, host);
  if (!ceiling) return { status: "unsupported", ceiling: null, until: null };
  const span = Number.isFinite(hours) && hours > 0 ? Math.min(hours, MAX_HOURS) : DISPATCH_HOURS;
  const current = readModelFallback({ home, env, now });
  if (current && tierRank(current.ceiling) <= tierRank(ceiling)) return { status: "kept", ceiling: current.ceiling, until: current.until };
  const until = new Date(now.getTime() + span * 3_600_000).toISOString();
  writeJsonAtomic(join(home ?? potaHome(env), MODEL_FALLBACK_FILE), {
    ceiling,
    unavailableModel: String(model).trim().slice(0, 80),
    reason: String(reason ?? "").replace(/\s+/g, " ").trim().slice(0, REASON_LENGTH),
    recordedAt: now.toISOString(),
    until,
  });
  return { status: "recorded", ceiling, until };
}

export function clearModelFallback({ home, env = process.env } = {}) {
  rmSync(join(home ?? potaHome(env), MODEL_FALLBACK_FILE), { force: true });
}
