// Pure event policy of the DAG pane: which commands change the goal, how tool calls are summarized,
// how subagents are matched to tasks, how fetched states fold together, and when to open or refresh.
// TypeScript reads this module's types from dag-events.d.mts.

import { planKey } from "./dag-model.mjs";

export const MAIN_AGENT_ID = "main";
export const MAX_AGENTS = 32;
export const MUTATING_SUBS = new Set(["start", "replan", "task", "claim", "assign", "receipt", "verify", "finish", "pause", "resume", "block", "cancel", "complete", "gate", "retry"]);
const PLANNING_SUBS = new Set(["start", "replan"]);
const GOAL_COMMAND = /(?:^|[\s"'/\\;&|(])pota(?:\.mjs)?["']?\s+goal\s+([a-z]+)\b/g;
const ROOT_FLAG = /--root(?:=|\s+)("[^"]+"|'[^']+'|\S+)/;

const READ_ONLY_SUBS = new Set(["status", "ready", "stats"]);
const VARIABLE_GOAL_COMMAND = /(?:^|[\s;&|(])["']?\$\{?[A-Za-z_][A-Za-z0-9_]*\}?["']?\s+goal\s+([a-z]+)\b/g;

/**
 * @param {string} command a Bash command line
 * @returns {{ subs: string[], mutates: boolean, planned: boolean, root: string | null } | null}
 */
export function parsePotaGoalCommand(command) {
  const text = String(command ?? "");
  let subs = [...text.matchAll(GOAL_COMMAND)].map((match) => match[1]);
  // `P=/…/pota.mjs; node "$P" goal start`: the CLI path sits in a shell variable, so the goal call names no pota.
  if (subs.length === 0 && /\bpota\b/.test(text)) {
    subs = [...text.matchAll(VARIABLE_GOAL_COMMAND)].map((match) => match[1]).filter((sub) => MUTATING_SUBS.has(sub) || READ_ONLY_SUBS.has(sub));
  }
  if (subs.length === 0) return null;
  const flag = text.match(ROOT_FLAG);
  let root = flag ? flag[1] : null;
  if (root && /^(["']).*\1$/.test(root)) root = root.slice(1, -1);
  return {
    subs,
    mutates: subs.some((sub) => MUTATING_SUBS.has(sub)),
    planned: subs.some((sub) => PLANNING_SUBS.has(sub)),
    root,
  };
}

// Paths are plain strings here: both separators, and drive or UNC prefixes, since the pane runs on Windows too.
const PATH_PREFIX = /^(?:\\\\|[A-Za-z]:[\\/]|\/)/;
// A UNC path's prefix runs to the share: `..` never climbs to the server.
const UNC_PREFIX = /^\\\\[^\\/]+(?:[\\/]+[^\\/]+)?/;

/** @param {string} path */
export function isAbsolutePath(path) {
  return PATH_PREFIX.test(String(path ?? ""));
}

/** @param {string} path */
function splitPath(path) {
  const text = String(path ?? "");
  const prefix = text.match(UNC_PREFIX)?.[0] ?? text.match(PATH_PREFIX)?.[0] ?? "";
  const sep = text.includes("\\") && !text.includes("/") ? "\\" : "/";
  return { prefix, sep, parts: text.slice(prefix.length).split(/[\\/]+/).filter(Boolean) };
}

/** `..` never climbs above the prefix. */
function formatPath({ prefix, sep, parts }) {
  /** @type {string[]} */
  const kept = [];
  for (const part of parts) {
    if (part === "..") kept.pop();
    else if (part !== ".") kept.push(part);
  }
  if (prefix.length > 2 && prefix.startsWith("\\\\")) return kept.length === 0 ? prefix : `${prefix}${sep}${kept.join(sep)}`;
  const head = /^[A-Za-z]:/.test(prefix) ? `${prefix.slice(0, 2)}${sep}` : prefix;
  return `${head}${kept.join(sep)}` || ".";
}

/**
 * `path` resolved against `base`; an absolute `path` wins. No trailing separator.
 * @param {string} base
 * @param {string} path
 */
export function joinPath(base, path) {
  if (isAbsolutePath(path)) return formatPath(splitPath(path));
  const at = splitPath(base);
  return formatPath({ ...at, parts: [...at.parts, ...splitPath(path).parts] });
}

/**
 * Same place after normalizing; drive and UNC paths compare without case. Null on either side is never the same.
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 */
export function samePath(a, b) {
  if (a == null || b == null) return false;
  const key = (path) => {
    const value = joinPath(path, ".").replace(/\\/g, "/");
    return /^(?:[A-Za-z]:|\/\/)/.test(value) ? value.toLowerCase() : value;
  };
  return key(a) === key(b);
}

/**
 * The path, then each parent up to the root.
 * @param {string} path
 */
export function ancestorPaths(path) {
  const at = splitPath(joinPath(path, "."));
  const list = [];
  for (let count = at.parts.length; count >= 0; count -= 1) {
    if (count === 0 && at.prefix === "") break;
    list.push(formatPath({ ...at, parts: at.parts.slice(0, count) }));
  }
  return list;
}

/**
 * The last two segments with `/` separators, or the whole path when it has two or fewer.
 * @param {string} root
 */
export function rootLabel(root) {
  const at = splitPath(joinPath(root, "."));
  if (at.parts.length <= 2) return formatPath({ ...at, sep: "/" });
  return `…/${at.parts.slice(-2).join("/")}`;
}

const SHELL_VALUE = String.raw`("[^"]*"|'[^']*'|[^\s;&|()]+)`;
const CHANGE_DIR = new RegExp(String.raw`(?:^|&&|;|\(|\n)\s*(?:cd|pushd)(?=[\s;&|)]|$)[^\S\n]*${SHELL_VALUE}?`, "g");
const ROOT_IN_CALL = new RegExp(String.raw`(?:^|\s)--root(?:=|\s+)${SHELL_VALUE}`, "g");
const ROOT_IN_ENV = new RegExp(String.raw`(?:^|[\s;&|(])HARNESS_REPO_ROOT=${SHELL_VALUE}`, "g");
const ROOT_EXPORTED = new RegExp(String.raw`(?:^|[\s;&|(])export\s+HARNESS_REPO_ROOT=${SHELL_VALUE}`, "g");
const CALL_END = /&&|\|\||;|\||\n/g;
const SEGMENT_START = /&&|\|\||;|\||\(|\n/g;

/**
 * Whether `index` sits inside a quoted string of `text`, read from the start of the line.
 * @param {string} text
 * @param {number} index
 */
function inQuotes(text, index) {
  let quote = "";
  for (let at = 0; at < index; at += 1) {
    const char = text[at];
    if (quote === "'") {
      if (char === "'") quote = "";
    } else if (char === "\\") {
      at += 1;
    } else if (char === quote) {
      quote = "";
    } else if (quote === "" && (char === '"' || char === "'")) {
      quote = char;
    }
  }
  return quote !== "";
}

/**
 * Where the first goal-changing call runs: the directory after the `cd`/`pushd` steps before it, and
 * its `--root` or `HARNESS_REPO_ROOT` resolved there. Null when any of these cannot be read statically:
 * a wrong root is worse than none.
 * @param {string} command
 * @param {string} cwd
 * @returns {{ dir: string, explicitRoot: string | null } | null}
 */
export function goalCommandTarget(command, cwd) {
  const text = String(command ?? "");
  if (!isAbsolutePath(cwd)) return null;
  const mutating = (pattern) => [...text.matchAll(pattern)].find((match) => MUTATING_SUBS.has(match[1]));
  // Same fallback as parsePotaGoalCommand: a CLI path held in a shell variable.
  const call = mutating(GOAL_COMMAND) ?? (/\bpota\b/.test(text) ? mutating(VARIABLE_GOAL_COMMAND) : undefined);
  if (!call) return null;
  const value = (token) => {
    if (token === undefined) return null;
    const quoted = /^(["']).*\1$/s.test(token);
    const plain = quoted ? token.slice(1, -1) : token;
    if (/[$`*?"']/.test(plain) || plain.startsWith("~") || plain === "-") return null;
    if (!quoted && cwd.startsWith("/") && plain.includes("\\")) return null;
    return plain;
  };
  const outside = (pattern, from, to) => [...text.matchAll(pattern)]
    .filter((match) => match.index >= from && match.index < to && !inQuotes(text, match.index));
  let dir = cwd;
  for (const match of outside(CHANGE_DIR, 0, call.index)) {
    const step = value(match[1]);
    // `cd -P wt`: an option, and what follows it is not read.
    if (step === null || step.startsWith("-")) return null;
    dir = joinPath(dir, step);
  }
  const callEnd = outside(CALL_END, call.index + call[0].length, text.length)[0]?.index ?? text.length;
  // HARNESS_REPO_ROOT reaches the call only as a prefix in its own segment, or exported before it.
  const segment = /^[;&|(\n]/.test(call[0]) ? call.index : (outside(SEGMENT_START, 0, call.index).at(-1)?.index ?? 0);
  const flag = outside(ROOT_IN_CALL, call.index, callEnd)[0]
    ?? outside(ROOT_IN_ENV, segment, call.index).at(-1)
    ?? outside(ROOT_EXPORTED, 0, call.index).at(-1);
  if (!flag) return { dir, explicitRoot: null };
  const root = value(flag[1]);
  return root === null ? null : { dir, explicitRoot: joinPath(dir, root) };
}

/**
 * `root` is null when the command's directory could not be read.
 * @typedef {{ root: string | null, planned: boolean }} Observation
 */

/**
 * What one goal command tells the pane, against the root it is about to read. Subagents never move
 * the pane: parallel worktree agents would pull it back and forth. Null: ignore the command.
 * @param {{ pending: Observation | null, shown: string, root: string | null, planned: boolean, isSubagent: boolean }} input
 * @returns {Observation | null}
 */
export function observeGoalCommand({ pending, shown, root, planned, isSubagent }) {
  const current = pending?.root ?? shown;
  /** @type {Observation} */
  let seen;
  // An unknown directory says nothing about the root: taking `current` would pin the pane where the session left.
  if (root === null) seen = { root: pending?.root ?? null, planned: isSubagent ? false : planned };
  else if (!isSubagent || samePath(root, current)) seen = { root, planned };
  else return null;
  if (pending && seen.root !== null && samePath(pending.root, seen.root)) seen.planned = seen.planned || pending.planned;
  return seen;
}

/**
 * The root to read: an observed one, else the root followed so far while the session stays put and
 * it still shows a goal (live or ended; see shouldCheckHome), else the session's own root.
 * @param {{ observed: string | null, prev: { root: string | null, home?: string | null, snapshot: DagSnapshot | null, ended: DagState["ended"] } | null, home: string }} input
 */
export function pickRoot({ observed, prev, home }) {
  if (observed) return observed;
  if (prev?.root && samePath(prev.home, home) && (samePath(prev.root, home) || prev.snapshot !== null)) return prev.root;
  return home;
}

/**
 * Whether to read home before `root`: the goal at the followed root has ended and nothing newer was
 * observed. A live goal at home then takes over; otherwise the ended goal stays shown, as it does at home.
 * @param {{ observed: string | null, prev: { root: string | null, snapshot: DagSnapshot | null, ended: DagState["ended"] } | null, root: string, home: string }} input
 */
export function shouldCheckHome({ observed, prev, root, home }) {
  return !observed && prev !== null && !samePath(root, home) && samePath(prev.root, root) && prev.snapshot !== null && prev.ended !== null;
}

/**
 * The state to fold the next fetch into. Another root drops what was read from the old one and moves
 * `seq` so the pane redraws.
 * @param {DagState | null} prev
 * @param {{ root: string, home: string }} at
 * @returns {DagState}
 */
export function rebaseDagState(prev, { root, home }) {
  if (!prev || prev.root === null || samePath(prev.root, root)) return { ...(prev ?? initialDagState()), root, home };
  return { ...initialDagState(), seq: prev.seq + 1, root, home };
}

const LIMIT = 40;

/** @param {string} text */
function clip(text) {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length <= LIMIT ? chars.join("") : `${chars.slice(0, LIMIT - 1).join("")}…`;
}

/** @param {string} value */
function baseName(value) {
  const parts = value.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || value;
}

const unquote = (token) => token.replace(/^["']|["']$/g, "");

/** @param {string} command */
function describeCommand(command) {
  const goal = parsePotaGoalCommand(command);
  if (goal) return `pota goal ${goal.subs[0]}`;
  let tokens = command.trim().split(/\s+/).filter(Boolean);
  for (;;) {
    while (tokens.length > 0 && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[0])) tokens = tokens.slice(1);
    if (tokens[0] !== "cd") break;
    const end = tokens.findIndex((token) => token === "&&" || token === ";" || token.endsWith(";"));
    if (end < 0) break;
    tokens = tokens.slice(end + 1);
  }
  const shown = tokens.slice(0, 3).map((token) => {
    const value = unquote(token);
    return value.includes("/") || value.includes("\\") ? baseName(value) : value;
  });
  return `$ ${shown.join(" ")}`;
}

/**
 * One short line for a tool call, at most 40 characters, carrying no argument values beyond
 * a command's first three words: command lines can hold tokens or passwords.
 * @param {Record<string, unknown>} e a `tool.call` input: `tool` and the tool's arguments
 */
export function describeToolCall(e) {
  const tool = String(e?.tool ?? "");
  const text = (key) => (typeof e[key] === "string" ? e[key] : "");
  if (tool === "Bash") return clip(describeCommand(text("command")));
  if (["Read", "Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
    const path = text("file_path") || text("notebook_path") || text("path");
    return clip(path ? `${tool} ${baseName(path)}` : tool);
  }
  if (tool === "Grep" || tool === "Glob") return clip(text("pattern") ? `${tool} ${text("pattern")}` : tool);
  if (tool === "Agent" || tool === "Task") return clip(`Agent: ${text("description")}`);
  if (tool.startsWith("mcp__")) {
    const [, server = "", ...rest] = tool.split("__");
    return clip(`${server}:${rest.join("__")}`);
  }
  return clip(tool);
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Task ids named in a prompt: in backticks or quotes as a whole, or right after `--task`.
 * @param {string} text
 * @param {string[]} taskIds
 */
export function extractTaskMentions(text, taskIds) {
  const source = String(text ?? "");
  return taskIds.filter((id) => {
    const value = escapeRegExp(id);
    return new RegExp(`\`${value}\`|"${value}"|'${value}'|--task(?:=|\\s+)${value}(?![\\w.-])`).test(source);
  });
}

/**
 * @typedef {{ type: "spawn", id: string, name: string | null, agentType?: string | null, description: string, model: string | null, parentId: string | null, mentions: string[], at: number }
 *   | { type: "call", id: string, activity: string, at: number }
 *   | { type: "done", id: string, at?: number, stopped?: boolean }
 *   | { type: "sync", running: string[], waiting?: string[], stopped?: string[] }} AgentEvent
 */

/**
 * @param {DagAgent[]} prev
 * @param {AgentEvent} event
 * @returns {DagAgent[]}
 */
export function reduceAgents(prev, event) {
  let list = Array.isArray(prev) ? [...prev] : [];
  const fresh = (id, at) => ({
    id, name: id === MAIN_AGENT_ID ? MAIN_AGENT_ID : null, description: "", model: null, parentId: null,
    mentions: [], status: "running", activity: "", activityAt: at, calls: 0,
  });
  const alive = ({ endedAt: _endedAt, stopped: _stopped, ...agent }) => ({ ...agent, status: "running" });
  const ended = (agent, at, stopped) => ({ ...alive(agent), status: "done", endedAt: at ?? agent.activityAt, ...(stopped ? { stopped: true } : {}) });
  if (event.type === "spawn") {
    // A resumed agent keeps its id; its second start may not repeat what it was called.
    const known = list.find((agent) => agent.id === event.id);
    list = list.filter((agent) => agent.id !== event.id);
    list.push({
      id: event.id, name: event.name ?? known?.name ?? null, type: event.agentType ?? known?.type ?? null, description: event.description || (known?.description ?? ""), model: event.model, parentId: event.parentId,
      mentions: [...event.mentions], status: "running", activity: "", startedAt: event.at, activityAt: event.at, calls: 0,
    });
  } else if (event.type === "call") {
    if (!list.some((agent) => agent.id === event.id)) list.push(fresh(event.id, event.at));
    list = list.map((agent) => (agent.id === event.id
      ? { ...alive(agent), activity: event.activity, activityAt: event.at, calls: agent.calls + 1 }
      : agent));
  } else if (event.type === "done") {
    list = list.map((agent) => (agent.id === event.id ? ended(agent, event.at, event.stopped) : agent));
  } else if (event.type === "sync") {
    const running = new Set(event.running);
    const waiting = new Set(event.waiting ?? []);
    const stopped = new Set(event.stopped ?? []);
    list = list.map((agent) => {
      if (agent.id === MAIN_AGENT_ID) return agent;
      // A turn also ends when the agent waits on background work of its own: that is not the end of its task.
      if (waiting.has(agent.id)) return agent.status === "done" ? alive(agent) : agent;
      return agent.status === "running" && !running.has(agent.id) ? ended(agent, undefined, stopped.has(agent.id)) : agent;
    });
  }
  while (list.length > MAX_AGENTS) {
    const index = list.findIndex((agent) => agent.status === "done");
    list.splice(index >= 0 ? index : 0, 1);
  }
  return list;
}

const READ_ONLY_AGENT = /(^|:)(explorer|explore|plan|claude-code-guide|web-fetch)$/i;
const IMPLEMENTER_AGENT = /(^|:)(worker|(ui-)?designer)$/i;
const readsOnly = (agent) => READ_ONLY_AGENT.test(agent.type ?? "");
const implementer = (agent) => IMPLEMENTER_AGENT.test(agent.type ?? "");
const endOf = (agent) => agent.endedAt ?? agent.activityAt;

/**
 * The task a dispatch names itself after: its name is the id, or its description is the title or starts with the
 * id. `sure` is false for a description of an agent that may as well review or look something up.
 * @param {{ name: string | null, type?: string | null, description: string }} agent
 * @param {{ id: string, title: string }[]} tasks
 * @returns {{ taskId: string, sure: boolean } | undefined}
 */
export function dispatchedTask(agent, tasks) {
  const named = tasks.find((item) => item.id === agent.name);
  if (named) return { taskId: named.id, sure: true };
  if (readsOnly(agent)) return undefined;
  const description = agent.description.trim();
  const described = tasks.filter((item) => description === item.title || new RegExp(`^${escapeRegExp(item.id)}(?![\\w.-])`).test(description))
    .sort((a, b) => b.id.length - a.id.length)[0];
  return described && { taskId: described.id, sure: implementer(agent) };
}

// How well a link shows that the agent does the task's work: NEAR only touches it, LIKELY may be doing it,
// NAMED was dispatched for it, RECORDED is the assignee the goal has.
const NEAR = 0;
const LIKELY = 1;
const NAMED = 2;
const RECORDED = 3;

/**
 * Each agent's task and how sure that is. A child is as close to the task as its parent. An agent that ended
 * before `since`, the goal's start, worked for an earlier goal and links to nothing.
 * @param {DagAgent[]} agents
 * @param {DagTask[]} tasks
 * @param {number} since
 * @returns {Map<string, { taskId: string, level: number }>}
 */
function linkAgents(agents, tasks, since) {
  /** @type {Map<string, { taskId: string, level: number }>} */
  const linked = new Map();
  const byId = new Map(tasks.map((item) => [item.id, item]));
  const active = tasks.filter((item) => item.status === "active");
  const assigned = (agent) => {
    const matches = tasks.filter((item) => item.assignedAgentId !== null && (item.assignedAgentId === agent.id || item.assignedAgentId === agent.name));
    return (matches.find((item) => item.status === "active") ?? matches[0])?.id;
  };
  const mentioned = (agent) => {
    const known = agent.mentions.filter((id) => byId.has(id));
    if (known.length === 1) return known[0];
    const running = known.filter((id) => byId.get(id).status === "active");
    return running.length === 1 ? running[0] : undefined;
  };
  const subagents = agents.filter((agent) => agent.id !== MAIN_AGENT_ID && (agent.status === "running" || endOf(agent) >= since));
  for (const agent of subagents) {
    const recorded = assigned(agent);
    const named = dispatchedTask(agent, tasks);
    const parent = agent.parentId === null ? undefined : linked.get(agent.parentId);
    const near = mentioned(agent);
    if (recorded !== undefined) linked.set(agent.id, { taskId: recorded, level: RECORDED });
    else if (named !== undefined) linked.set(agent.id, { taskId: named.taskId, level: named.sure ? NAMED : LIKELY });
    else if (parent !== undefined) linked.set(agent.id, parent);
    else if (near !== undefined) linked.set(agent.id, { taskId: near, level: implementer(agent) ? LIKELY : NEAR });
  }
  const taken = new Set([...linked.values()].map((link) => link.taskId));
  const orphanTasks = active.filter((item) => item.assignedAgentId !== null && !taken.has(item.id));
  const orphanAgents = subagents.filter((agent) => agent.status === "running" && agent.parentId === null && !readsOnly(agent) && !linked.has(agent.id));
  if (orphanTasks.length === 1 && orphanAgents.length === 1) {
    linked.set(orphanAgents[0].id, { taskId: orphanTasks[0].id, level: NEAR });
    for (const agent of subagents) {
      const parent = agent.parentId === null ? undefined : linked.get(agent.parentId);
      if (!linked.has(agent.id) && parent !== undefined) linked.set(agent.id, parent);
    }
  }
  const worked = new Set(subagents.filter((agent) => {
    const link = linked.get(agent.id);
    return link !== undefined && worksOn(agent, link.level, byId.get(link.taskId), byId);
  }).map((agent) => linked.get(agent.id).taskId));
  const left = active.filter((item) => item.assignedAgentId === null && !worked.has(item.id));
  if (left.length === 1 && agents.some((agent) => agent.id === MAIN_AGENT_ID)) linked.set(MAIN_AGENT_ID, { taskId: left[0].id, level: NEAR });
  return linked;
}

/** A likely link counts where nothing recorded speaks against it: no assignee on an active task, no open dependency on a pending one. */
function worksOn(agent, level, task, byId) {
  if (agent.status !== "running" || level < LIKELY) return false;
  if (level >= NAMED) return true;
  if (task.status === "active") return implementer(agent) && task.assignedAgentId === null;
  return task.dependsOn.every((dep) => !byId.has(dep) || byId.get(dep).status === "completed");
}

/**
 * Which task each agent works on. Rules, in order: the task's assignedAgentId names the agent; the agent
 * is named after the task, or its description is; the agent's parent is matched; the agent's prompt named
 * one task (or one active task among several); one unmatched assigned active task and one unmatched
 * running root agent pair up. Else unmatched. The main loop is matched to the one active task that has
 * no assigned agent and no subagent working on it. Agents that ended before `since` are left out.
 * @param {DagAgent[]} agents
 * @param {DagTask[]} tasks
 * @param {number} [since]
 * @returns {Record<string, string>}
 */
export function resolveAgentTasks(agents, tasks, since = 0) {
  return Object.fromEntries([...linkAgents(agents, tasks, since)].map(([id, link]) => [id, link.taskId]));
}

/**
 * The snapshot as drawn: the goal's records corrected by what its agents are doing now. The goal itself is
 * not changed, so controls must keep reading the recorded task. A task an agent works on is active under
 * that agent even while the goal still has it pending. A task whose agent ended without a completion is
 * `agentDone`, waiting for its evidence; on an active task that takes the recorded assignee, or an
 * implementer when there is none, since main may go on with a task after a review of it ended. Completed and
 * blocked tasks stay as recorded.
 * @param {DagSnapshot} snapshot
 * @param {DagAgent[]} agents
 * @param {DagState["timeline"]} timeline
 * @returns {{ snapshot: DagSnapshot, agentTask: Record<string, string>, signature: string }} `signature` changes with the corrections
 */
export function overlayAgents(snapshot, agents, timeline) {
  const links = linkAgents(agents, snapshot.tasks, snapshot.createdAt);
  const agentTask = Object.fromEntries([...links].map(([id, link]) => [id, link.taskId]));
  if (snapshot.status !== "active") return { snapshot, agentTask, signature: "" };
  const byId = new Map(snapshot.tasks.map((item) => [item.id, item]));
  const levelOf = (agent) => links.get(agent.id).level;
  const changes = [];
  const tasks = snapshot.tasks.map((task) => {
    if (task.status !== "active" && task.status !== "pending") return task;
    const linked = agents.filter((agent) => agent.id !== MAIN_AGENT_ID && links.get(agent.id)?.taskId === task.id);
    const running = linked.filter((agent) => worksOn(agent, levelOf(agent), task, byId));
    // An end from before the task was reopened belongs to the attempt that was given up.
    const reopenedAt = timeline[task.id]?.reopenedAt ?? 0;
    const ended = linked.filter((agent) => agent.status === "done" && endOf(agent) >= reopenedAt && levelOf(agent) >= NAMED
      && (task.status === "pending" || (task.assignedAgentId === null ? implementer(agent) : levelOf(agent) === RECORDED)));
    const isDone = ended.length > 0 && !linked.some((agent) => agent.status === "running" && levelOf(agent) >= LIKELY);
    if (running.length === 0 && !isDone) return task;
    const lead = [...(isDone ? ended : running)].sort((a, b) => levelOf(b) - levelOf(a)
      || Number(a.parentId !== null) - Number(b.parentId !== null)
      || (isDone ? endOf(b) - endOf(a) : (b.startedAt ?? 0) - (a.startedAt ?? 0)))[0];
    const shown = {
      ...task,
      status: isDone ? "pending" : "active",
      assignedAgentId: lead.name ?? (lead.id === task.assignedAgentId ? lead.id : lead.id.slice(0, 8)),
      ...(isDone ? { agentDone: lead.stopped ? "stopped" : "ended" } : {}),
      ...(task.status === "pending" && !isDone ? { updatedAt: lead.startedAt ?? 0 } : {}),
    };
    changes.push(`${task.id}:${shown.agentDone ?? "run"}:${shown.assignedAgentId}:${shown.updatedAt}`);
    return shown;
  });
  return { snapshot: changes.length > 0 ? { ...snapshot, tasks } : snapshot, agentTask, signature: changes.join(",") };
}

/**
 * @typedef {{
 *   seq: number, snapshot: DagSnapshot | null,
 *   ended: { status: "completed" | "cancelled" | "unknown", endedAt: number | null } | null,
 *   error: string | null, fetchedAt: number, root: string | null, home: string | null,
 *   timeline: Record<string, { activeAt?: number, completedAt?: number, reopenedAt?: number }>
 * }} DagState
 */

/** @returns {DagState} */
export function initialDagState() {
  return { seq: 0, snapshot: null, ended: null, error: null, fetchedAt: 0, root: null, home: null, timeline: {} };
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function nextTimeline(prevTimeline, prevSnapshot, snapshot, now) {
  const isSameGoal = Boolean(prevSnapshot) && prevSnapshot.goalId === snapshot.goalId;
  const carry = isSameGoal ? prevTimeline : {};
  const before = new Map(isSameGoal ? prevSnapshot.tasks.map((item) => [item.id, item.status]) : []);
  /** @type {DagState["timeline"]} */
  const timeline = {};
  for (const item of snapshot.tasks) {
    const entry = { ...(carry[item.id] ?? {}) };
    const at = item.updatedAt > 0 ? item.updatedAt : now;
    // A retry goes from blocked to pending, or straight to active: a new attempt either way.
    const was = before.get(item.id);
    if ((was === "blocked" || was === "completed" || (was === "active" && item.status === "pending")) && (item.status === "pending" || item.status === "active")) {
      entry.reopenedAt = at;
      delete entry.activeAt;
    }
    if (item.status === "active" && entry.activeAt === undefined) entry.activeAt = at;
    if (item.status === "completed" && entry.completedAt === undefined) entry.completedAt = at;
    if (item.status !== "completed") delete entry.completedAt;
    if (Object.keys(entry).length > 0) timeline[item.id] = entry;
  }
  return timeline;
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A task of an ended goal with the evidence its history record holds. The last snapshot may be older than the last
 * receipts, so without a record (older history lines have none) missing evidence is unknown, not absent.
 * @param {DagTask} task
 * @param {unknown} taskEvidence receipt counts by kind for each task id
 * @returns {DagTask}
 */
function withFinalEvidence(task, taskEvidence) {
  const counts = isObject(taskEvidence) && Object.hasOwn(taskEvidence, task.id) ? taskEvidence[task.id] : null;
  if (!isObject(counts)) {
    return task.requiredEvidence.every((kind) => task.evidence.includes(kind)) ? task : { ...task, evidenceUnknown: true };
  }
  const { receipts: seen = [], ...rest } = task;
  const receipts = Object.entries(counts).flatMap(([kind, count]) => {
    const known = seen.filter((receipt) => receipt.kind === kind).slice(0, count);
    const unseen = { kind, command: null, exitCode: null, verifiedAt: null, fresh: null, outputDigest: null, watchFingerprint: null };
    return [...known, ...Array.from({ length: count - known.length }, () => ({ ...unseen }))];
  });
  return { ...rest, evidence: Object.keys(counts), ...(receipts.length > 0 ? { receipts } : {}) };
}

/**
 * Folds one fetch into the state. `seq` moves only when what is drawn changes.
 * @param {DagState | null} prev
 * @param {{ snapshot: DagSnapshot | null, error: string | null, now: number,
 *   recent?: { goalId?: string, status?: string, endedAt?: string | number | null, taskEvidence?: unknown }[] }} input
 * @returns {DagState}
 */
export function reduceDagState(prev, { snapshot, error, now, recent }) {
  const base = prev ?? initialDagState();
  if (error) return { ...base, error, fetchedAt: now };
  if (snapshot) {
    const changed = !sameJson(base.snapshot, snapshot) || base.ended !== null;
    return {
      ...base,
      seq: changed ? base.seq + 1 : base.seq,
      snapshot: changed ? snapshot : base.snapshot,
      ended: null,
      error: null,
      fetchedAt: now,
      timeline: nextTimeline(base.timeline, base.snapshot, snapshot, now),
    };
  }
  if (!base.snapshot || base.ended) return { ...base, error: null, fetchedAt: now };
  const goalId = base.snapshot.goalId;
  const found = (recent ?? []).find((entry) => entry && entry.goalId === goalId);
  const endedAt = found ? (typeof found.endedAt === "number" ? found.endedAt : Number.isFinite(Date.parse(String(found.endedAt))) ? Date.parse(String(found.endedAt)) : null) : null;
  let ended;
  let last = { ...base.snapshot, tasks: base.snapshot.tasks.map((item) => withFinalEvidence(item, found?.taskEvidence)) };
  if (found?.status === "completed") {
    ended = { status: "completed", endedAt };
    last = { ...last, status: "completed", tasks: last.tasks.map((item) => ({ ...item, status: "completed" })) };
  } else if (found?.status === "cancelled") {
    ended = { status: "cancelled", endedAt };
    last = { ...last, status: "cancelled" };
  } else {
    ended = { status: "unknown", endedAt: null };
  }
  return { ...base, seq: base.seq + 1, snapshot: last, ended, error: null, fetchedAt: now };
}

/**
 * Open unasked only right after a plan was made, once per plan, never over a person's close of that goal.
 * @param {{ planned: boolean, snapshot: DagSnapshot | null,
 *   ui: { autoOpenedPlanKey: string | null, closedGoalId: string | null }, paneOpen: boolean }} input
 */
export function shouldAutoOpen({ planned, snapshot, ui, paneOpen }) {
  if (!planned || !snapshot || paneOpen) return false;
  return planKey(snapshot) !== ui.autoOpenedPlanKey && ui.closedGoalId !== snapshot.goalId;
}

export const DEBOUNCE_MS = 300;
export const MIN_GAP_MS = 1000;
export const BACKOFF_MS = 120_000;
export const BACKOFF_AFTER = 3;

/**
 * Delay before the next `goal status` run: a 300 ms debounce, 1 s between runs, and after three
 * failures in a row 120 s between polls. Goal commands and /dag do not back off.
 * @param {{ now: number, lastRunAt: number, failures: number, reason: string }} input
 */
export function nextRefreshDelay({ now, lastRunAt, failures, reason }) {
  const gap = Math.max(DEBOUNCE_MS, lastRunAt + MIN_GAP_MS - now);
  if (reason === "poll" && failures >= BACKOFF_AFTER) return Math.max(gap, lastRunAt + BACKOFF_MS - now);
  return gap;
}
