# @zerodegress/dsh-smart-auto-review

中文 | [English](README_EN.md)

DeepSeek Harness（DSH）的确定性 + 富上下文自动审批插件，用于无缝替代官方 `@deepseek-ai/dsh-experimental-auto-review`。需要 DSH `0.4.0-rc.1` 或更高版本。自 DSH 0.4.1-alpha.1 起，客户端半部会向权限模式界面注册 `auto` 的展示与风险确认文案，使 Auto 选项在 Web/Desktop 中保持可见。

## 核心能力

- **L0 确定性规则引擎**：零 LLM 成本，按“硬拒绝 → 只读/搜索工具白名单 → 安全 Bash 前缀白名单”判定；默认放行内置只读工具、`web_search` / `web_fetch`、`search_web` / `fetch` 及常见只读 MCP 工具，带 `&&`/`||`/`;`/`|`（含非安全命令）、命令替换、重定向、子 shell 或危险旗标的命令不会绕过 L0。
- **防注入富上下文构造器**：提取首条与最近 N 条真实用户意图（`<trusted_user_intent>`）、工作区信息（`<workspace_context>`）、历史人工审批结果（`<prior_human_approvals>`）、助手计划与近期工具输出摘要（`<untrusted_agent_context>`）以及待审调用（`<pending_tool_call>`），严格遵守字符预算与密钥脱敏。
- **独立路由 L1 审查器**：支持独立配置 `reviewerProvider` / `reviewerModel`；默认不传 `temperature`（仅显式设置时传入），显式限制 `maxTokens`，支持超时 fail-closed，JSON 容错剥离 `<think>` 与代码围栏，解析失败自动重试 1 次。
- **结构化拒绝反馈与提示词指引**：拦截结果以 `[AUTO-APPROVAL REJECTED]` 开头并声明非人类拒绝，包含拦截层级、风险等级、原因、替代建议与行动指引；仅在 `auto` 预设下向主模型注入 4 行极简协议提示。
- **降级与审计**：支持 `onL1Deny` / `onL1Error` 配置为 `'deny'` 或 `'ask'`（遵循会话审批策略）；best-effort 写入脱敏 JSONL 审计日志到 `$DSH_HOME/logs/smart-auto-review.log`。
- **安全生命周期**：插件卸载或进程退出时**不会**把任何会话的持久化预设改写为 `danger-full-access`。

## 构建与测试

```bash
pnpm install
pnpm --filter @zerodegress/dsh-smart-auto-review run typecheck
pnpm --filter @zerodegress/dsh-smart-auto-review run build
pnpm --filter @zerodegress/dsh-smart-auto-review run test
```

## 安装

### 本地路径安装（推荐开发调试）

```bash
dsh plugin --profile web add link:<path-to-packages/smart-auto-review>
```

### Git 索引源安装

在 DSH 的插件索引源中添加 `git+https://github.com/zerodegress/dsh-plugins.git`，然后从 Discover 安装 `@zerodegress/dsh-smart-auto-review`。

## 配置与禁用官方插件

本包的 `cordis.patch.yml` 已内置禁用 `auto-review` 并插入 `smart-auto-review`；官方行禁用后，其客户端贡献也不会加载，Auto 权限模式的展示与风险确认由本包客户端半部接管。若你的 profile 同时安装了官方 `@deepseek-ai/dsh-experimental-auto-review`，可在 profile 的 `cordis.patch.yml` 中显式禁用官方行并按需覆盖配置（避免 bundle 加载顺序影响接管，确保历史 `auto` 会话正常恢复）：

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

## 与 DSH 0.4.1-alpha.1 官方 Auto 的差异

DSH 0.4.1-alpha.1 起，官方 Auto 按一次模型回复审查全部工具调用，任一调用被拒绝即停止整组，并把 `run_code` 作为整体审查。本插件保持逐调用审查：跳过外层 `run_code` 调用，其内部每个工具调用分别审查；原生工具调用也分别审查。DSH 0.4.0-rc.1 没有 `permissionModes` 客户端服务时，本包的客户端半部不激活，由内置界面显示 Auto。

## 常用参数与调优

| 参数 | 默认值 | 说明 |
|---|---|---|
| `claimOfficialAutoPreset` | `true` | 通过 `ctx.permissionPresets.registerAuto` 接管原生 `auto` 预设。 |
| `injectAgentGuidance` | `true` | 仅在当前会话预设为 `auto` 时注入 4 行 `[AUTO-APPROVAL REJECTED]` 协议提示。 |
| `allowTools` | 内置只读/搜索工具列表 | 精确工具名白名单，含 `read`、`glob`、`grep`、`ls`、`web_search`、`web_fetch`、`session_*`、`ask_user_question` 等。 |
| `allowToolPatterns` | `['^mcp__.*(search\|fetch\|read\|get\|list)']` | 工具名正则白名单，放行常见只读 MCP 工具。 |
| `allowBashPrefixes` | `git status`/`diff`/`log`/`show`/`rev-parse`、`ls`、`pwd`、`rg`、`wc` 等 | 仅在通过 shell 语法安全检查后生效的安全 Bash 前缀。 |
| `hardDenyPatterns` | 7 类内置高危规则 | 覆盖根目录/HOME 递归删除、块设备破坏性写入、下载管道执行、凭据外泄、fork 炸弹、系统权限递归修改、反弹 shell。 |
| `extraHardDenyPatterns` | `[]` | 在内置规则之外追加的自定义硬拒绝正则。 |
| `userIntentBudgetChars` | `4000` | `<trusted_user_intent>` 字符预算。 |
| `recentUserMessages` | `4` | 除首条用户消息外额外保留的近期真实用户消息数。 |
| `assistantPlanChars` | `1500` | `<untrusted_agent_context>` 中助手近期计划文本预算。 |
| `includeToolOutputSummaries` | `true` | 是否包含经截断和脱敏的近期工具输出摘要。 |
| `toolOutputSummaryChars` | `600` | 单条工具输出摘要字符上限。 |
| `toolOutputTotalChars` | `2400` | 全部工具输出摘要总字符上限。 |
| `recentToolCalls` | `6` | 纳入参考的近期已完成工具调用数。 |
| `priorApprovalsCount` / `priorApprovalsBudgetChars` | `8` / `1200` | 历史人工审批记录条数与字符预算。 |
| `maxContextChars` | `12000` | 发送给 L1 审查器的总上下文严格上限。 |
| `trustedPaths` | `[]` | 写入 `<workspace_context>` 的用户可信路径提示。 |
| `reviewerProvider` / `reviewerModel` | 未配置（继承会话模型） | 独立 L1 审查模型路由，二者必须同时配置或同时留空。 |
| `reviewerTemperature` | 未传 | 默认不向模型发送 `temperature`；仅在显式配置时传入。 |
| `reviewerReasoningEffort` | 未传 | 可选推理强度参数。 |
| `maxTokens` | `512` | L1 审查调用输出 token 上限。 |
| `reviewerTimeoutMs` | `15000` | L1 审查调用超时时间（毫秒），超时按 `L1-error` 处理且不重试。 |
| `onL1Deny` | `'deny'` | L1 拒绝时返回结构化拒绝（`'deny'`）或降级为人类确认（`'ask'`，在审批策略为 `never` 时仍拒绝）。 |
| `onL1Error` | `'deny'` | L1 错误/超时时的降级方式，支持 `'deny'` 或 `'ask'`。 |
| `auditLog` / `auditLogPath` | `true` / `$DSH_HOME/logs/smart-auto-review.log` | 本地 JSONL 审计日志开关与路径。 |

## 安全与审计说明

- 所有拒绝反馈、上下文和审计日志都会对常见密钥（如 `Bearer <token>`、`sk-...`、URL 密码、PEM 私钥等）执行脱敏处理，输出中以 `REDACTED` 占位。
- L1 内部错误仅记录在本地审计日志中，不会写入或污染主会话历史。
- L1 审查器的 `<untrusted_agent_context>` 仅作为任务连贯性参考，绝不可授权破坏性操作或扩大用户意图范围。
