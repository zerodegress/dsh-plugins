import type { FileSystem } from '@deepseek-ai/dsh-fs';
export declare const LOCAL_REFS = "refs/heads/";
export declare const REMOTE_REFS = "refs/remotes/";
export declare const LOG_AT_TEMPLATE = "commit_id ++ \"\\t\" ++ commit_id.short(8) ++ \"\\t\" ++ local_bookmarks.map(|b| b.name()).join(\"\\t\") ++ \"\\n\"";
export declare const BOOKMARK_TEMPLATE = "name ++ \"\\t\" ++ if(remote, remote, \"\") ++ \"\\t\" ++ conflict ++ \"\\t\" ++ try(normal_target.commit_id(), \"\") ++ \"\\n\"";
export declare const WORKSPACE_TEMPLATE = "name ++ \"\\t\" ++ if(root, root, \"\") ++ \"\\t\" ++ target.commit_id() ++ \"\\t\" ++ target.local_bookmarks().map(|b| b.name()).join(\"\\t\") ++ \"\\n\"";
export declare const COMMIT_ID_TEMPLATE = "commit_id ++ \"\\n\"";
export declare const EMPTY_TEMPLATE = "empty ++ \"\\n\"";
export declare const COMMIT_ID: RegExp;
export interface AtInfo {
    readonly full: string;
    readonly short: string;
    readonly bookmarks: readonly string[];
}
export interface Bookmark {
    readonly name: string;
    readonly remote: string;
    readonly conflict: boolean;
    readonly target: string;
}
export interface WorkspaceEntry {
    readonly name: string;
    readonly root: string | undefined;
    readonly target: string;
    readonly bookmarks: readonly string[];
}
export interface RemoteEntry {
    readonly name: string;
    readonly url: string;
}
export interface WorkspaceIndexEntry {
    readonly name: string;
    readonly path: string;
}
export declare function relativePath(value: unknown): boolean;
export declare function validBranchName(name: string): boolean;
export declare function within(root: string, target: string): boolean;
export declare function findWorkspaceRoot(fs: FileSystem, start: string, signal: AbortSignal): Promise<string | undefined>;
export declare function sharedJjRepo(fs: FileSystem, workspaceRoot: string, signal: AbortSignal): Promise<string | undefined>;
export declare function parseAt(stdout: string): AtInfo | undefined;
export declare function parseBookmarks(stdout: string): Bookmark[];
export declare function parseWorkspaces(stdout: string): WorkspaceEntry[];
export declare function parseRemotes(stdout: string): RemoteEntry[];
export declare function remoteRepository(url: string | undefined): string | null;
export declare function parseWorkspaceIndex(bytes: Uint8Array): WorkspaceIndexEntry[] | undefined;
export declare function isRegisteredWorkspace(fs: FileSystem, workspaceRoot: string, sharedRepo: string, signal: AbortSignal): Promise<boolean>;
//# sourceMappingURL=jj.d.ts.map