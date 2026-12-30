# @zerodegress/dsh-smart-auto-review

[中文](README.md) | English

A deterministic + context-aware auto-approval plugin for DeepSeek Harness (DSH) that replaces the official `@deepseek-ai/dsh-experimental-auto-review`. Requires DSH `0.4.0-rc.1` or later. Starting with DSH 0.4.1-alpha.1, its client half registers the Auto mode presentation and risk confirmation copy with the permission-mode UI so the Auto option stays visible on Web and Desktop.

## Key Features

- **L0 deterministic rules**: Zero-LLM-cost evaluation in order: hard-deny patterns → read-only/search tool allowlist → safe Bash prefix allowlist. Built-in read-only tools, `web_search` / `web_fetch`, `search_web` / `fetch`, and read-like MCP tools are allowed by default; chained/piped unsafe commands, substitutions, redirections, subshells, and unsafe `git`/`rg` flags never bypass L0.
- **Trust-bounded context builder**: Builds strictly budgeted, secret-redacted XML sections for `<trusted_user_intent>` (first + recent real user messages), `<workspace_context>`, `<prior_human_approvals>`, `<untrusted_agent_context>` (assistant plan + recent tool output summaries), and `<pending_tool_call>`.
- **Independently routed L1 reviewer**: Supports dedicated `reviewerProvider` / `reviewerModel`; omits `temperature` unless explicitly configured; enforces `maxTokens` and timeout fail-closed behavior; strips `<think>` blocks and code fences; retries once on invalid JSON output only.
- **Structured rejection feedback & guidance**: Every denial begins with `[AUTO-APPROVAL REJECTED]`, clearly states it is not a human rejection, and includes layer, risk, reason, optional suggestion, and next steps. A concise 4-line protocol section is injected only when the active session preset is `auto`.
- **Degradation & audit logging**: Supports `onL1Deny` and `onL1Error` (`'deny'` or `'ask'`, honoring the session's effective approval policy). Writes best-effort redacted JSONL entries to `$DSH_HOME/logs/smart-auto-review.log`.
- **Safe disposal**: Never rewrites persisted session presets to `danger-full-access` on dispose or process exit.

## Build and Test

```bash
pnpm install
pnpm --filter @zerodegress/dsh-smart-auto-review run typecheck
pnpm --filter @zerodegress/dsh-smart-auto-review run build
pnpm --filter @zerodegress/dsh-smart-auto-review run test
```

## Installation

### Local link install

```bash
dsh plugin --profile web add link:<path-to-packages/smart-auto-review>
```

### Git market index install

Add `git+https://github.com/zerodegress/dsh-plugins.git` as an index source in DSH and install `@zerodegress/dsh-smart-auto-review` from Discover.

## Configuration and Disabling the Official Reviewer

This package's `cordis.patch.yml` already disables `auto-review` and inserts `smart-auto-review`. Disabling the official row also keeps its client contribution out of the boot graph, so this package's client half owns the Auto permission-mode presentation and risk confirmation. If your profile also installs `@deepseek-ai/dsh-experimental-auto-review`, add the snippet below to your profile's `cordis.patch.yml` to guarantee the official row stays disabled regardless of bundle order and historical `auto` sessions restore cleanly:

```yaml
- id: auto-review
  disabled: true
- id: smart-auto-review
  config:
    claimOfficialAutoPreset: true
    injectAgentGuidance: true
    reviewerProvider: openai-compatible
    reviewerModel: <reviewer-model-id>
    maxTokens: 512
    reviewerTimeoutMs: 15000
    onL1Deny: deny
    onL1Error: ask
    trustedPaths:
      - /path/to/trusted/workspace
    extraHardDenyPatterns: []
    auditLog: true
```

## Differences from Official Auto in DSH 0.4.1-alpha.1

Starting with DSH 0.4.1-alpha.1, official Auto reviews all tool calls of one model response together, stops the whole group when any call is denied, and reviews `run_code` as a whole. This plugin keeps per-call review: it skips the outer `run_code` call and reviews each inner tool call separately; native tool calls are also reviewed separately. On DSH 0.4.0-rc.1, which has no `permissionModes` client service, this package's client half stays inactive and the built-in UI shows Auto.

## Options and Tuning

| Option | Default | Description |
|---|---|---|
| `claimOfficialAutoPreset` | `true` | Claims the native `auto` preset via `ctx.permissionPresets.registerAuto`. |
| `injectAgentGuidance` | `true` | Injects the 4-line `[AUTO-APPROVAL REJECTED]` protocol only when the active preset is `auto`. |
| `allowTools` | Built-in read-only/search tools | Exact tool allowlist (`read`, `glob`, `grep`, `ls`, `web_search`, `web_fetch`, `session_*`, `ask_user_question`, etc.). |
| `allowToolPatterns` | `['^mcp__.*(search\|fetch\|read\|get\|list)']` | Regex allowlist for read-like MCP tools. |
| `allowBashPrefixes` | `git status`/`diff`/`log`/`show`/`rev-parse`, `ls`, `pwd`, `rg`, `wc`, etc. | Safe Bash prefixes allowed only after shell syntax safety checks pass. |
| `hardDenyPatterns` | 7 built-in rules | Covers root/HOME recursive deletes, block-device writes, download-pipe-shell, credential exfiltration, fork bombs, recursive system permission wipes, and reverse shells. |
| `extraHardDenyPatterns` | `[]` | Additional hard-deny regexes appended to built-in rules. |
| `userIntentBudgetChars` | `4000` | Character budget for `<trusted_user_intent>`. |
| `recentUserMessages` | `4` | Recent real user messages retained in addition to the first user message. |
| `assistantPlanChars` | `1500` | Budget for recent assistant plan text in `<untrusted_agent_context>`. |
| `includeToolOutputSummaries` | `true` | Include truncated, redacted recent tool output summaries. |
| `toolOutputSummaryChars` | `600` | Per-entry tool output summary cap. |
| `toolOutputTotalChars` | `2400` | Aggregate tool output summary cap. |
| `recentToolCalls` | `6` | Number of recent completed tool calls included as context. |
| `priorApprovalsCount` / `priorApprovalsBudgetChars` | `8` / `1200` | Prior human approval entry count and character budget. |
| `maxContextChars` | `12000` | Strict overall character limit sent to the L1 reviewer. |
| `trustedPaths` | `[]` | User-configured trusted paths surfaced in `<workspace_context>`. |
| `reviewerProvider` / `reviewerModel` | Unset (inherit session model) | Dedicated L1 reviewer route; configure both together or omit both. |
| `reviewerTemperature` | Unset | Omitted from LLM requests unless explicitly configured. |
| `reviewerReasoningEffort` | Unset | Optional reasoning effort forwarded to the reviewer route. |
| `maxTokens` | `512` | Output token limit for L1 reviewer calls. |
| `reviewerTimeoutMs` | `15000` | Reviewer call timeout in ms (fails closed as `L1-error`, no retry). |
| `onL1Deny` | `'deny'` | `'deny'` returns structured denial feedback; `'ask'` escalates to human approval unless effective approval policy is `never`. |
| `onL1Error` | `'deny'` | Fallback behavior on L1 errors or timeouts (`'deny'` or `'ask'`). |
| `auditLog` / `auditLogPath` | `true` / `$DSH_HOME/logs/smart-auto-review.log` | Enables and locates the local JSONL audit log. |

## Security and Auditing

- Feedback messages, review context, and audit records redact common credentials (such as `Bearer <token>`, `sk-...`, URL passwords, and PEM private keys) using `REDACTED` markers.
- Internal L1 reviewer errors are recorded only in the local audit log and never injected into the session transcript.
- `<untrusted_agent_context>` is treated strictly as continuity reference and cannot authorize destructive actions or expand user-granted scope.
