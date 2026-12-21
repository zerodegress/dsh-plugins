# @zerodegress/dsh-voice-input-custom

中文 | [English](README_EN.md)

为 DeepSeek Harness（DSH）官方实验性语音输入插件（`@deepseek-ai/dsh-experimental-speech-to-text`）添加一个可配置的 **OpenAI 格式 ASR 识别服务**，用于连接任意兼容 `/v1/audio/transcriptions` 的服务（如 OpenAI Whisper、Groq、SiliconFlow、自建 faster-whisper-server / vLLM / FunASR 代理等）。

## 安装

确保已启用 DSH 实验性插件 **Voice input**，然后：

- **从插件源安装**：将本仓库添加到 DSH 插件索引源后，在 **Discover** 中安装 `@zerodegress/dsh-voice-input-custom`。
- **CLI 安装**（替换为实际 commit SHA）：
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/voice-input-custom"
  ```

## 配置项

可在 DSH 插件设置或 profile `cordis.patch.yml` 中配置：

| 字段 | 默认值 | 说明 |
|---|---|---|
| `providerId` | `'openai-compatible-asr'` | 在 `ctx.speechToText` 中注册的唯一 ID |
| `displayName` | `'Custom ASR (OpenAI)'` | 语音输入界面显示的识别器名称 |
| `location` | `'cloud'` | `'cloud'` 或 `'host-local'`（用于 UI 展示） |
| `baseUrl` | `''` | 服务基础 URL（如 `https://api.openai.com/v1` 或 `http://127.0.0.1:8000/v1`），也可直接填完整 `/audio/transcriptions` 地址。未设置时会读取环境变量 `DSH_VOICE_ASR_BASE_URL` |
| `endpointPath` | `'/audio/transcriptions'` | 追加到 `baseUrl` 后的路径 |
| `apiKey` | `''` | Bearer Token。未设置时会读取 `apiKeyEnv` 指定的环境变量 |
| `apiKeyEnv` | `'DSH_VOICE_ASR_API_KEY'` | 读取 API Key 的环境变量名 |
| `model` | `'whisper-1'` | 模型名（保持默认时若设置了 `DSH_VOICE_ASR_MODEL` 会优先使用） |
| `language` | `''` | 可选：强制指定语言（留空则使用 DSH 语音输入界面选中的语言） |
| `languages` | `['auto','zh','en','yue','ja','ko','fr','de','es','ru']` | 声明支持的语言提示（会自动保证包含 `'auto'`） |
| `prompt` | `''` | 可选：热词/上下文提示词 |
| `responseFormat` | `'json'` | `'json'`、`'verbose_json'` 或 `'text'` |
| `temperature` | 未设置 | 可选：采样温度 `0`–`1` |
| `headers` | `{}` | 可选：附加 HTTP 请求头（忽略自定义 `Content-Type`） |
| `timeoutMs` | `30000` | 单次请求超时（毫秒） |
| `maxRequestBytes` | `26214400` (25 MiB) | 最大上传音频字节数 |
| `maxDurationSeconds` | `300` | 最大录音时长（秒） |
| `maxResponseBytes` | `1048576` (1 MiB) | 最大响应体字节数 |

### `cordis.patch.yml` 示例

```yaml
- id: voice-input-custom
  config:
    baseUrl: https://api.siliconflow.cn/v1
    apiKeyEnv: DSH_VOICE_ASR_API_KEY
    model: FunAudioLLM/SenseVoiceSmall
    displayName: SiliconFlow SenseVoice
```

启用后，在 DSH 语音输入设置中将识别服务切换到 `Custom ASR (OpenAI)`（或你自定义的 `displayName`）即可使用。

## 行为说明

- 采用与官方 `@deepseek-ai/dsh-speech-to-text-deepseek` 一致的字节级 `multipart/form-data` 编码（避免 `undici` `FormData` 在提前取消时产生未处理 rejection）。
- 当语言提示为 `auto` 时不发送 `language` 字段，兼容严格校验 OpenAI 协议的服务端。
- 未配置 `baseUrl` 时发布 `failed` 就绪状态，不会被 `auto` 选择误选中，也不会错误提示“需要登录 DeepSeek”。
- 错误码按 DSH `SpeechFailureCode` 映射：`401/403` → `api-key-invalid`、`400/413/415/422` → `invalid-audio`、`402` → `quota-exceeded`、`404`/网络错误 → `service-unavailable`、`408/504`/超时 → `timeout`、`429/503` → `rate-limited`。
