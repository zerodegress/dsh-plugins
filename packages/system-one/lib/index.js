import { SystemOneAdapter } from "./adapter.js";
import { PROVIDER_ID, resolveOptions } from "./config.js";
export * from "./config.js";
export * from "./review.js";
export * from "./adapter.js";
export const name = "system-one";
export const inject = ["llm"];
export function apply(ctx, config) {
    const options = resolveOptions(config);
    ctx.llm.registerAdapter([PROVIDER_ID], new SystemOneAdapter(options));
}
//# sourceMappingURL=index.js.map