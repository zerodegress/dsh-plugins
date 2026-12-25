/**
 * OpenAI-compatible speech-synthesis provider for DeepSeek Harness read-aloud.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {
  SynthesisAvailability,
  SynthesisAvailabilitySource,
  SynthesisProvider,
} from '@deepseek-ai/dsh-text-to-speech'
import { Config, resolveOptions } from './config.js'
import { synthesizeSpeech } from './request.js'

export { Config, resolveEndpoint, resolveOptions } from './config.js'
export type { ProviderLocation, ResolvedOptions, ResponseFormat } from './config.js'
export { decodeWavToPcm } from './wav.js'

export const name = 'voice-output-custom'
export const inject = ['textToSpeech']

function staticAvailability(state: SynthesisAvailability): SynthesisAvailabilitySource {
  return {
    snapshot: () => state,
    subscribe: () => () => {},
  }
}

/**
 * Register the configured provider with the speech-synthesis registry.
 */
export function apply(ctx: Context, config: Config): void {
  const options = resolveOptions(config)
  const availability = staticAvailability(options.configError === undefined
    ? { phase: 'ready' }
    : { phase: 'failed', message: options.configError })
  const provider: SynthesisProvider = {
    info: {
      id: options.providerId,
      name: options.displayName,
      location: options.location,
      audio: { encoding: 'pcm-s16le', sampleRate: options.sampleRate },
      maxCharacters: options.maxCharacters,
      voices: options.voices.length === 0 ? ['default'] : options.voices,
    },
    availability,
    synthesize: (input, signal) => synthesizeSpeech(options, input, signal),
  }
  ctx.effect(() => ctx.textToSpeech.register(provider), 'voice-output-custom: provider')
}
