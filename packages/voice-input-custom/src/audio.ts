import { randomUUID } from 'node:crypto'
import { SpeechTranscriptionError } from '@deepseek-ai/dsh-experimental-speech-to-text'
import { validateWave } from '@deepseek-ai/dsh-experimental-speech-to-text/wave'
import type { ResponseFormat } from './config.js'

/**
 * Validate a canonical 16 kHz mono PCM16 WAV recording against plugin limits.
 */
export function recordingSeconds(audio: Uint8Array, maxDurationSeconds: number, maxRequestBytes: number): number {
  let seconds: number
  try {
    seconds = validateWave(audio, maxDurationSeconds)
  } catch (error) {
    throw new SpeechTranscriptionError('invalid-audio', error instanceof Error ? error.message : String(error), { cause: error })
  }
  if (audio.byteLength > maxRequestBytes) {
    throw new SpeechTranscriptionError('invalid-audio', `Recording is ${audio.byteLength} bytes; limit is ${maxRequestBytes}`)
  }
  return seconds
}

export interface MultipartField {
  readonly name: string
  readonly value: string
}

export interface MultipartBody {
  readonly body: Uint8Array<ArrayBuffer>
  readonly contentType: string
}

export interface TranscriptionMultipartOptions {
  readonly model: string
  readonly responseFormat: ResponseFormat
  readonly language?: string
  readonly prompt?: string
  readonly temperature?: number
}

function escapeHeaderValue(value: string): string {
  return value.replaceAll(/[\r\n"]/gu, '')
}

/**
 * Encode an OpenAI `/v1/audio/transcriptions` multipart/form-data body as raw bytes.
 * Raw bytes avoid undici's `FormData` pump producing unhandled rejections when aborted before upload reads complete.
 */
export function buildTranscriptionMultipart(audio: Uint8Array, options: TranscriptionMultipartOptions): MultipartBody {
  const boundary = `dsh-asr-${randomUUID()}`
  const fields: MultipartField[] = [
    { name: 'model', value: options.model },
    { name: 'response_format', value: options.responseFormat },
  ]
  if (options.language !== undefined && options.language !== '' && options.language !== 'auto') {
    fields.push({ name: 'language', value: options.language })
  }
  if (options.prompt !== undefined && options.prompt !== '') {
    fields.push({ name: 'prompt', value: options.prompt })
  }
  if (options.temperature !== undefined) {
    fields.push({ name: 'temperature', value: String(options.temperature) })
  }

  const parts: Uint8Array[] = [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="recording.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
    ),
    audio,
    Buffer.from('\r\n'),
  ]
  for (const field of fields) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${escapeHeaderValue(field.name)}"\r\n\r\n${field.value}\r\n`,
      ),
    )
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`))

  return {
    body: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  }
}
