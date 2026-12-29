export declare function redactSecrets(text: string): string;
export interface SanitizeOptions {
    readonly maxStringChars: number;
}
export declare function sanitizeValue(value: unknown, options: SanitizeOptions, seen?: WeakSet<object>): unknown;
export declare function sanitizeJson(value: unknown, maxStringChars: number, space?: number): string;
//# sourceMappingURL=redaction.d.ts.map