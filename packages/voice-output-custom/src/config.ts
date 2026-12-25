import z from '@deepseek-ai/schemastery'
import type { SynthesisProviderId } from '@deepseek-ai/dsh-text-to-speech'

export type ProviderLocation = 'cloud' | 'host-local'
export type ResponseFormat = 'pcm' | 'wav'

const DEFAULT_VOICES = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'] as const
const MAX_TIMER_DELAY_MS = 2_147_483_647
const DEFAULT_ENDPOINT_PATH = '/audio/speech'
const DEFAULT_ENV_BASE_URL = 'DSH_TTS_BASE_URL'
const DEFAULT_ENV_API_KEY = 'DSH_TTS_API_KEY'
const DEFAULT_ENV_MODEL = 'DSH_TTS_MODEL'

export interface Config {
  providerId: string
  displayName: string
  location: ProviderLocation
  baseUrl: string
  endpointPath: string
  apiKey: string
  apiKeyEnv: string
  model: string
  voices: string[]
  responseFormat: ResponseFormat
  sampleRate: number
  speed?: number | undefined
  instructions?: string | undefined
  headers: Record<string, string>
  timeoutMs: number
  maxCharacters: number
  maxResponseBytes: number
}

export const Config: z<Record<string, unknown>, Config> = z.object({
  providerId: z.string().min(1).default('openai-tts'),
  displayName: z.string().min(1).default('Custom TTS (OpenAI)'),
  location: z.union(['cloud', 'host-local']).default('cloud'),
  baseUrl: z.string().default(''),
  endpointPath: z.string().min(1).default(DEFAULT_ENDPOINT_PATH),
  apiKey: z.string().default(''),
  apiKeyEnv: z.string().default(DEFAULT_ENV_API_KEY),
  model: z.string().min(1).default('tts-1'),
  voices: z.array(z.string()).default([...DEFAULT_VOICES]),
  responseFormat: z.union(['pcm', 'wav']).default('pcm'),
  sampleRate: z.natural().min(8000).max(192000).default(24_000),
  speed: z.number().min(0.25).max(4),
  instructions: z.string(),
  headers: z.dict(z.string()).default({}),
  timeoutMs: z.natural().min(1).max(MAX_TIMER_DELAY_MS).default(60_000),
  maxCharacters: z.natural().min(1).default(4096),
  maxResponseBytes: z.natural().min(1).default(33_554_432),
}) as z<Record<string, unknown>, Config>

export interface ResolvedOptions {
  readonly providerId: SynthesisProviderId
  readonly displayName: string
  readonly location: ProviderLocation
  readonly endpoint: string | undefined
  readonly configError: string | undefined
  readonly apiKey: string | undefined
  readonly model: string
  readonly voices: readonly string[]
  readonly responseFormat: ResponseFormat
  readonly sampleRate: number
  readonly speed: number | undefined
  readonly instructions: string | undefined
  readonly headers: Readonly<Record<string, string>>
  readonly timeoutMs: number
  readonly maxCharacters: number
  readonly maxResponseBytes: number
}

function readEnv(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const trimmedKey = key.trim()
  if (trimmedKey === '') return undefined
  const value = env[trimmedKey]?.trim()
  return value === '' ? undefined : value
}

/**
 * Resolve an OpenAI-compatible speech endpoint from `baseUrl` and `endpointPath`, accepting a base or full URL.
 */
export function resolveEndpoint(baseUrl: string, endpointPath: string): { endpoint?: string; error?: string } {
  const rawBase = baseUrl.trim()
  if (rawBase === '') {
    return { error: `Custom TTS baseUrl is not configured. Set baseUrl in plugin settings or ${DEFAULT_ENV_BASE_URL}.` }
  }
  let parsed: URL
  try {
    parsed = new URL(rawBase)
  } catch {
    return { error: 'Custom TTS baseUrl must be a valid http:// or https:// URL.' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Custom TTS baseUrl must use http:// or https://.' }
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { error: 'Custom TTS baseUrl must not embed credentials; use apiKey or apiKeyEnv instead.' }
  }

  const trimmedPath = endpointPath.trim()
  const normalizedPath = trimmedPath.startsWith('/') ? trimmedPath : `/${trimmedPath}`
  const basePath = parsed.pathname.replace(/\/+$/u, '')
  parsed.pathname = basePath.endsWith(normalizedPath) ? basePath : `${basePath}${normalizedPath}`
  return { endpoint: parsed.href }
}

/**
 * Normalize plugin config with optional environment fallbacks.
 */
export function resolveOptions(config: Config, env: NodeJS.ProcessEnv = process.env): ResolvedOptions {
  const rawBaseUrl = config.baseUrl.trim() || env[DEFAULT_ENV_BASE_URL]?.trim() || ''
  const { endpoint, error: endpointError } = resolveEndpoint(rawBaseUrl, config.endpointPath)
  const apiKey = config.apiKey.trim() || readEnv(env, config.apiKeyEnv)
  const model = (config.model === 'tts-1' ? readEnv(env, DEFAULT_ENV_MODEL) : undefined) ?? config.model.trim()
  const voices = [...new Set(config.voices.map(voice => voice.trim()).filter(voice => voice !== ''))]
  const configError = endpointError ?? (voices.length === 0
    ? 'Custom TTS voices must contain at least one non-empty voice id.'
    : undefined)
  const instructions = (config.instructions ?? '').trim() || undefined

  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(config.headers)) {
    const trimmedKey = key.trim()
    if (trimmedKey !== '' && trimmedKey.toLowerCase() !== 'content-type') {
      headers[trimmedKey] = value
    }
  }

  return {
    providerId: config.providerId.trim() as SynthesisProviderId,
    displayName: config.displayName.trim(),
    location: config.location,
    endpoint,
    configError,
    apiKey,
    model,
    voices,
    responseFormat: config.responseFormat,
    sampleRate: config.sampleRate,
    speed: config.speed,
    instructions,
    headers,
    timeoutMs: config.timeoutMs,
    maxCharacters: config.maxCharacters,
    maxResponseBytes: config.maxResponseBytes,
  }
}
