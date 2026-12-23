# Pota Harness

Pota Harness 是面向 Claude Code、Codex / ChatGPT Desktop 和 Antigravity CLI 的高 token 效率 multi-agent harness plugin。

[English](README.md)

Pota 的核心思路是保留有用的 agent harness 行为：hooks、persistent state、explicit planning、focused delegation 和 stop-time guards。Pota 不把重复的 TDD verification loops 作为默认流程，而是把工作拆成小的 module tasks，并用两个 verification gates 证明每个 task。

1. Module acceptance verification: 证明被修改的 module contract。
2. Surface integration verification: 通过 CLI、HTTP、browser 或 file artifacts 等真实 surface 证明行为。

在 task 修改外部状态之前，Pota 会记录并运行最接近的 dry-run 或 check mode。verification 是有边界的：默认每个 task 有两次 verification pass，然后 agent 会记录 blocker 或拆分 task，而不是继续开放式循环。

Pota 也把 tool readiness 视为工作的一部分。它会根据 repository stack 检查 LSP、typecheck、lint、dry-run 和 verification tools。只有在获得明确批准且存在固定版本的受支持 installer 时才安装，否则报告 blocker。

## Install

Pota 是 Claude Code、Codex(包括 ChatGPT Desktop)和 Antigravity CLI 的 plugin。本 repository 的根目录就是 plugin，`main` branch 就是发布版本。每个 host 用自己的 plugin 命令安装、更新和删除自己的副本，这个副本就是该 host 的 runtime：hooks、skills 和 CLI 都从它运行。不同 host 上的版本可以不同，Pota 不会互相比较。`~/.pota/projects/` 中的 goal state 由所有 host 共享。

当 host 上已安装 Pota 时，`SessionStart` 会在后台至多每 6 小时检查一次新版本(失败时按 1 小时到 24 小时指数 backoff)，并使用该 host 自己的 plugin 命令对**仅当前 host 已安装的 Pota plugin**进行自动更新(auto-update)。它绝不会在未安装 Pota 的 host 上新安装，不会降级，也不会在从本地仓库 checkout 运行时执行。更新成功后，下一次 session 会显示一次性的提示，提醒你重启 session 以应用新版本(Codex 还会提示如有需要请在 `/hooks` 中重新批准 hook)。状态保存在 `~/.pota/plugin-update/`，`pota doctor` 会显示 `plugin-auto-update:` 摘要行，设置 `POTA_PLUGIN_AUTO_UPDATE=0`(也支持 `false`、`off`、`no`)或在 `~/.pota/config.json` 中写入 `"pluginAutoUpdate": false` 可关闭该功能。

### Claude Code

```sh
claude plugin marketplace add comento/pota-harness
claude plugin install pota@pota-harness
```

在 session 内，相同的步骤是 `/plugin marketplace add comento/pota-harness` 和 `/plugin install pota@pota-harness`。Claude Code 本身默认不会自动更新第三方 marketplace；安装后，Pota 的 `SessionStart` auto-update 会在后台运行下方命令，你也可以手动更新并重启 session：

```sh
claude plugin marketplace update pota-harness
claude plugin update pota@pota-harness
```

删除：

```sh
claude plugin uninstall pota@pota-harness
claude plugin marketplace remove pota-harness
```

### Codex

```sh
codex plugin marketplace add comento/pota-harness
```

然后在 Codex TUI 中：

1. 打开 `/plugins`，从 `pota-harness` marketplace 安装 `pota`，然后开始新的 session。
2. 打开 `/hooks`，批准 Pota 的 5 个 hook。Codex 在批准之前不会运行 plugin hook，而且批准与 hook 内容绑定，所以每次更新后都要在 `/hooks` 中重新批准。未批准时 session 中不会出现 `Pota CLI:` 行，Pota skills 会告诉你 Pota hooks 未生效。

plugin 还会注册本地 `pota-dag` MCP server(`.codex-plugin/mcp.json`)，用于在 Codex 和 ChatGPT Desktop 中显示 [DAG 面板](#dag-panel)。

手动更新：运行 `codex plugin marketplace upgrade pota-harness`，然后在 `/hooks` 中重新批准(已安装时 Pota 的 `SessionStart` auto-update 也会在后台运行它，并在下一次 session 显示一次性提示，提醒重启并按需在 `/hooks` 中重新批准)。删除：在 `/plugins` 中打开该 plugin，选择 "Uninstall plugin"。这些 Codex 步骤依据 Codex 文档和源码，尚未在真实的 Codex 安装上运行过。

### Antigravity CLI

```sh
agy plugin install https://github.com/comento/pota-harness
```

手动更新时再次运行同一命令(已安装时 Pota 的 `SessionStart` auto-update 也会在后台运行它)；Antigravity 文档说明重新安装会替换已安装的副本。删除用 `agy plugin uninstall pota`。建议使用 `agy` 1.5.6 或更高版本。只支持 Antigravity CLI，不支持 Antigravity IDE。plugin 还会注册本地 `pota-dag` MCP server(根目录的 `mcp_config.json`)，用于显示 [DAG 面板](#dag-panel)。

### What each host gets

| | Claude Code | Codex / ChatGPT Desktop | Antigravity CLI |
| --- | --- | --- | --- |
| Skills | `/pota:pota-consult`, `/pota:pota-plan`, `/pota:pota-work`, `/pota:pota-review`, `/pota:pota-memory` | `$pota-consult`, `$pota-plan`, `$pota-work`, `$pota-review`, `$pota-memory`, `$pota-dag` | `/pota-consult`, `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory`, `/pota-dag` |
| Hooks | SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, Stop, SubagentStop | SessionStart, UserPromptSubmit, PostToolUse, Stop, SubagentStop (在 `/hooks` 中批准后) | SessionStart, PreInvocation(prompt context), PostToolUse, Stop；没有 SubagentStop |
| Agents `explorer`, `designer`, `worker` | 有(plugin agents `pota:explorer`, `pota:designer`, `pota:worker`) | role files(`skills/pota-work/roles/`)，由 orchestrator 放在 dispatch prompt 开头(Codex plugin 无法注册 agents) | 有(plugin 中的 `agents/`) |
| DAG 面板 | mod pane，用 mod 命令 `/dag` 打开 | MCP App(`pota-dag` server)，用 `$pota-dag` 打开 | MCP App(`pota-dag` server)，用 `/pota-dag` 打开 |

Antigravity `invoke_subagent` 中的 agent 名称和 Codex 的 role file 方式尚未在真实 session 中运行；仅确认了 `agy plugin validate` 能处理这 3 个 agents。

### Coming from the npm install (1.x)

Pota 2.x 不发布到 npm，也没有全局 `pota` 命令。npm package `@comento/pota-harness` 的最后版本是只显示这些安装说明的 1.5.0，该 package 已标记为 deprecated。

1. 仅 Claude Code：先用 `claude plugin uninstall pota@pota --scope user` 删除 1.x plugin。
2. **在你使用的每个 host 上安装 plugin。** 下面的删除按 host 进行，留在 1.x 安装上的 host 在其他 host 的部分被删除后无法再升级：它的升级(包括自动升级)会以 "Managed artifact was modified" 拒绝。
3. 开始一个 session。plugin 的 session start 找到 1.x ownership manifest(`~/.pota/install/lifecycle.json`)时，会在后台进程中删除该 host 那一部分 1.x 安装，并给出提示；请重启一次 session。下一个 session 会报告一次结果。共享的 1.x runtime、`~/.pota/update/` 和 manifest 只在所有 host 的部分都删除后才删除。

删除只针对 1.x manifest 记录且 digest 未变的文件和目录，以及 Codex `config.toml` 中 Pota 自己的 sections。保留 `~/.pota/projects/`(goal state)、`~/.pota/config.json`、`~/.pota/tools/comment-checker/`、你修改过的文件(作为保留项报告)、manifest 未记录的一切，以及全局 npm package(用 `npm uninstall -g @comento/pota-harness` 删除)。以下情况不会删除该 host 的任何内容，并说明原因：

- host 路径上的某个目录是 symlink(`symlinked-path`；手动删除报告中列出的路径)；
- 无法安全地注销 host 注册(`host-unregister-failed`)：`claude` CLI 不存在或失败，或 Codex `config.toml` 中的 Pota sections 无法安全识别、重写会改变其他 sections；
- manifest 无效、schema 不受支持、指向预期路径之外，或 1.x 安装 transaction 被中断(`manifest-invalid`、`manifest-unsupported-schema`、`target-outside-allowlist`、`transaction-pending`)。如果安装 1.x 时设置了 `CODEX_HOME`、`CLAUDE_HOME`、`ANTIGRAVITY_HOME`、`ANTIGRAVITY_CLI_HOME` 或 `CODEX_CONFIG_PATH`，请为 host 设置相同的值。否则，仅在还没有任何 host 的部分被删除时，运行 `npx @comento/pota-harness@1.5.0 uninstall` 后重启。

只要有一个 host 的部分已被删除，由于 manifest 不会被改写，1.x 的 uninstall 会以 "Refusing to uninstall modified managed artifacts" 拒绝。这时拒绝提示会让你先处理 `doctor` 列出的手动项，再为该 host 运行 `node "<pluginRoot>/scripts/pota.mjs" migrate run --host <host>`。

被拒绝的删除会在 24 小时后重试，提示最多每 7 天一次。1.3 之前的安装没有 ownership manifest，不会被处理；请在安装 plugin 之前用 `npx @comento/pota-harness@1.5.0 uninstall` 删除它。查看状态或手动执行删除(`<pluginRoot>` 见下文)：

```sh
node "<pluginRoot>/scripts/pota.mjs" doctor
node "<pluginRoot>/scripts/pota.mjs" migrate status
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude --dry-run
node "<pluginRoot>/scripts/pota.mjs" migrate run --host claude
```

`POTA_LEGACY_MIGRATION=0`(也可用 `false`、`off`、`no`)关闭自动删除。1.x 名称在 2.x 中对应如下：

| 1.x | 2.x |
| --- | --- |
| `/pota-plan`, `/pota-work`, `/pota-review`, `/pota-memory` | 上表中各 host 的 skill 名称 |
| `/pota-toolcheck` | 请 agent 运行 `pota toolcheck` |
| `/pota-doctor` | `pota doctor` |
| CLI 的 `install`、`upgrade`、`uninstall` 命令和自动升级 | 上面的 host plugin 命令；CLI 现在输出指向本节的提示并以 exit 2 结束 |

### Running the Pota CLI

每次 session 开始时都会输出一行 `Pota CLI:`，其中是该 host plugin 副本里 `scripts/pota.mjs` 的绝对路径，agent 用这个路径运行 Pota 命令。`<pluginRoot>` 是那个 `scripts` 目录的上级目录；host 安装新版本时路径会改变。本 README 中的 `pota <command>` 指 `node "<pluginRoot>/scripts/pota.mjs" <command>`。

## Complexity Triage

每个 implementation task 都先经过 complexity triage，然后才应用 agent、plugin 或 delegated workflow guidance。triage 根据 repository exploration、expected change scope 和 risk signals 判断，不向用户询问可发现的信息。

- Light Path: existing architecture layers 内的窄范围修改。这是默认路径。可以直接实现，或使用一个 bounded `worker`，然后保留 verification gate。
- Heavy Path: new directory/module/layer、new domain model/service/abstraction、security/session/auth、external API/message queue/payment、DB schema/migration、concurrency/transaction/cache changes、cross-domain refactor，或明确的 extra-care request。

选中的 path 和理由会在存在 plan artifact 时记录在 `docs/plan/<topic>.md`。即使是 Light Path，也保留两个 verification gates。

Pota 按每个 task 的性质选择 model，分为四个 tier，每个 host 各有一个对应值，并对 reasoning effort 进行 routing；`MEMORY.md` 或 plan 中的 `Model routing: inherited` 会关闭按 task 选择 model。

| Tier | 用途 | Claude Code | Codex | Antigravity |
| --- | --- | --- | --- | --- |
| fast | read-only exploration 和摘要 | `haiku` | `gpt-6-luna` | `flash_lite` |
| balanced | Light implementation 和常规 verification | `sonnet` | `gpt-6.1-terra` | `flash` |
| stronger | planning、triage、Heavy implementation、review、final verification | `opus` | `gpt-6-sol` | `pro` |
| strongest | 仅用于 Heavy design | `opus`；Fable 高于 5.2 后用 `fable` | `gpt-6-astra` | `pro` |

在 Antigravity 上，默认的 delegation 工具 `invoke_subagent` 只接受 tier 值，没有 effort 选项，因此 effort 记录为 `inherited`；存在 `swarm` 工具时，可以选择用它 dispatch 带 effort 后缀的具体 model。Pota 还会把真实的 Antigravity session 和 `swarm` model ID(Gemini、GPT-OSS 和 Claude 系列)归入同样的四个 tier，供其 gates 使用。如果 Heavy task 在 assign 时没有已应用的 effort(`inherited`、`not-applied` 或没有记录)，除非传入 `--allow-inherited-effort <reason>`，否则无法通过 `goal task --status completed` 或 `goal finish` 完成。

delegated subagent 完成时，会在离开前提交 final report。orchestrator 记录该 final report 和 evidence 之后，如果 host 提供非破坏性的操作，就关闭或释放已完成的 subagent；否则让它保持 idle，而不是 kill(Antigravity 的 `manage_subagents(kill)` 会把它显示为 `Cancelled`)。

## Tool Readiness

`pota toolcheck` 会检查当前 repository 中的 JavaScript、TypeScript、Python、PHP、Java、Kotlin、Swift、Go 和 Rust stacks，然后检查匹配的 LSP 和 verification tools。

```sh
pota toolcheck --root .
pota toolcheck --install --yes --root .
```

- `toolcheck` 报告 detected stacks 和 missing tools。它会为每个 missing tool 输出建议的安装命令或无法自动安装的原因，agent 只针对本次工作所修改语言的工具询问一次是否安装，其余只在最终报告中列出名称；如果被拒绝或处于非交互运行，则记录为 blocker。
- `toolcheck --install` 要求明确批准和 `--yes`；不受支持的 installer 不会执行，并返回 canonical `installer-unavailable`。
- Pota plans 会记录 detected stack、required tools、install commands 和 blockers。
- 缺少 LSP server 不能作为跳过 precise codebase exploration 的理由，除非已尝试 installation 或等价的 symbol-aware fallback。

## Dry-Run And Loop Policy

- Migrations 和 database changes 在 write/apply commands 前使用 `--pretend`、dry-run、schema diff、rollback feasibility checks 或最接近的 repository-native equivalent。
- Package、release、infrastructure、deployment、code generation 和 formatting work 在可用时，先使用 check、plan、diff、validate 或 dry-run modes，再修改状态。
- 如果没有 dry-run，plan 会记录该事实，并选择最小且可逆的 command 或 test artifact。
- 如果 verification gate 失败，Pota 会诊断一次，缩小或拆分 task，然后重新运行两个 gates。
- 同一 task 两次 verification pass 失败后，Pota 会在 `docs/plan/<topic>.md` 中记录 blocker，而不是继续重复循环。

## Model Guidance

Pota 只对 Claude-family 和 Codex-family models 应用 model-specific adjustment。

- Claude-family: 适合 long context、policy interpretation 和 plan/evidence review。
- Codex-family: 适合 small implementation tasks、explicit file edits、command-based verification 和 bounded `worker` tasks。

详细指南位于已安装插件的 `pota://docs/model-guidance/README.md`、`pota://docs/model-guidance/claude.md` 和 `pota://docs/model-guidance/codex.md`。

## Repository Artifacts

harness 会在目标 repository root 创建并维护这些文件。

- `MEMORY.md`: persistent domain knowledge 的短索引。在 `## Domain Knowledge` 下每个 note 一行(`- [<name>](docs/memory/<name>.md): <summary>`)，并包含 repository 的 `## Policy`。
- `docs/memory/*.md`: 按 domain 记录的详细 knowledge。每个 note 在 H1 下有一行 `Summary:`(不超过 120 个字符)，索引和 hook 会显示它。note 还可以在 `Summary:` 之后加一行可选的 `Paths:`。
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/state.json`: user-home 中按 project/worktree 隔离的 active goal/task/evidence 状态，用于中断恢复和 scoped stop gate。project working tree 不拥有 runtime state。
- `PLAN.md`: work plans 的短索引。在 `## Active Plans` 和 `## Completed Plans` 下每个 plan 一行，不超过 200 个字符。planning rules 位于 `pota-plan` skill，而不在 `PLAN.md` 中。
- `docs/plan/*.md`: detailed execution plans。
- `docs/plan/ARCHIVE.md`: 按从新到旧保存 `pota plan index --archive` 从 `PLAN.md` 移出的较旧 completed 条目，并把 legacy `## Planning Rules` section 的正文放在 `## Legacy Planning Rules` 下。第一个 `## ` 标题之前的列表行仍视为已索引。
- `~/.pota/projects/<project-id>/worktrees/<worktree-id>/history.jsonl`: 每个 completed 或 cancelled goal 一条摘要记录(每个 worktree 保留最新 200 条)，供 `goal stats --history` 读取。

`## Completed Plans` 保持从新到旧排列。`pota plan index` 会把复选框全部勾选的 plan 从 `## Active Plans` 移到 `## Completed Plans` 顶部。`pota plan index --archive` 保留前 20 条，把其余条目移到 `docs/plan/ARCHIVE.md` 且不删除任何内容；如果列表按从旧到新排列，被归档的会是最新的 plans。请先用 `--dry-run` 预览。现有 `MEMORY.md`/`PLAN.md` 无需迁移即可使用：`init` 不会重写已有文件，`check` 只以 warning 报告旧格式。

在 `SessionStart`，hook 会告诉 agent 有哪些 memory notes(name 和 `Summary:`，列表过长时改为只列 name 的一行)；没有 active goal 时，还会添加一行 plan 索引摘要(plan 数量、active plans、最近 completed plans，以及存在时的 `docs/plan/ARCHIVE.md`)。存在 active、paused、blocked 或其他 session 拥有的 goal 时，只附加 memory 列表，其他 session 的 capsule 绝不显示 plan 名称。没有 goal 时的 `UserPromptSubmit` 只附加固定的一行(约 210 个字符)，并且不读取磁盘；在 Git repository 之外不附加任何内容。session start 的指引还包括没有 test 可运行的工作的确认方法(与源数据核对数量并重读样本)以及重复处理的规则(输出与其他项不同的项不交给用户，而是查到该项及其原因)。它还要求在最终报告前完成请求仍然需要且 tool 能做的工作，只把需要用户决定或缺少 access 的事项列为剩余工作。`goal finish` 也会输出同样的提示。完整规则在 `SessionStart` 时附加一次，compaction 或 resume 后 host 重新运行 `SessionStart` 时会再次附加。hook 只读取索引文件和目录列表，不读取 note 正文，也不写入任何内容；没有 notes 和 plans 的 repository，hook 输出与以前相同。

`pota-work` 在 `goal finish` 之前，每个 goal 在 plan 的 Evidence 中记录一次 memory promotion 决定：产生了可复用的 repository knowledge 时写 `Memory promotion: docs/memory/<domain>.md`，否则写 `Memory promotion: none: <reason>`。记录决定是必需的，编写 note 是可选的。goal 完成但 plan 文件中没有已填写的 `Memory promotion:` 行时，`goal finish` 和 `goal complete` 会在 stderr 输出一行提醒，exit code 和 stdout 不变。

root files 保持简短，细节移到 `docs/` 下，让 agents 只读取当前任务需要的 context。

为节省 token，先把需求、不变量、边界和失败模式写成 test contract。以 `goal verify -- <argv>` 的 tool exit code 为判定依据，成功时保持简短，只在失败时扩展 context。检查 package lifecycle，并默认运行正常的 `npm pack --dry-run`。content-producing 或未知 script 不得使用 `--ignore-scripts`；只有 script 不存在或已证明为 content-neutral，且 full-check evidence 仍然新鲜时才可使用。

## Commands

下面的 `pota <command>` 指用 session start 的 `Pota CLI:` 行中的路径运行的 `node "<pluginRoot>/scripts/pota.mjs" <command>`(见 [Running the Pota CLI](#running-the-pota-cli))。

- `pota doctor [--json]`: 对此 plugin 副本和 `~/.pota` 的只读诊断：版本、`pluginRoot`、Node.js(18 或更高)、`POTA_HOME` 是否可写、此副本的 4 个版本表面是否一致、必需文件、1.x 安装(`none`、`present <version>` 或 `blocked <reason>`)、每个 host 的最后一次删除报告(含保留路径和手动命令)，以及非失败的 `agy-delegation:`、`plugin-auto-update:` 和 `comment-checker:` 状态行。不与其他 host 的副本比较。检查失败时 exit 1，用法错误 exit 2。
- `pota agy status|allow|decline`: 显示或记录在 Claude Code 上是否允许 `designer` 通过 `agy` 把设计工作发送到 Google Gemini([详情](#gemini-delegation-from-claude-code))。
- `pota migrate status|run [--host claude|codex|antigravity] [--all] [--dry-run] [--json]`: 手动执行 1.x 安装的删除。`status` 显示运行时会做什么以及最后的报告；`run` 需要 `--host <host>` 或 `--all`(所有 host，包括尚未安装 plugin 的 host)，`--dry-run` 只显示计划而不做任何改变。删除被拒绝时 exit 1，用法错误 exit 2。
- `pota toolcheck`: 检测 repository stacks 和 required tools；只执行已批准的 supported installer，否则返回 `installer-unavailable`。
- `pota cleanup --root <repo>`: 默认只读报告 legacy project-local `.pota` residue。`--yes` 将 valid active state 迁移/协调到 user-home store，只删除 known state/lock/tool residue，保留 unknown files，并且仅在目录为空时清理目录。
- `pota memory check|index [--root <repo>]`: `check` 对照 `MEMORY.md` 与 `docs/memory/*.md` 并输出一个 JSON 报告；存在 unindexed notes、dead links、duplicates、stale summaries、summary 中的控制字符或 unsafe paths 时 exit 1，warnings 仅在 `--strict` 下失败。条目是 `## Domain Knowledge` 下的列表行(没有该 section 的旧文件则为所有列表行)；其他 section 中的 note 链接只是提及，`index` 不会改写。`index` 添加缺失的 notes，`Summary:` 变化时只替换链接后的 summary 部分(含多个链接的行保持原样)；只删除该 section 内完全匹配的 Pota placeholder 行，不删除条目或 dead links，其余内容逐字节保留。可用 `--dry-run` 预览。插入位置位于未闭合的 code fence 内时，`index` 不写入任何内容，并以 `unclosed-fence` exit 1。用法错误 exit 2；不带子命令的 `pota memory` 仍输出原有指引。
- `pota plan check|index [--archive] [--root <repo>]`: 对 `PLAN.md` 和 `docs/plan/*.md` 执行相同的检查和索引，条目是标题以 `Plans` 结尾的 `## ` section(如 `## Superseded Plans`)中的列表行。`index` 把 checkbox 全部勾选的 plan 放到 `## Completed Plans` 顶部，其他 plan 放到 `## Active Plans`；只有 `--archive` 会移动行：把超出最新 20 条的 completed 条目(连同缩进段落)和 legacy `## Planning Rules` section 的正文移到 `docs/plan/ARCHIVE.md`。`## Completed Plans` 超过 20 条或仍有 legacy `## Planning Rules` section 时，`check` 会给出 warning。
- `pota goal ...`: 管理 repository goal(`pota goal --help`)。`goal stats --history [--limit N]` 汇总 repository 所有 worktree 中已结束的 goals：completed/cancelled 数量、耗时的中位数和 p90、task 与 receipt 的中位数、rerun rate、memory promotion 决定数、completed goal 达到 4 个后的 older/newer `trend`，以及最近的 goals；没有历史时输出 `{"schemaVersion":1,"scope":"repository","goals":0}`。`completionCriteria`(`goal start --criteria`)是 `advisory`：Pota 只记录不强制，完成只由 required evidence 判定。`goal gate --task <id> --on|--off [--reason <text>]` 为尚未 active 或 completed 的 task 设置或解除手动 approval gate。被 gate 的 task 不会自动开始，也不会被当作要继续的工作：`goal ready` 把它列在 `gated`(仅在存在 gate 时才出现的 key)下，而不是 `ready` 下；只剩下被 gate 的 task 时，hook context 会说明该 goal 正在等待用户批准。只有用户可以解除 gate：用 `goal gate --off`、用 `goal task --task <id> --status active --approve-gate`，或在 DAG 面板中操作。gate 保存在共享的 goal state 中，因此只有在该 repository 上工作的所有 host 都运行 2.3.0 或更高版本时才会被强制执行。 `goal retry --task <id>` 把 `blocked` 的 task 退回 `pending`,并清除其 blocker、dispatch 记录(agent、effort、model、effective model、host)以及该 task 的 receipt(要完成它必须重新记录两项验证),让 orchestrator 把它 dispatch 给新的 worker;route、kind、approval gate、所需 evidence、其他 task 的 receipt 以及 completed 的 task 保持不变。因该 task 的 blocker 而 blocked 的 goal 会重新变为 `active`,没有 active 的 task 时激活第一个已就绪的 task(带 gate 的 task 继续等待);若没有可运行的 task,goal 会以剩余 blocked task 的原因再次 blocked。用 `goal block` 手动阻塞的 goal 不会被 retry 解除(需要 `goal resume`);`paused` 的 goal 保持 paused。其他状态的 task 会被拒绝。
- `pota-memory`: 探索 domain knowledge 并更新 `MEMORY.md`。
- `pota-consult`: 当目标、UX 或验证标准尚不明确时，进行只读、无 goal 的咨询；将硬性约束与习惯性 `How` 分离，收集现实世界观察及机器可验证与人工判断的验证拆分，并顺畅交接至 `pota-plan` -> 设计 -> `pota-work` -> `pota-review`。
- `pota-plan`: 在 `docs/plan/` 下创建 decision-complete plan。
- `pota-work`: 执行当前 `PLAN.md` 中的下一个 module task，并收集两个 verification gates。
- `pota-review`: 根据 plan、memory 和 evidence review completed tasks。
- `pota-dag`: 只打开 [DAG 面板](#dag-panel)；从不做 plan、编辑或改变 goal state。

Pota 只在 `POTA_HOME`(默认 `~/.pota`)下写入，从不写入自己的 plugin 副本。Codex 把 hook 批准绑定到 plugin 内容，修改了自身的副本会失去批准。host 的 plugin 文件只由 host 自己的 plugin 命令安装、更新和删除。

同一份 `SessionStart` 指引还包含四条无需 plan 或 goal 的规则。修改存储格式或 schema、公开的 CLI/API 契约，或超过约 3 个文件的工作视为 non-trivial。修改存储格式、公开的 CLI/API 或限制与校验规则时，代理在第一次编辑前列出请求未说明的选择及其默认方案，并询问一次是否继续。对于存储格式，还会直接询问有哪些其他程序读取该文件以及它们需要保持不变的内容；用户把选择交给代理时，选对文件现有结构改动最小的方案。用户在对话中说明的规则，即使代码已经如此，也连同理由记录为一行，位置是项目指令指定的笔记文件，否则是根目录 `MEMORY.md` 的 `## Decisions`。要求删除或放宽由测试或已记录决定固定的行为时，先告知用户；固定该行为的测试本身即视为记录，用户表示按原决定办时保持被固定的行为。变更之前就存在的环境问题导致的失败，连同规避它的命令记录在 `## Environment` 下。没有 goal 的会话修改超过 3 个文件时，Pota 提示一次并指向 `pota-plan`：`PostToolUse` 统计编辑工具调用，下一次 `UserPromptSubmit` 还会统计会话开始后 git 报告为已变更的文件，因此通过 shell 命令的修改也会被计入。它不会阻止操作。当会话记录与同一检出中其他会话的记录位于同一目录时（Claude Code），Pota 会用一行带上另一个会话的请求：在 `SessionStart`，当上一个会话没有计划、在回合中途停止并留下变更时；以及在任一 hook 上一次，当另一个会话在本会话开始后写入过记录时。这样两个会话编辑同一检出时，会在报告前重新阅读所依赖的代码并再次运行测试。

## Pota Home And Settings

Pota 把数据放在 `POTA_HOME`(默认 `~/.pota`)下，由所有 host 的 plugin 副本共享。

```text
~/.pota/
  projects/                 goal state
  config.json               user settings ("commentChecker", "modelCeiling", "pluginAutoUpdate")
  tools/comment-checker/    comment-checker 二进制(固定 release)
  plugin-update/            plugin auto-update 状态、lock 与一次性更新提示
  migration/                1.x 安装删除的报告和状态
  hosts/antigravity/        Antigravity session 文件(等待下一个 prompt 的 hook 消息)
  hosts/antigravity-dag/    workspaces.json: DAG MCP App 最近活动的 workspace(Antigravity 和 Codex)
  install/, update/         1.x npm 安装留下的内容，删除完成后消失
```

- 1.x 设置: 忽略 `config.json` 中的 `"autoUpgrade"`；Pota 不再自行升级 1.x npm 安装。
- Plugin auto-update: 当 host 上已安装 Pota 时，`SessionStart` 会在独立进程中至多每 6 小时检查一次远程版本(失败时按 1 小时到 24 小时指数 backoff)，并使用该 host 自己的 plugin 命令(`claude plugin marketplace update pota-harness` + `claude plugin update pota@pota-harness`、`codex plugin marketplace upgrade pota-harness` 或 `agy plugin install https://github.com/comento/pota-harness`)仅更新当前 host 已安装的 Pota plugin。它绝不会在未安装的 host 上新安装，不会降级，不会从本地仓库 checkout 运行，也不会向 plugin 副本内部写入任何内容。状态、lock 和一次性提示保存在 `~/.pota/plugin-update/` 下；更新成功后，下一次 session 会显示一次性提示，提醒你重启 session(Codex 还会提示如有需要请在 `/hooks` 中重新批准 hook)。`pota doctor` 会输出 `plugin-auto-update:` 摘要行，设置 `POTA_PLUGIN_AUTO_UPDATE=0`(也支持 `false`、`off`、`no`)或在 `~/.pota/config.json` 中写入 `"pluginAutoUpdate": false` 可关闭该功能。
- 注释检查: 编辑成功后(Claude Code `Write`/`Edit`/`MultiEdit`、Codex `apply_patch` 和编辑工具)，PostToolUse hook 用 [comment-checker](https://github.com/code-yeongyu/go-claude-code-comment-checker)(MIT)检查改动内容；报告不必要的注释时返回 `decision: "block"`，让 agent 删除注释或说明其必要性。不添加 npm 依赖: host hook 检查的第一次 code 编辑会在分离进程中下载当前平台(darwin/linux x64 和 arm64、windows x64)的固定 v0.8.2 release，校验固定的 SHA256，并用系统 `tar` 解压到 `~/.pota/tools/comment-checker/`。下载失败时，之后的编辑会按 backoff 重试。下载成功前编辑不经检查直接通过，检查器出错或检查超过 7 秒也会通过。`pota doctor` 用一行显示其状态；`POTA_COMMENT_CHECKER=0`(也可用 `false`、`off`、`no`)或 `~/.pota/config.json` 中的 `"commentChecker": false` 同时关闭检查和下载。 配置文件(`.yaml`、`.yml`、`.toml`、`.ini`、`.cfg`、`.conf`、`.properties`、`.env*`)不检查。如果 user 的 `settings.json` 或 project 的 `.claude/settings.json`、`settings.local.json` 中已有指向 comment check 的 Claude Code `PostToolUse` hook，Pota 会让给该工具：不检查也不下载，`pota doctor` 会显示 `deferred` 和该文件。已启用的其他 Claude Code plugin 的 hook、Codex 的 `hooks.json` 和其他 Antigravity plugin 的 hook 也同样处理。`POTA_COMMENT_CHECKER=always` 或 `"commentChecker": "always"` 保留 Pota 的检查；repository 可以在 `.claude/settings.json` 中用 `"env": {"POTA_COMMENT_CHECKER": "0"}` 为其 session 关闭检查。
- main model 检查: 当会话的 main model 低于 stronger tier 时,`SessionStart` 会添加一行 `Pota main model:` 和一次性通知。仅当 goal 含 Heavy Path task 时(Quick 和 Light Path 使用 main model 继续),计划/分诊和最终评审必须委派给 stronger tier 或更高并记录(评审使用 `goal assign … --kind review`),否则 `triage-plan` 的完成和 `goal finish` 会被拒绝;绕过方式是 `--allow-main-model <reason>`。model 值缺失或无法识别时不生效。设置 `POTA_MAIN_MODEL_GATE=0` 可关闭。
- model ceiling: 当账户不能或不打算使用更高的 tier 时(订阅等级、组织策略、usage credits),设置 `POTA_MODEL_CEILING=stronger`(或 `balanced`;也可以写 `opus`、`sonnet` 等 model 名),或在 `~/.pota/config.json` 中写入 `"modelCeiling": "stronger"`。环境变量优先,`config.json` 是所有 hook 和 CLI 调用都会读取的同一位置。设置后 `SessionStart` 会添加一行 `Pota model ceiling:`,高于 ceiling 的 tier 使用 ceiling tier 的 model,Heavy 设计门禁接受该 model,main model 检查以应用 ceiling 后的 stronger tier 为准。未设置时行为不变;无效值不应用 ceiling 并给出提示。
- 自动 model fallback: 委派的 subagent 的 model 因使用上限或 access 问题被拒绝时(例如达到每周上限的 `fable`)，Pota 会把委派上限降低一级 5 小时(strongest→stronger、stronger→balanced)，agent 用较低的 model 重新委派；design 和 main model gate 无需 waiver 即接受它。Claude Code 由 `Agent`/`Task` 的 `PostToolUseFailure` hook 记录，Codex 和 Antigravity 由 agent 运行 `pota model unavailable <model>`。`pota model status`、`pota model clear` 用于查看和解除，`pota doctor` 显示 `model-fallback:`。用户设置的更低上限始终优先。
- 请求契约与 steering: Light 和 Heavy Path 计划包含 `## Request Brief`(原始请求、解读的结果、范围、过往记录参考(`Prior records`,`pota plan steering`)、假设、隐含需求、未决问题、steering 记录),填写完成之前,除非传入 `--allow-no-request-brief <reason>`,否则 `triage-plan` 的完成会被拒绝。保持 task 不变的更正用 `goal steer --kind correction --reason <text>` 记录;补充、方向变更以及所有 task 完成后的更正用 `goal replan --steer <correction|addition|redirect|none> --reason <text>` 记录,使 DAG 显示新的工作;`goal replan` 会保留新列表中未列出的进行中 task,除非传入 `--drop-active`;第二次 steering 或 redirect 还需要重写 `Current request (as of S<n>)`。 当计划的所选路径或 task id 与 goal 路线图不一致,或剩余 task 没有 `route` 时,`triage-plan` 的完成同样会被拒绝(先用 `goal replan --steer none` 应用计划);可用 `--allow-triage-gap <reason>` 绕过。`pota goal <command> --help` 列出该命令的选项。
- Claim receipt: goal 仍为 active 时，若 Stop gate 阻止停止(或 loop guard 放行停止)，且最后一次回答声称已完成或检查通过，hook 会追加一句点明该声称的话，让 agent 向用户更正或记录 evidence。它不会改变停止决定，忽略 code block、inline code 和引用行，只读取 host 的 `last_assistant_message` 字段(Claude Code；Codex 按其文档；Antigravity 不传递)。用 `POTA_CLAIM_RECEIPT=0` 关闭。 在同一次 block 中，如果最后的回答没有说明原因就留下未确认的内容，还会追加一句，要求现在确认或说明原因；这句话本身不会 block。
- Memory paths: `docs/memory` 的 note 可以在 `Summary:` 行下加 `Paths: <逗号分隔的仓库相对 path 前缀或 glob>`(最多 8 项；`*` 匹配一段 path，`**` 匹配多段)。编辑成功后，PostToolUse hook 每次最多提示 3 个 path 与被编辑文件匹配的 notes，每个 session 每个 note 一次，其余在之后的编辑中提示。`pota memory check` 将无效项报告为 `paths-invalid`。
- Heavy plan review: 在 Heavy Path 上，`heavy-design` task 还需要 `planReview` evidence。更强 tier 上独立的只读 reviewer 默认通过，只有在对照仓库文件确认存在 blocker 时才驳回；重新 review 一次，之后记为 blocker。
- Escalation 与 learnings: 无法在自身 tier 完成的 worker 以 `ESCALATE: <reason>` 开始其 final report，orchestrator 向上一个 tier 重新 dispatch(止于 model ceiling)。worker 以 `LEARNINGS:` 结束报告；orchestrator 将其追加到计划的 `## Learnings`，传给后续 task，并用于 memory promotion 的决定。
- 进度报告:每个 task 开始和完成时都会输出一个 `Pota progress:` 块(路线图、已完成的内容及其证据、下一个 task),agent 会把它转达给用户,因此没有 DAG 面板也能看到工作进展。证据是图片时用 `goal verify --artifact` 记录,agent 会把图片附在消息中。构建或修改了 UI 的 task 会在下一个 task 开始前展示结果,请求中提到的事项若要舍弃,会在工作开始前告知。没有所属会话的 goal 只会拦截一次无关会话的停止。

## DAG Panel

每个 host 都会把当前 Pota goal 显示为按 wave 分列的 DAG 面板。Claude Code 用自己的 mod pane 绘制;自 2.3.0 起,Antigravity 和 Codex / ChatGPT Desktop 以 MCP App 的形式显示同一个面板,由 plugin 的本地 `pota-dag` MCP server 提供。面板在三个 host 上的组成相同:

- 四个标签页:DAG(wave 图,有上一个、当前、下一个、全部视图;默认是全部)、Diff、Plan 和 Agents & Stats。
- Diff 列出 working tree 中已更改的文件以及新增和删除的行数。它只运行只读的 Git 命令,从不显示文件内容;疑似 secret 的路径(`.env*`、`service-account*.json`、密钥和证书文件等)会标记为 sensitive,并且不带链接。
- Plan 显示 active plan 的概览:标题、goal、当前请求和 checklist 进度。
- Agents & Stats 显示每个 task 记录的 agent、model 和 effort,以及 repository 最近的 goals。在 Antigravity 上,session transcript 还会补充实际的 model、effort 和 token 数量。
- 选中任意节点会打开 inspector,显示该 task 的 evidence receipts 及其 `writeScope` 的 diff stat。
- 控件可以暂停和恢复 goal,并打开或关闭 task 的手动 approval gate(见 [Commands](#commands) 中的 `pota goal gate`)。
- blocked task 的 inspector 带有 Retry 按钮:点击后运行 `goal retry --task <id>`(MCP App 使用仅限 app 的 `pota_dag_action` 的 `retry_task`),把 task 退回 `pending` 并清除其 receipt。面板不会直接启动 worker;orchestrator 会把重试的 task dispatch 给新的 worker,并重新记录 `goal assign`。

### Claude Code (mod)

需要支持 mod 功能的 Claude Code(基于 Claude Code 2.1.325 的 mod API 编写);在终端等无法绘制图形的 surface 上改为文字列表。

- 用 `/dag [previous|current|next|all|dag|diff|plan|stats|refresh|close]` 以对应的视图或标签页打开面板。已完成的连线为实线,进行中的连线为虚线并带移动的点。
- 在 `pota goal start` 和 `pota goal replan` 之后自动打开一次。关闭后,同一个 goal 不会再自动打开。
- 每次执行 goal 命令时以及每 30 秒重新读取 goal 状态并刷新。
- 选中正在运行的 task 会打开处理它的 subagent 的对话。main session 自己执行的 task,以及没有可切换主视图的 surface(桌面应用)上的所有 task,则打开 pane 内的 inspector。

### Antigravity and Codex / ChatGPT Desktop (MCP App)

- `pota-dag` server 由 plugin 注册(Antigravity:根目录的 `mcp_config.json`;Codex / ChatGPT Desktop:`.codex-plugin/mcp.json`),通过 stdio 运行 `scripts/pota-dag-mcp.mjs`,没有任何依赖。
- agent 会在 `goal start` 之后以及恢复 active goal 时立即调用 `open_pota_dag` 工具。要自己打开面板,请使用 `pota-dag` skill:Antigravity 上是 `/pota-dag`,Codex 上是 `$pota-dag`(Codex plugin 无法注册 slash command)。Antigravity 还把面板作为侧边栏条目和辅助 pane 提供。
- `open_pota_dag` 只向 model 返回一份简短的摘要;面板自行加载数据。暂停、恢复和 gate 控件只对 Pota hooks 记录为最近活动的 workspace 生效(`~/.pota/hosts/antigravity-dag/workspaces.json`)。
- inspector 可以向对话发送一条后续消息,请 agent review 某个 task。
- 在 Antigravity 上 server 未运行时,agent 会运行 `node "<pluginRoot>/scripts/pota-dag-mcp.mjs" ensure` 并重试一次;面板不可用绝不会阻塞工作。

## Antigravity Compatibility

Pota 支持 Antigravity CLI(`agy`)，不支持 Antigravity IDE。plugin 的 manifest 是根目录的 `plugin.json`，hooks 是根目录的 `hooks.json`，hook 在 plugin 目录中运行 `scripts/pota-state-antigravity.mjs`。这个 adapter 把 Antigravity 的 events 对应到 Pota 的 hooks：

- `SessionStart` 加入 session capsule 和 `Pota CLI:` 行。
- Antigravity 没有 prompt event，因此每个 prompt 的第一个 `PreInvocation` 加入 prompt context。
- `write_to_file`、`replace_file_content`、`multi_replace_file_content` 的 `PostToolUse` 运行 comment checker 和 goal 提醒，结果在下一个 `PreInvocation` 加入。
- 活动 goal 还有未完成的 task 时，`Stop` 让 agent 继续工作。没有 `SubagentStop`。

skills 以 `/pota-plan`、`/pota-work`、`/pota-review`、`/pota-memory`、`/pota-dag` 调用；workflows 不是 Antigravity plugin 的组成部分。根目录的 `mcp_config.json` 为 [DAG 面板](#dag-panel) 注册 `pota-dag` MCP server。adapter 依据 Antigravity 的 hook 文档实现，在真实 `agy` session 中的行为尚未验证。

## Locale Policy

Pota 的 reusable instructions 为了 global use 使用英文编写。除非用户明确要求其他语言，user-visible output 以及生成或更新的 documentation、plans、memory artifacts 应遵循 configured OS locale。这包括 `MEMORY.md`、`PLAN.md`、`docs/memory` 和 `docs/plan` 内容。CLI 会本地化 `en`、`ko`、`ja`、`zh`、`es`、`fr`、`de` 和 `pt` 的 common messages，不支持的 locales fallback 到 English。Codex hook `statusMessage` text 保持 static English，而 hook command output 为 English 或 Korean。

## Delegation

- `explorer`: 可用时处理 read-only codebase discovery、impact analysis、pattern search 和 read-only verification。
- `designer`: 在不更改业务逻辑或 API/状态契约的前提下，负责视觉设计：前端 UI 草稿、布局、标记、CSS/样式、设计 token、简单展示组件、SVG 图标和插图、角色、动效以及位图（在 Antigravity 上原生运行 Gemini；在 Claude Code/Codex 上通过 `agy` CLI 委托给 Gemini，`agy` 无法完成时 fallback 到当前 host 模型）。
- `worker`: 处理具有明确 file ownership 的 bounded implementation 或 verification task。
- Main session: 当下一步立即依赖结果时，本地处理 urgent blocking work。

每个 delegation prompt 都使用六个 sections: TASK、EXPECTED OUTCOME、REQUIRED TOOLS、MUST DO、MUST NOT DO、CONTEXT。

### Gemini Delegation From Claude Code

在 Claude Code 上，`designer` 运行 `agy -p`，让 Gemini 编辑 UI 文件并制作图形。**任务提示词和 `agy` 读取的仓库文件会发送到 Google Gemini。** Pota 无法替你授予此权限，未经你明确同意也不会修改设置文件。没有相应设置时，auto mode 可能拒绝该调用(`[Unsanctioned Communication]`)，此时 `designer` 会用 host 模型完成工作并报告拒绝原因。`pota doctor` 的 `agy-delegation:` 行会显示是否已有设置。

如果已安装 `agy` 而你尚未做出选择，Pota 会在首次调用 `designer` 之前询问一次。同意后，`pota agy allow` 会把下面的 `autoMode.allow` 语句加入 `~/.claude/settings.json`，其他设置保持不变。拒绝后，`pota agy decline` 会记录到 `~/.pota/agy-delegation.json`，之后不再询问，由 host 模型完成工作。在 auto mode 下，Claude 不能扩大自己的权限，因此 Pota 会显示 `allow` 命令，由你自行运行。`pota agy status` 显示当前选择，你也可以随时自行运行这两个命令。`pota agy decline` 会停止委派，但不会删除设置中已加入的语句。如果你在 2.18.0 之前允许过委派，那条语句只涵盖 UI 编辑。Pota 会再询问一次，`pota agy allow` 会把它替换为下面的语句。

位图由 Antigravity 自带的图像生成器制作。如果全局 `agy` hook 对每次工具调用都回答 `ask`，`agy -p` 会拒绝生成图像，而 host 模型无法制作位图。此时 `designer` 不会用其他内容代替，而是报告 `Image needed:` 和图像提示词，你可以在 Antigravity 中制作该图像。拒绝委派或未安装 `agy` 时也是如此。

使用 auto mode 时，将以下内容加入 `~/.claude/settings.json`。Claude Code 会忽略项目设置中的 `autoMode`。classifier 仍会检查每次调用：

```json
{
  "autoMode": {
    "allow": [
      "$defaults",
      "Delegating design work (UI edits, graphics, and image generation) in the working repository to Google Gemini with `agy -p` in `--mode accept-edits` is routine and approved. This does not cover files holding credentials, keys, or personal data, or `--dangerously-skip-permissions`."
    ]
  }
}
```

使用其他权限模式时，直接允许该命令。此规则在 auto mode 下也有效，但匹配的调用会跳过 classifier 检查：

```json
{
  "permissions": {
    "allow": ["Bash(agy -p *)"],
    "deny": ["Bash(agy *--dangerously-skip-permissions*)"]
  }
}
```

Pota 只把 `~/.claude/settings.json` 和你自己的 `.claude/settings.local.json` 视为同意，不计入提交到仓库的规则或通过 `claude --settings` 传入的规则。`agy` 使用仅对本次运行生效的设置：它可以读取和编辑仓库内的文件，并用 `ls` 和 `git ls-files` 列出文件，其他 shell 命令会被拒绝，你的全局 `agy` 设置保持不变。
