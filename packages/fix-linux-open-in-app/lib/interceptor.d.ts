export interface DesktopFileOpenRequest {
    readonly path: string;
    readonly action?: 'open' | 'reveal';
    readonly application?: string;
}
export interface DesktopFileOpenValue {
    readonly opened: true;
}
export interface HostFileSystem {
    processPathFromHostPath(hostPath: string): string | undefined;
    resolve(path: string, opts?: {
        readonly cwd?: string;
        readonly signal?: AbortSignal;
    }): Promise<unknown>;
    processPath(target: unknown): string;
}
export interface DesktopFilesService {
    readonly ctx?: {
        readonly fs?: HostFileSystem | undefined;
    } | undefined;
    open(request: DesktopFileOpenRequest, signal: AbortSignal): Promise<DesktopFileOpenValue>;
}
export interface CommandRunner {
    (command: string, args: readonly string[], signal: AbortSignal, window: 'hidden' | 'visible'): Promise<unknown>;
}
export interface HostFacts {
    readonly platform?: NodeJS.Platform | undefined;
    readonly env?: NodeJS.ProcessEnv | undefined;
    readonly osRelease?: string | undefined;
}
export interface InterceptorInternals extends HostFacts {
    readonly run?: CommandRunner | undefined;
}
interface ResolvedHostFacts {
    readonly platform: NodeJS.Platform;
    readonly env: NodeJS.ProcessEnv;
    readonly osRelease: string;
}
export declare function resolveHostFacts(internals?: HostFacts): ResolvedHostFacts;
export declare function isWslHost(facts?: HostFacts): boolean;
export declare function isDefaultOpenRequest(request: DesktopFileOpenRequest): boolean;
export declare function shouldInterceptOpen(request: DesktopFileOpenRequest, facts?: HostFacts): boolean;
export declare const runNativeCommand: CommandRunner;
export declare function resolveVerifiedHostPath(fs: HostFileSystem | undefined, path: string, signal: AbortSignal): Promise<string | undefined>;
export declare function interceptDesktopFiles(service: DesktopFilesService, internals?: InterceptorInternals): (() => void) | undefined;
export {};
//# sourceMappingURL=interceptor.d.ts.map