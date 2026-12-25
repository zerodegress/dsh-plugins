中文 | [English](README_EN.md)

# @zerodegress/dsh-voice-output-custom

为 DeepSeek Harness（DSH）官方实验性朗读 Bundle（`@deepseek-ai/dsh-read-aloud-bundle`）添加一个可配置的 **OpenAI 兼容 TTS 服务**，用于连接任意兼容 `/v1/audio/speech` 的服务（如 OpenAI TTS 或自建兼容代理）。

## 安装

先启用 DSH 官方实验性 **Read aloud** Bundle，再安装本插件。本插件的 patch 会注入自定义 provider、把 `text-to-speech` 的 `defaultProvider` 覆盖为 `openai-tts`，并在目标行存在时停用 `text-to-speech-deepseek`；因此必须先启用 Read aloud Bundle，让这些目标行按正确顺序存在。

- **从插件源安装**：将本仓库添加到 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-voice-output-custom`。
- **CLI 安装**（替换为实际 commit SHA）：
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/voice-output-custom"
  ```

## 配置项

通过 profile 的 `cordis.patch.yml` 或环境变量配置（这些字段不会出现在 DSH 设置表单中）：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `providerId` | `'openai-tts'` | 在 `ctx.textToSpeech` 中注册的唯一 ID；内置 patch 会把 `text-to-speech` 的 `defaultProvider` 固定为 `openai-tts`，修改此值后需同步覆盖 `text-to-speech` 的 `defaultProvider` 保持一致 |
| `displayName` | `'Custom TTS (OpenAI)'` | 朗读界面显示的合成器名称 |
| `location` | `'cloud'` | `'cloud'` 或 `'host-local'` |
| `baseUrl` | `''` | 服务基础 URL（如 `https://api.example.com/v1`）。未设置时会读取环境变量 `DSH_TTS_BASE_URL` |
| `endpointPath` | `'/audio/speech'` | 追加到 `baseUrl` 后的路径 |
| `apiKey` | `''` | Bearer Token。未设置时会读取 `apiKeyEnv` 指定的环境变量 |
| `apiKeyEnv` | `'DSH_TTS_API_KEY'` | 读取 API Key 的环境变量名 |
| `model` | `'tts-1'` | 模型名（保持默认时若设置了 `DSH_TTS_MODEL` 会优先使用） |
| `voices` | `['alloy','echo','fable','onyx','nova','shimmer']` | 可选的音色列表 |
| `responseFormat` | `'pcm'` | `'pcm'` 或 `'wav'` |
| `sampleRate` | `24000` | 输出采样率（Hz）；OpenAI 标准 PCM 为 24000 |
| `speed` | 未设置 | 可选：语速 `0.25`–`4` |
| `instructions` | 未设置 | 可选：风格/语气提示（取决于服务端是否支持） |
| `headers` | `{}` | 可选：附加 HTTP 请求头 |
| `timeoutMs` | `60000` | 等待响应与分片之间的空闲超时（毫秒） |
| `maxCharacters` | `4096` | 单次请求最大输入字符数 |
| `maxResponseBytes` | `33554432` (32 MiB) | 最大响应体字节数 |

### `cordis.patch.yml` 示例

```yaml
- id: voice-output-custom
  config:
    baseUrl: https://api.example.com/v1
    apiKeyEnv: DSH_TTS_API_KEY
    model: tts-1
    voices: [alloy, nova]
```

启用后，官方朗读界面会使用此合成器（默认 provider 为 `openai-tts`）。

## 行为说明

- 向 `POST {baseUrl}{endpointPath}` 发送 JSON 请求体，包含 `model`、`input`、`voice`、`response_format`，以及可选的 `speed`、`instructions`。
- 仅当解析到 `apiKey`（配置值或环境变量）且 `headers` 中未自定义 `Authorization` 时才发送 `Authorization: Bearer`。
- `responseFormat: pcm` 直接流式读取无头部的 s16le 单声道原始 PCM，采样率由 `sampleRate` 指定（OpenAI 标准为 24000）；`wav` 解析 16 位单声道/立体声 PCM WAV，自动下混为单声道并重采样到 `sampleRate`。
- 错误映射：`400/413/415/422` → `text-rejected`、`401/403` → `api-key-invalid`、`402` → `quota-exceeded`、`404` 以及响应返回前的网络/传输失败 → `service-unavailable`、`408/504` 与超时 → `timeout`、`429/503` → `rate-limited`，其余 HTTP 错误状态 → `service-error`；HTTP 200 返回 JSON 错误体时归类为 `service-error`；配置错误会使合成以 `service-unavailable` 失败。
- `timeoutMs` 是等待响应与分片之间的空闲超时；调用方取消会向上传播；不进行重试。
- 当 `baseUrl` 缺失/无效或 `voices` 为空时，就绪状态为 `failed` 并附带诊断信息；否则为 `ready`。
- 官方朗读界面仍包含部分 DeepSeek 专属文案（计费、指南链接、登录提示等），即使语音合成已使用所配置的后端。

## 注意

仓库示例仅使用占位域名（如 `api.example.com`），请勿在 URL 中内嵌凭据。
