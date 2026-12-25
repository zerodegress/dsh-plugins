[中文](README.md) | English

# @zerodegress/dsh-voice-output-custom

Adds a configurable **OpenAI-compatible TTS provider** to DeepSeek Harness (DSH)'s official experimental Read aloud Bundle (`@deepseek-ai/dsh-read-aloud-bundle`), connecting to any service compatible with `/v1/audio/speech` (such as OpenAI TTS or a self-hosted compatible proxy).

## Installation

Enable the official experimental **Read aloud** Bundle in DSH first, then install this plugin. Its patch inserts the custom provider, overrides `defaultProvider` of `text-to-speech` to `openai-tts`, and disables `text-to-speech-deepseek` when those target rows exist; the Read aloud Bundle must therefore be enabled first so those target rows exist in the right order.

- **Via plugin index**: Add this repository to DSH Index sources and install `@zerodegress/dsh-voice-output-custom` from **Discover**.
- **Via CLI** (replace `<commit>` with the actual commit SHA):
  ```bash
  dsh plugin --profile web add "git+https://github.com/zerodegress/dsh-plugins.git#<commit>&path:/packages/voice-output-custom"
  ```

## Configuration

Configure the plugin through your profile's `cordis.patch.yml` or environment variables (these fields are not editable in the DSH Settings form):

| Field | Default | Description |
|---|---|---|
| `providerId` | `'openai-tts'` | Unique ID registered on `ctx.textToSpeech`; the bundled patch hardcodes `text-to-speech`'s `defaultProvider` to `openai-tts`, so changing this value also requires overriding `defaultProvider` of `text-to-speech` to match |
| `displayName` | `'Custom TTS (OpenAI)'` | Synthesizer name shown in the Read aloud UI |
| `location` | `'cloud'` | `'cloud'` or `'host-local'` |
| `baseUrl` | `''` | Service base URL (e.g. `https://api.example.com/v1`). Falls back to the `DSH_TTS_BASE_URL` environment variable when unset |
| `endpointPath` | `'/audio/speech'` | Path appended to `baseUrl` |
| `apiKey` | `''` | Bearer token. Falls back to the environment variable named by `apiKeyEnv` |
| `apiKeyEnv` | `'DSH_TTS_API_KEY'` | Environment variable name for the API key |
| `model` | `'tts-1'` | Model name (when left at default, `DSH_TTS_MODEL` takes precedence if set) |
| `voices` | `['alloy','echo','fable','onyx','nova','shimmer']` | Available voice choices |
| `responseFormat` | `'pcm'` | `'pcm'` or `'wav'` |
| `sampleRate` | `24000` | Output sample rate in Hz; the OpenAI standard for PCM is 24000 |
| `speed` | unset | Optional speech speed (`0.25`–`4`) |
| `instructions` | unset | Optional style / tone instructions (subject to server support) |
| `headers` | `{}` | Optional extra HTTP headers |
| `timeoutMs` | `60000` | Idle timeout between response and chunks in milliseconds |
| `maxCharacters` | `4096` | Maximum input characters per request |
| `maxResponseBytes` | `33554432` (32 MiB) | Maximum response body size in bytes |

### `cordis.patch.yml` Example

```yaml
- id: voice-output-custom
  config:
    baseUrl: https://api.example.com/v1
    apiKeyEnv: DSH_TTS_API_KEY
    model: tts-1
    voices: [alloy, nova]
```

Once enabled, the official Read aloud UI uses this synthesizer (as the default `openai-tts` provider).

## Behavior

- Sends `POST {baseUrl}{endpointPath}` with a JSON body containing `model`, `input`, `voice`, `response_format`, plus optional `speed` and `instructions`.
- Sends `Authorization: Bearer` only when an `apiKey` resolves (configured value or environment variable) and no custom `Authorization` header is provided in `headers`.
- `responseFormat: pcm` streams raw headerless s16le mono PCM directly at the configured `sampleRate` (the OpenAI standard is 24000); `wav` parses 16-bit mono/stereo PCM WAV, downmixing stereo to mono and resampling to `sampleRate`.
- Error mapping: `400/413/415/422` → `text-rejected`, `401/403` → `api-key-invalid`, `402` → `quota-exceeded`, `404` and network/transport failures before a response → `service-unavailable`, `408/504` and timeout → `timeout`, `429/503` → `rate-limited`, and any other HTTP error status → `service-error`; an HTTP 200 JSON error body is classified as `service-error`; a configuration error makes synthesis fail as `service-unavailable`.
- `timeoutMs` is the idle timeout while waiting for the response and between chunks; caller aborts propagate; no retries are performed.
- Availability is `failed` with a diagnostic when `baseUrl` is missing/invalid or `voices` is empty, and `ready` otherwise.
- The official Read aloud UI still contains some DeepSeek-specific wording (billing, guide link, sign-in copy) even though speech synthesis uses the configured backend.

## Notes

Examples in this repository use placeholder domains only (such as `api.example.com`); do not embed credentials in URLs.
