import { LlmAdapter, type GenerateOptions, type LlmModelInfo, type LlmProviderInfo, type LlmResolvedModelInfo, type StreamChunk } from "@deepseek-ai/dsh-llm";
import { type ResolvedOptions } from "./config.js";
export declare class SystemOneAdapter extends LlmAdapter {
    private readonly options;
    constructor(options: ResolvedOptions);
    providerInfo(provider: string): LlmProviderInfo;
    listModels(provider: string): Promise<readonly LlmModelInfo[]>;
    resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo>;
    private requestDecision;
    stream(options: GenerateOptions): AsyncGenerator<StreamChunk>;
}
export declare function createSystemOneAdapter(options: ResolvedOptions): SystemOneAdapter;
//# sourceMappingURL=adapter.d.ts.map