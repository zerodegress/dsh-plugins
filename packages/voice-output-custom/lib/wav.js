import { SpeechSynthesisError } from '@deepseek-ai/dsh-text-to-speech';
const INT16_MIN = -32768;
const INT16_MAX = 32767;
function invalid(message) {
    return new SpeechSynthesisError('service-error', `Invalid WAV response: ${message}`);
}
function readAscii(view, offset, length) {
    let text = '';
    for (let i = 0; i < length; i += 1) {
        text += String.fromCharCode(view.getUint8(offset + i));
    }
    return text;
}
function clampSample(value) {
    if (value < INT16_MIN)
        return INT16_MIN;
    if (value > INT16_MAX)
        return INT16_MAX;
    return value;
}
/**
 * Decode a 16-bit PCM WAV response into headerless mono little-endian PCM at `targetSampleRate`.
 */
export function decodeWavToPcm(input, targetSampleRate) {
    if (!Number.isFinite(targetSampleRate) || targetSampleRate <= 0) {
        throw invalid('target sample rate must be a positive number');
    }
    if (input.byteLength < 12)
        throw invalid('file is too short');
    const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    if (readAscii(view, 0, 4) !== 'RIFF' || readAscii(view, 8, 4) !== 'WAVE') {
        throw invalid('missing RIFF/WAVE header');
    }
    let format;
    let dataOffset = -1;
    let dataLength = 0;
    let offset = 12;
    while (offset + 8 <= input.byteLength) {
        const chunkId = readAscii(view, offset, 4);
        const chunkSize = view.getUint32(offset + 4, true);
        const chunkStart = offset + 8;
        const chunkEnd = chunkStart + chunkSize;
        if (chunkEnd > input.byteLength)
            throw invalid(`chunk "${chunkId.trim()}" exceeds file bounds`);
        if (chunkId === 'fmt ' && format === undefined) {
            if (chunkSize < 16)
                throw invalid('fmt chunk is too short');
            const formatTag = view.getUint16(chunkStart, true);
            const channels = view.getUint16(chunkStart + 2, true);
            const sampleRate = view.getUint32(chunkStart + 4, true);
            const bitsPerSample = view.getUint16(chunkStart + 14, true);
            if (formatTag !== 1)
                throw invalid(`unsupported format tag ${formatTag}; only PCM (1) is supported`);
            if (channels !== 1 && channels !== 2)
                throw invalid(`unsupported channel count ${channels}; only mono or stereo is supported`);
            if (sampleRate < 1)
                throw invalid('invalid sample rate');
            if (bitsPerSample !== 16)
                throw invalid(`unsupported bits per sample ${bitsPerSample}; only 16-bit PCM is supported`);
            format = { channels, sampleRate };
        }
        else if (chunkId === 'data' && dataOffset === -1) {
            dataOffset = chunkStart;
            dataLength = chunkSize;
        }
        offset = chunkEnd + (chunkSize & 1);
    }
    if (format === undefined)
        throw invalid('missing fmt chunk');
    if (dataOffset === -1)
        throw invalid('missing data chunk');
    const bytesPerFrame = format.channels * 2;
    if (dataLength % bytesPerFrame !== 0)
        throw invalid('data chunk is not aligned to 16-bit PCM frames');
    const frameCount = dataLength / bytesPerFrame;
    const samples = new Array(frameCount);
    for (let frame = 0; frame < frameCount; frame += 1) {
        const frameOffset = dataOffset + frame * bytesPerFrame;
        if (format.channels === 1) {
            samples[frame] = view.getInt16(frameOffset, true);
        }
        else {
            const left = view.getInt16(frameOffset, true);
            const right = view.getInt16(frameOffset + 2, true);
            samples[frame] = Math.round((left + right) / 2);
        }
    }
    const n = samples.length;
    if (n === 0)
        return new Uint8Array(0);
    let pcm;
    if (format.sampleRate === targetSampleRate) {
        pcm = samples;
    }
    else {
        const count = Math.max(1, Math.round((n * targetSampleRate) / format.sampleRate));
        pcm = new Array(count);
        for (let i = 0; i < count; i += 1) {
            const pos = (i * format.sampleRate) / targetSampleRate;
            const i0 = Math.min(Math.floor(pos), n - 1);
            const i1 = Math.min(i0 + 1, n - 1);
            const a = samples[i0] ?? 0;
            const b = samples[i1] ?? 0;
            pcm[i] = clampSample(Math.round(a + (b - a) * (pos - i0)));
        }
    }
    const output = new Uint8Array(pcm.length * 2);
    const outputView = new DataView(output.buffer);
    for (let i = 0; i < pcm.length; i += 1) {
        outputView.setInt16(i * 2, clampSample(pcm[i] ?? 0), true);
    }
    return output;
}
//# sourceMappingURL=wav.js.map