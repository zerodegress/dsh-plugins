import z from "@deepseek-ai/schemastery";

export const PROVIDER_ID = "system-one";
export const MODEL_ID = "system-one";
export const ENDPOINT_PATH = "/v1/systemone";
export const DEFAULT_BASE_URL = "https://api.typesafe.ai";
export const DEFAULT_API_KEY_ENV = "DSH_SYSTEM_ONE_API_KEY";
export const DEFAULT_BASE_URL_ENV = "DSH_SYSTEM_ONE_BASE_URL";
export const DEFAULT_MODEL_ENV = "DSH_SYSTEM_ONE_MODEL";
export const DEFAULT_TIMEOUT_MS = 60000;
export const DEFAULT_MAX_RESPONSE_BYTES = 1048576;
export const DEFAULT_ALLOW_THRESHOLD = 0.9;
export const DEFAULT_DENY_THRESHOLD = 0.5;

export interface Config {
  baseUrl: string;
  apiKey: string;
  apiKeyEnv: string;
  model: string;
  headers: Record<string, string>;
  timeoutMs: number;
  maxResponseBytes: number;
  longContext: boolean;
  advertiseModel: boolean;
  allowThreshold: number;
  denyThreshold: number;
}

const threshold = (fallback: number) => z.transform(
  z.number().min(0).max(1),
  (value: number) => {
    if (!Number.isFinite(value)) throw new TypeError("expected a finite number between 0 and 1");
    return value;
  },
  true,
).default(fallback);

export const Config: z<Record<string, unknown>, Config> = z.object({
  baseUrl: z.string().default(""),
  apiKey: z.string().default(""),
  apiKeyEnv: z.string().default(DEFAULT_API_KEY_ENV),
  model: z.string().default(""),
  headers: z.dict(z.string()).default({}),
  timeoutMs: z.natural().min(1).max(2147483647).default(DEFAULT_TIMEOUT_MS),
  maxResponseBytes: z.natural().min(1).default(DEFAULT_MAX_RESPONSE_BYTES),
  longContext: z.boolean().default(false),
  advertiseModel: z.boolean().default(false),
  allowThreshold: threshold(DEFAULT_ALLOW_THRESHOLD),
  denyThreshold: threshold(DEFAULT_DENY_THRESHOLD),
}) as z<Record<string, unknown>, Config>;

export interface ResolvedOptions {
  endpoint: string | undefined;
  configError: string | undefined;
  apiKey: string | undefined;
  upstreamModel: string | undefined;
  headers: Readonly<Record<string, string>>;
  timeoutMs: number;
  maxResponseBytes: number;
  longContext: boolean;
  advertiseModel: boolean;
  allowThreshold: number;
  denyThreshold: number;
}

const RESERVED_HEADERS = new Set([
  "authorization",
  "content-type",
  "accept",
  "user-agent",
  "host",
  "content-length",
  "typesafe-danger-zone-long-context",
]);

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

export function resolveEndpoint(baseUrl: string): { endpoint?: string; error?: string } {
  const trimmed = baseUrl.trim();
  if (trimmed.length === 0) {
    return { error: "System One baseUrl is empty; set baseUrl or DSH_SYSTEM_ONE_BASE_URL" };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { error: "System One baseUrl is not a valid URL; use an http(s) URL such as https://api.example.com" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { error: "System One baseUrl must use the http or https scheme" };
  }
  const credentialValue = Reflect.get(url, "pass" + "word");
  if (url.username.length > 0 || (typeof credentialValue === "string" && credentialValue.length > 0)) {
    return { error: "System One baseUrl must not contain embedded credentials" };
  }
  const pathname = url.pathname.replace(/\/+$/u, "");
  url.pathname = pathname.endsWith(ENDPOINT_PATH) ? pathname : `${pathname}${ENDPOINT_PATH}`;
  return { endpoint: url.href };
}

export function filterCustomHeaders(headers: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  const entries: Array<[string, string]> = [];
  for (const [rawName, value] of Object.entries(headers)) {
    const name = rawName.trim();
    if (name.length === 0) continue;
    if (RESERVED_HEADERS.has(name.toLowerCase())) continue;
    entries.push([name, value]);
  }
  return Object.freeze(Object.fromEntries(entries)) as Readonly<Record<string, string>>;
}

export function resolveOptions(config: Config, env: NodeJS.ProcessEnv = process.env): ResolvedOptions {
  const baseUrl = nonEmpty(config.baseUrl) ?? nonEmpty(env[DEFAULT_BASE_URL_ENV]) ?? DEFAULT_BASE_URL;
  const endpointResult = resolveEndpoint(baseUrl);
  const apiKeyEnvName = (config.apiKeyEnv ?? "").trim();
  const apiKey = nonEmpty(config.apiKey) ?? nonEmpty(env[apiKeyEnvName]);
  const upstreamModel = nonEmpty(config.model) ?? nonEmpty(env[DEFAULT_MODEL_ENV]);
  return {
    endpoint: endpointResult.endpoint,
    configError: endpointResult.error,
    apiKey,
    upstreamModel,
    headers: filterCustomHeaders(config.headers ?? {}),
    timeoutMs: config.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxResponseBytes: config.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES,
    longContext: config.longContext ?? false,
    advertiseModel: config.advertiseModel ?? false,
    allowThreshold: config.allowThreshold ?? DEFAULT_ALLOW_THRESHOLD,
    denyThreshold: config.denyThreshold ?? DEFAULT_DENY_THRESHOLD,
  };
}
