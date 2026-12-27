import { type SoulReadResult } from '../shared.js';
export declare const DEFAULT_SOUL: string;
export declare class SoulStore {
    readonly path: string;
    readonly displayPath: string;
    readonly maxBytes: number;
    readonly defaultContent: string;
    private lastGood;
    private backedUp;
    private readonly backupPath;
    constructor(path: string, displayPath: string, maxBytes?: number, defaultContent?: string);
    read(): Promise<SoulReadResult>;
    write(content: string): Promise<SoulReadResult>;
    reset(): Promise<SoulReadResult>;
    prompt(): string;
    private state;
    ensureDefault(): Promise<void>;
    private lastGoodContent;
    private writeBackup;
    private atomicWrite;
}
//# sourceMappingURL=soul.d.ts.map