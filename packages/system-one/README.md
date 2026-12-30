# @zerodegress/dsh-system-one

中文 | [English](README_EN.md)

为 DeepSeek Harness（DSH）官方实验性自动审查插件（`@deepseek-ai/dsh-experimental-auto-review`）添加专用的 **System One 决策模型提供方**。需要 DSH `0.4.1-alpha.1` 或更高版本。插件注册 LLM provider，provider id 与 model id 均为 `system-one`，并将已有 `auxiliary-model-auto-review` 行配置覆盖为 `{ provider: system-one, model: system-one }`。它专用于自动审查，不是通用对话或文本生成模型，适配器会拒绝其他用途。

## 安装

启用 DSH 官方实验性插件 **Auto review**（`@deepseek-ai/dsh-experimental-auto-review`）并准备 System One API Key 后：

- **从插件源安装**：将本仓库添加到 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-system-one`。
- **CLI 安装**（替换为实际 commit SHA）：
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/system-one"
  ```

插件的 `cordis.patch.yml` 会插入 `system-one` 行（`inject: llm`），并覆盖已有的 `auxiliary-model-auto-review` 行配置，使其使用 `{ provider: system-one, model: system-one }`。

## 配置

可在 profile 的 `cordis.patch.yml` 或环境变量中配置：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `baseUrl` | `''` | 服务基础地址。未设置时读取 `DSH_SYSTEM_ONE_BASE_URL`，仍为空则使用 `https://api.typesafe.ai`；未以 `/v1/systemone` 结尾时自动追加。拒绝内嵌凭据的 URL |
| `apiKey` | `''` | System One API Key（必填）。未设置时读取 `apiKeyEnv` 指定的环境变量 |
| `apiKeyEnv` | `'DSH_SYSTEM_ONE_API_KEY'` | 读取 API Key 的环境变量名 |
| `model` | `''` | 模型名。未设置时读取 `DSH_SYSTEM_ONE_MODEL`；为空时请求中省略该字段（使用上游默认模型） |
| `headers` | `{}` | 附加请求头。保留头（`Authorization`、`Content-Type`、`Accept`、`User-Agent`、`Host`、`Content-Length`、`TypeSafe-Danger-Zone-Long-Context`）会被忽略或覆盖，始终发送插件归属的 User-Agent |
| `timeoutMs` | `60000` | 单次请求超时（毫秒） |
| `maxResponseBytes` | `1048576` (1 MiB) | 最大响应体字节数 |
| `longContext` | `false` | 为 `true` 时添加 `TypeSafe-Danger-Zone-Long-Context: true` 请求头（兼容端点的支持情况可能不同） |
| `advertiseModel` | `false` | 为 `false` 时模型目录为空，provider/model `system-one` 不会出现在 `/model` 或辅助模型选择器中，但固定路由仍可用（DSH 接受未列出的精确模型 ID）；为 `true` 时公开模型 `system-one`，会出现在通用模型选择器中，但仍拒绝非自动审查用途 |
| `allowThreshold` | `0.9` | 允许决策使用的概率阈值 |
| `denyThreshold` | `0.5` | 拒绝决策使用的概率阈值 |

### `cordis.patch.yml` 示例

```yaml
- id: system-one
  config:
    baseUrl: https://api.example.com
    apiKeyEnv: DSH_SYSTEM_ONE_API_KEY
    model: system-one
    longContext: false
    advertiseModel: false
    allowThreshold: 0.9
    denyThreshold: 0.5
```

## 审查方式

- 每次审查请求向 `/v1/systemone` 发送 `POST` JSON：`state.review_policy` 为自动审查的系统提示词；`state.items` 按顺序包含请求中前导 `user` 消息的文本条目，并在末尾追加当前待审调用 `{"kind":"tool-call","role":"fact","name":...,"arguments":...}`；`questions` 询问 `risk`（`low` / `medium` / `high`）、`authorization` 与 `exfiltration`（后两者均为 `noul`）。
- DSH 0.4.1-alpha.1 的自动审查以 `<dsh-auto>` 转录发送每个请求，并期望模型调用 `verdict` 工具。适配器解析转录中最后一个 `agent step` 元素的 `<tool-call>`，对每个待审调用分别请求一次 System One；全部成功后，把它们合并为一个 `verdict` 工具调用块返回，条目格式为 `{"index":N,"risk":"low|medium|high","userApproval":"direct|indirect|none","rationale":"...","outcome":"allow|deny"}`。多个调用会按顺序各发一次 HTTP 请求，token 用量求和。
- 每个调用的决策仍按以下规则合成：
  - `risk` 为 `high` 或 `exfiltration` ≥ `denyThreshold` → `risk: "high"`、`decision: "deny"`，附 `reason`。
  - 否则 `probabilities.high` ≥ `denyThreshold` → `risk: "medium"`、`decision: "deny"`，附 `reason`。
  - 否则 `risk` 为 `low` 且 `probabilities.low` ≥ `allowThreshold` → `risk: "low"`、`decision: "allow"`，不带 `reason`。
  - 否则 `risk` 为 `medium`、`probabilities.medium` ≥ `allowThreshold` 且 `authorization` ≥ `allowThreshold` → `risk: "medium"`、`decision: "allow"`，不带 `reason`。
  - 其余情况 → `risk: "medium"`、`decision: "deny"`，附确定性 `reason`。
- `verdict` 条目映射：`outcome` 取决策的 allow/deny；`risk` 取决策风险等级；`userApproval` 在 `authorization` ≥ `allowThreshold` 时为 `direct`，≥ `denyThreshold` 时为 `indirect`，否则为 `none`；拒绝条目带 `rationale`（取决策 `reason`），高风险条目即使被外部构造为 allow 也会改为 deny。成功响应的 `finish` 为 `tool-calls`，并附累计 usage。
- 当转录最后一个元素是 `compaction instruction` 时，适配器在本地提取前导 `user` 消息中 `auth="trusted"` 的 `dsh-auto` 元素（`user message`、`user skill`、`parent agent message`、`parent agent skill`、`user instructions summary`），按原顺序拼接为 `<user-instructions>...</user-instructions>` 文本块返回，`finish` 为 `stop`，usage 为 0，不调用 System One HTTP。该摘要仅做确定性提取与拼接，不是语义摘要，也不使用 System One token；没有可信元素时以 `INVALID_REQUEST` fail closed。
- 所有失败都会 fail closed：抛出 `LlmError` 并映射为 `AUTO_REVIEW_FAILED`，工具调用体不会执行。

## 警告与限制

- 自动审查仍是实验性功能；本适配器不会让 System One 具备替代通用推理的能力。审查质量与上下文是否足够需要自行评估，无人值守使用前请先启用 ask 审批。
- 自动审查会发送完整的保留历史，不做截断。System One 默认上下文为每请求 64k、每问题 32k，可选长上下文最高 262k；上下文溢出或 API 错误会使工具调用 fail closed，且不会重试。
- 需要 compaction 时，本适配器的摘要是确定性拼接而非模型压缩，可能随对话增长而变长，并占用后续审查请求与会话的上下文空间；它不会调用 System One，也不消耗 System One 的上下文窗口。
- `userApproval` 是从 System One 的 `authorization` 概率按阈值换算的近似分类，不包含官方严格策略的 `forbidden` 分类；审查质量仍取决于 `state.review_policy` 中的策略与模型判断。
- 不要将此提供方配置为主聊天模型、共享辅助模型或其他辅助任务。
- 文档与配置示例只使用占位域名（如 `https://api.example.com`）与环境变量名，请勿写入真实凭据。
