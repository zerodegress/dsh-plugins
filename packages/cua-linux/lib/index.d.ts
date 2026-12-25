import type { Context } from '@deepseek-ai/cordis'
import type z from '@deepseek-ai/schemastery'
import type { CuaConfig } from '@deepseek-ai/dsh-cua'

export type Config = CuaConfig

export declare const name: 'dsh-cua-linux'
export declare const inject: string[]
export declare const Config: z<Record<string, unknown>, Config>
export declare function findComputerUseLinux(configured: string | undefined, env?: NodeJS.ProcessEnv): string
export declare function apply(ctx: Context, config: Config): Promise<void>
