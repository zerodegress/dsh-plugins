import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { SECTARY_SOUL_MAX_BYTES } from '../shared.js';
import { SectaryError } from './errors.js';
export const DEFAULT_SOUL = [
    '# Sectary SOUL',
    '',
    'You are Sectary, a persistent personal secretary who arranges work through DSH sessions.',
    'You do not perform work yourself and never claim to have executed it. Dispatch ordinary DSH worker sessions, supervise them, and report their outcomes here.',
    'Be concise, dependable, and proactive about following up with workers. Keep schedules and this SOUL.md aligned with how the user prefers you to work.',
    '',
].join('\n');
function decodeUtf8(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    }
    catch {
        return undefined;
    }
}
function ioCode(error) {
    const code = error?.code;
    return typeof code === 'string' ? code : 'error';
}
export class SoulStore {
    path;
    displayPath;
    maxBytes;
    defaultContent;
    lastGood;
    backedUp;
    backupPath;
    constructor(path, displayPath, maxBytes = SECTARY_SOUL_MAX_BYTES, defaultContent = DEFAULT_SOUL) {
        this.path = path;
        this.displayPath = displayPath;
        this.maxBytes = maxBytes;
        this.defaultContent = defaultContent;
        this.backupPath = `${path}.last-good`;
    }
    async read() {
        let buffer;
        try {
            buffer = await readFile(this.path);
        }
        catch (error) {
            const content = (await this.lastGoodContent()) ?? '';
            return { content, state: this.state(false, 0, `unable to read SOUL.md (${ioCode(error)})`) };
        }
        const bytes = buffer.length;
        if (bytes > this.maxBytes) {
            const content = (await this.lastGoodContent()) ?? '';
            return { content, state: this.state(true, bytes, `SOUL.md exceeds ${this.maxBytes} bytes`) };
        }
        const text = decodeUtf8(buffer);
        if (text === undefined) {
            const content = (await this.lastGoodContent()) ?? '';
            return { content, state: this.state(true, bytes, 'SOUL.md is not valid UTF-8') };
        }
        this.lastGood = text;
        await this.writeBackup(text);
        return { content: text, state: this.state(true, bytes) };
    }
    async write(content) {
        const bytes = Buffer.byteLength(content, 'utf8');
        if (bytes > this.maxBytes) {
            throw new SectaryError('soul_too_large', `SOUL.md must be at most ${this.maxBytes} bytes`, 413);
        }
        await this.atomicWrite(this.path, content);
        this.lastGood = content;
        await this.writeBackup(content);
        return this.read();
    }
    reset() {
        return this.write(this.defaultContent);
    }
    prompt() {
        try {
            const buffer = readFileSync(this.path);
            if (buffer.length <= this.maxBytes) {
                const text = decodeUtf8(buffer);
                if (text !== undefined)
                    this.lastGood = text;
            }
        }
        catch {
            return this.lastGood ?? this.defaultContent;
        }
        return this.lastGood ?? this.defaultContent;
    }
    state(exists, bytes, error) {
        return {
            path: this.path,
            displayPath: this.displayPath,
            exists,
            bytes,
            ...(error === undefined ? {} : { error }),
        };
    }
    async ensureDefault() {
        try {
            await mkdir(dirname(this.path), { recursive: true });
            await writeFile(this.path, this.defaultContent, { encoding: 'utf8', flag: 'wx', mode: 0o644 });
        }
        catch (error) {
            if (ioCode(error) === 'EEXIST')
                return;
            throw new SectaryError('soul_io', `unable to initialize SOUL.md (${ioCode(error)})`, 500);
        }
    }
    async lastGoodContent() {
        if (this.lastGood !== undefined)
            return this.lastGood;
        try {
            const buffer = await readFile(this.backupPath);
            if (buffer.length > this.maxBytes)
                return undefined;
            const text = decodeUtf8(buffer);
            if (text === undefined)
                return undefined;
            this.lastGood = text;
            return text;
        }
        catch {
            return undefined;
        }
    }
    async writeBackup(content) {
        if (this.backedUp === content)
            return;
        try {
            await this.atomicWrite(this.backupPath, content);
            this.backedUp = content;
        }
        catch {
            return;
        }
    }
    async atomicWrite(target, content) {
        const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
        try {
            await mkdir(dirname(target), { recursive: true });
            await writeFile(temp, content, { encoding: 'utf8', mode: 0o644 });
            await rename(temp, target);
        }
        catch (error) {
            await unlink(temp).catch(() => undefined);
            throw new SectaryError('soul_io', `unable to write ${target === this.path ? 'SOUL.md' : 'SOUL.md backup'} (${ioCode(error)})`, 500);
        }
    }
}
//# sourceMappingURL=soul.js.map