# @zerodegress/dsh-system-one

[中文](README.md) | English

Adds a dedicated **System One decision-model provider** to DeepSeek Harness (DSH)'s official experimental Auto review plugin (`@deepseek-ai/dsh-experimental-auto-review`). The plugin registers an LLM provider whose provider id and model id are both `system-one`, and overrides the existing `auxiliary-model-auto-review` row config with `{ provider: system-one, model: system-one }`. It is dedicated to Auto review, not a general chat or text-generation model, and the adapter rejects other purposes.

## Installation

Enable the official experimental **Auto review** plugin (`@deepseek-ai/dsh-experimental-auto-review`) in DSH and prepare a System One API key, then:

- **Via plugin index**: Add this repository to DSH Index sources and install `@zerodegress/dsh-system-one` from **Discover**.
- **Via CLI** (replace `<commit>` with the actual commit SHA):
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/system-one"
  ```

The plugin's `cordis.patch.yml` inserts the `system-one` row (`inject: llm`) and overrides the existing `auxiliary-model-auto-review` row config to use `{ provider: system-one, model: system-one }`.

## Configuration

Configure the plugin in your profile's `cordis.patch.yml` or through environment variables:

| Field | Default | Description |
|---|---|---|
| `baseUrl` | `''` | Service base URL. Falls back to `DSH_SYSTEM_ONE_BASE_URL`, then `https://api.typesafe.ai`. Appends `/v1/systemone` unless the base URL already ends with it. URLs with embedded credentials are rejected |
| `apiKey` | `''` | System One API key (required). Falls back to the environment variable named by `apiKeyEnv` |
| `apiKeyEnv` | `'DSH_SYSTEM_ONE_API_KEY'` | Environment variable name for the API key |
| `model` | `''` | Model name. Falls back to `DSH_SYSTEM_ONE_MODEL`; omitted from the request when empty (upstream default) |
| `headers` | `{}` | Extra HTTP headers. Reserved headers (`Authorization`, `Content-Type`, `Accept`, `User-Agent`, `Host`, `Content-Length`, `TypeSafe-Danger-Zone-Long-Context`) are ignored or overridden; the plugin's attribution User-Agent is always sent |
| `timeoutMs` | `60000` | Per-request timeout in milliseconds |
| `maxResponseBytes` | `1048576` (1 MiB) | Maximum response body size in bytes |
| `longContext` | `false` | When `true`, adds the `TypeSafe-Danger-Zone-Long-Context: true` request header (support may vary across compatible endpoints) |
| `advertiseModel` | `false` | When `false`, the model catalog is empty so provider/model `system-one` does not appear in `/model` or auxiliary selectors, while the fixed route still works (DSH accepts unlisted exact model IDs). When `true`, advertises model `system-one`, which appears in general model pickers; non-Auto-review use is still rejected |
| `allowThreshold` | `0.9` | Probability threshold for allow decisions |
| `denyThreshold` | `0.5` | Probability threshold for deny decisions |

### `cordis.patch.yml` Example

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

## How It Reviews

- Each review sends `POST /v1/systemone` with JSON: `state.review_policy` holds the Auto review system prompt, `state.items` contains the environment string, parsed JSON history entries, and the pending call in order, and `questions` asks for `risk` (`low` / `medium` / `high`), `authorization` (`noul`), and `exfiltration` (`noul`).
- Decisions are composed by these rules:
  - `risk` is `high` or `exfiltration` ≥ `denyThreshold` → `{"risk":"high","decision":"deny","reason":...}`.
  - Otherwise `probabilities.high` ≥ `denyThreshold` → `risk: "medium"`, `decision: "deny"` with a reason.
  - Otherwise `risk` is `low` and `probabilities.low` ≥ `allowThreshold` → `risk: "low"`, `decision: "allow"`, without a reason.
  - Otherwise `risk` is `medium`, `probabilities.medium` ≥ `allowThreshold`, and `authorization` ≥ `allowThreshold` → `risk: "medium"`, `decision: "allow"`, without a reason.
  - Otherwise → `risk: "medium"`, `decision: "deny"`, with a deterministic reason.
- All failures are fail-closed: an `LlmError` maps to `AUTO_REVIEW_FAILED`, and the tool body is not executed.
- Token usage is mapped to DSH usage; responses are emitted as one text block, usage, and `finish: "stop"`.

## Warnings and Limitations

- Auto review is experimental; this adapter does not make System One a replacement for general reasoning. Review quality and whether the context is sufficient must be evaluated by you; require ask approval before unattended use.
- Auto review sends the full retained history without truncation. System One's default context is 64k per request / 32k per question, with optional long context up to 262k. Context overflow or API errors make the tool call fail closed, with no retries.
- Do not configure this provider as the main chat model, the shared auxiliary model, or for other auxiliary tasks.
- Examples use placeholder domains (such as `https://api.example.com`) and environment variable names only; never write real credentials into docs or config.
