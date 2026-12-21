# @zerodegress/dsh-voice-input-custom

[中文](README.md) | English

Adds a configurable **OpenAI-compatible ASR provider** to DeepSeek Harness (DSH)'s official experimental voice input plugin (`@deepseek-ai/dsh-experimental-speech-to-text`), connecting to any service compatible with `/v1/audio/transcriptions` (such as OpenAI Whisper, Groq, SiliconFlow, self-hosted faster-whisper-server, vLLM, or FunASR proxies).

## Installation

Make sure the experimental **Voice input** plugin is enabled in DSH, then:

- **Via plugin index**: Add this repository to DSH Index sources and install `@zerodegress/dsh-voice-input-custom` from **Discover**.
- **Via CLI** (replace `<commit>` with the actual commit SHA):
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/voice-input-custom"
  ```

## Configuration

Configure the plugin in DSH Settings or in your profile's `cordis.patch.yml`:

| Field | Default | Description |
|---|---|---|
| `providerId` | `'openai-compatible-asr'` | Unique ID registered on `ctx.speechToText` |
| `displayName` | `'Custom ASR (OpenAI)'` | Recognizer name shown in the voice input UI |
| `location` | `'cloud'` | `'cloud'` or `'host-local'` (for UI display) |
| `baseUrl` | `''` | Service base URL (e.g. `https://api.openai.com/v1` or `http://127.0.0.1:8000/v1`), or a full URL ending with `/audio/transcriptions`. Falls back to `DSH_VOICE_ASR_BASE_URL` when unset |
| `endpointPath` | `'/audio/transcriptions'` | Path appended to `baseUrl` |
| `apiKey` | `''` | Bearer token. Falls back to the environment variable named by `apiKeyEnv` |
| `apiKeyEnv` | `'DSH_VOICE_ASR_API_KEY'` | Environment variable name for the API key |
| `model` | `'whisper-1'` | Model name (when left at default, `DSH_VOICE_ASR_MODEL` takes precedence if set) |
| `language` | `''` | Optional forced language override (leave empty to follow the language selected in DSH UI) |
| `languages` | `['auto','zh','en','yue','ja','ko','fr','de','es','ru']` | Advertised language hints (`'auto'` is always included automatically) |
| `prompt` | `''` | Optional prompt / vocabulary hint |
| `responseFormat` | `'json'` | `'json'`, `'verbose_json'`, or `'text'` |
| `temperature` | unset | Optional sampling temperature (`0`–`1`) |
| `headers` | `{}` | Optional extra HTTP headers (custom `Content-Type` is ignored) |
| `timeoutMs` | `30000` | Per-request timeout in milliseconds |
| `maxRequestBytes` | `26214400` (25 MiB) | Maximum upload audio size in bytes |
| `maxDurationSeconds` | `300` | Maximum recording duration in seconds |
| `maxResponseBytes` | `1048576` (1 MiB) | Maximum response body size in bytes |

### `cordis.patch.yml` Example

```yaml
- id: voice-input-custom
  config:
    baseUrl: https://api.siliconflow.cn/v1
    apiKeyEnv: DSH_VOICE_ASR_API_KEY
    model: FunAudioLLM/SenseVoiceSmall
    displayName: SiliconFlow SenseVoice
```

Once enabled, select `Custom ASR (OpenAI)` (or your custom `displayName`) in DSH's voice input settings.

## Behavior

- Encodes `multipart/form-data` as raw bytes matching the official `@deepseek-ai/dsh-speech-to-text-deepseek` plugin, avoiding unhandled rejections from `undici`'s `FormData` pump on early abort.
- Omits the `language` form field when the hint is `auto`, staying compatible with servers that strictly validate OpenAI parameters.
- Reports `failed` preparation state when `baseUrl` is not configured, so `auto` selection skips it instead of misleadingly showing a DeepSeek sign-in error.
- Maps HTTP statuses to DSH `SpeechFailureCode`: `401/403` → `api-key-invalid`, `400/413/415/422` → `invalid-audio`, `402` → `quota-exceeded`, `404`/network error → `service-unavailable`, `408/504`/timeout → `timeout`, `429/503` → `rate-limited`.
