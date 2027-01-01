import { z } from 'zod';

const modelId = z.string().trim().min(1).max(200);
const key = z.string().trim().min(1).max(512).optional();
const llmTimeout = z.coerce.number().int().min(1).max(120_000);

const configSchema = z.object({
  HOST: z.union([z.ipv4(), z.ipv6()]).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  BROWSER_TIMEOUT_MS: z.coerce.number().int().min(1).max(60_000).default(10_000),
  LLM_MODE: z.enum(['hosted', 'ollama']).default('hosted'),
  OPENROUTER_API_KEY: key,
  OPENROUTER_MODEL: modelId.refine(
    (id) => id === 'openrouter/free' || /^[\w.-]+\/[\w.-]+:free$/.test(id),
  ).default('openrouter/free'),
  GROQ_API_KEY: key,
  GROQ_MODEL: modelId.default('openai/gpt-oss-120b'),
  GROQ_FREE_PLAN: z.enum(['0', '1']).default('0'),
  OLLAMA_MODEL: modelId.refine((id) => /^[\w./:-]+$/.test(id) && !/[-:]cloud$/i.test(id)).optional(),
  OLLAMA_NO_CLOUD: z.enum(['0', '1']).default('0'),
  LLM_ATTEMPT_TIMEOUT_MS: llmTimeout.default(10_000),
  LLM_TOTAL_TIMEOUT_MS: llmTimeout.default(25_000),
}).superRefine((config, ctx) => {
  if (config.LLM_MODE !== 'ollama') return;
  if (!config.OLLAMA_MODEL) {
    ctx.addIssue({ code: 'custom', path: ['OLLAMA_MODEL'], message: 'Local model required' });
  }
  if (config.OLLAMA_NO_CLOUD !== '1') {
    ctx.addIssue({ code: 'custom', path: ['OLLAMA_NO_CLOUD'], message: 'Local-only daemon required' });
  }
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
