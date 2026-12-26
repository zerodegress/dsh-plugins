import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-llm";
import { SystemOneAdapter } from "./adapter.js";
import { PROVIDER_ID, resolveOptions, type Config } from "./config.js";

export * from "./config.js";
export * from "./review.js";
export * from "./adapter.js";

export const name = "system-one";
export const inject = ["llm"];

export function apply(ctx: Context, config: Config): void {
  const options = resolveOptions(config);
  ctx.llm.registerAdapter([PROVIDER_ID], new SystemOneAdapter(options));
}
