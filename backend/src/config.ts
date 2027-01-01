import { z } from 'zod';

const configSchema = z.object({
  HOST: z.union([z.ipv4(), z.ipv6()]).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  BROWSER_TIMEOUT_MS: z.coerce.number().int().min(1).max(60_000).default(10_000),
});

export const APP_CONFIG = Symbol('APP_CONFIG');
export type AppConfig = z.output<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const keys = result.error.issues.map(({ path }) => path.join('.'));
    throw new Error(`Invalid configuration: ${keys.join(', ')}`);
  }
  return result.data;
}
