import { Inject, Injectable } from '@nestjs/common';
import { setTimeout as delay } from 'node:timers/promises';
import { APP_CONFIG, type AppConfig } from '../config';
import type { BrowserAction } from '../browser/browser-action';
import { classify, configureProviders, decodeResponse, type Attempt, type Failure, type Provider } from './provider';
import { parseToolCall } from './tool-calls';

export const LLM_FETCH = Symbol('LLM_FETCH');

type Outcome = { status: 'ok'; action: BrowserAction } | { status: Failure };
export type Proposal = Outcome & { attempts: Attempt[] };

const retryable = new Set<Failure>(['timeout', 'network', 'unavailable']);
const fallbackEligible = new Set<Failure>([...retryable, 'rate_limited', 'model_unavailable']);

async function untilAborted<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let abort: () => void = () => undefined;
  const interrupted = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([interrupted, work()]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

@Injectable()
export class LlmService {
  private readonly credentials: string[];
  private readonly providers: ReturnType<typeof configureProviders>;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(LLM_FETCH) fetcher: typeof fetch,
  ) {
    this.providers = configureProviders(config, fetcher);
    this.credentials = [config.OPENROUTER_API_KEY, config.GROQ_API_KEY]
      .filter((key): key is string => Boolean(key));
  }

  private containsCredential(value: string): boolean {
    return this.credentials.some((key) => value.includes(key));
  }

  async propose(prompt: string, cancellation?: AbortSignal): Promise<Proposal> {
    const attempts: Attempt[] = [];
    if (cancellation?.aborted) return { status: 'cancelled', attempts };
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 16_000 || this.containsCredential(prompt)) {
      return { status: 'invalid_input', attempts };
    }
    const { primary, fallback } = this.providers;
    if (!primary) return { status: 'unconfigured', attempts };

    const deadline = AbortSignal.timeout(this.config.LLM_TOTAL_TIMEOUT_MS);
    const budget = cancellation ? AbortSignal.any([cancellation, deadline]) : deadline;
    let outcome = await this.attempt(primary, prompt, budget, cancellation, attempts);
    if (outcome.status !== 'ok' && retryable.has(outcome.status) && !budget.aborted) {
      try {
        await delay(250, undefined, { signal: budget });
      } catch {
        return { status: cancellation?.aborted ? 'cancelled' : 'timeout', attempts };
      }
      outcome = await this.attempt(primary, prompt, budget, cancellation, attempts);
    }
    if (outcome.status !== 'ok' && fallbackEligible.has(outcome.status) && fallback && !budget.aborted) {
      outcome = await this.attempt(fallback, prompt, budget, cancellation, attempts);
    }
    return { ...outcome, attempts };
  }

  private async attempt(
    provider: Provider,
    prompt: string,
    budget: AbortSignal,
    cancellation: AbortSignal | undefined,
    attempts: Attempt[],
  ): Promise<Outcome> {
    if (budget.aborted) return { status: cancellation?.aborted ? 'cancelled' : 'timeout' };
    const signal = AbortSignal.any([budget, AbortSignal.timeout(this.config.LLM_ATTEMPT_TIMEOUT_MS)]);
    const started = performance.now();
    let usage: Partial<Attempt> | undefined;
    let outcome: Outcome;
    let response: Response | undefined;
    try {
      response = await untilAborted(signal, () => provider.request(prompt, signal));
      const received = response;
      const result = await untilAborted(signal, () => decodeResponse(provider.name, received, signal));
      usage = result.usage;
      if (result.failure) {
        outcome = { status: result.failure };
      } else {
        const action = parseToolCall(result.calls, provider.name !== 'ollama');
        outcome = action && !Object.values(action).some((value) => this.containsCredential(value))
          ? { status: 'ok', action } : { status: 'invalid_output' };
      }
    } catch {
      const httpFailure = response ? classify(response.status) : undefined;
      outcome = { status: httpFailure ?? (signal.aborted ? 'timeout' : 'network') };
    }
    if (cancellation?.aborted) outcome = { status: 'cancelled' };
    else if (budget.aborted) outcome = { status: 'timeout' };
    const { reportedModel, inputTokens, outputTokens, costUsd } = usage ?? {};
    attempts.push({
      provider: provider.name,
      configuredModel: this.containsCredential(provider.model) ? '[redacted]' : provider.model,
      reportedModel: reportedModel && !this.containsCredential(reportedModel) ? reportedModel : undefined,
      inputTokens, outputTokens, costUsd,
      elapsedMs: performance.now() - started,
      status: outcome.status,
    });
    return outcome;
  }
}
