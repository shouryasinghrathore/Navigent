require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { loadConfig } = require('../dist/config');
const { LlmService } = require('../dist/llm/llm.service');

const hosted = { OPENROUTER_API_KEY: 'mock-primary', GROQ_API_KEY: 'mock-fallback', GROQ_FREE_PLAN: '1' };
const local = { LLM_MODE: 'ollama', OLLAMA_MODEL: 'local-model:latest', OLLAMA_NO_CLOUD: '1' };
const call = (name = 'observe', args = '{}') => ({ type: 'function', function: { name, arguments: args } });
const completion = (calls = [call()], usage = {}) => ({
  model: 'reported-model', choices: [{ message: { tool_calls: calls } }], usage,
});

function setup(env, ...responses) {
  const requests = [];
  const service = new LlmService(loadConfig(env), async (url, options) => {
    requests.push({ url, ...options, body: JSON.parse(options.body) });
    const response = responses.shift();
    if (typeof response === 'function') return response(options.signal);
    return response instanceof Response ? response : Response.json(response ?? {});
  });
  return { service, requests };
}

test('hosted primary advertises the shared strict browser schemas and limits routing to free models', async () => {
  const { service, requests } = setup(
    hosted,
    completion([call('scroll', '{"direction":"down"}')], {
      prompt_tokens: 18, completion_tokens: 6, cost: 0,
    }),
  );
  const result = await service.propose('Scroll down on the synthetic fixture.');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.action, { tool: 'scroll', direction: 'down' });
  assert.equal(requests.length, 1);
  const [{ url, body, redirect, headers }] = requests;
  assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(redirect, 'error');
  assert.equal(headers.authorization, 'Bearer mock-primary');
  assert.equal(body.model, 'openrouter/free');
  assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0 });
  assert.equal(body.models, undefined);
  assert.deepEqual(body.plugins, ['web', 'moderation', 'alignment', 'armor', 'file-parser']
    .map((id) => ({ id, enabled: false })));
  assert.equal(body.parallel_tool_calls, false);
  assert.equal(body.tools.length, 8);
  const scroll = body.tools.find((tool) => tool.function.name === 'scroll').function.parameters;
  assert.deepEqual(scroll.required, ['direction']);
  assert.equal(scroll.additionalProperties, false);
  assert.deepEqual(scroll.properties.direction.enum, ['up', 'down']);
  const [attempt] = result.attempts;
  assert.equal(attempt.configuredModel, 'openrouter/free');
  assert.equal(attempt.reportedModel, 'reported-model');
  assert.equal(attempt.inputTokens, 18);
  assert.equal(attempt.outputTokens, 6);
  assert.equal(attempt.costUsd, 0);
  assert.ok(attempt.elapsedMs >= 0);
});

test('rejects invalid model output without retries or fallback and retains reported usage', async () => {
  for (const calls of [
    [], [call(), call()], [call('unsupported')], [call('observe', '{')],
    [call('observe', '{"extra":true}')], [call('observe', '{"tool":"navigate"}')],
    [call('observe', '{"__proto__":{}}')], [call('observe', {})],
    [call('click', '{"elementId":"invalid"}')], [call('scroll', '{"direction":"left"}')],
  ]) {
    const { service, requests } = setup(hosted, completion(calls, { prompt_tokens: 12 }));
    const result = await service.propose('Inspect the synthetic fixture.');
    assert.equal(result.status, 'invalid_output');
    assert.equal(result.attempts[0].inputTokens, 12);
    assert.equal(result.attempts[0].outputTokens, undefined);
    assert.equal(requests.length, 1);
  }
  const { service } = setup(hosted, {
    choices: [{ message: { content: 'I observed the page.' } }],
  });
  assert.equal((await service.propose('Observe.')).status, 'invalid_output');
});

test('Groq fallback gets one attempt following a bounded OpenRouter retry', async () => {
  const unavailable = () => new Response(null, { status: 503 });
  const { service, requests } = setup(
    { ...hosted, OPENROUTER_MODEL: 'mock/model:free', GROQ_MODEL: 'mock-groq-model' },
    unavailable(), unavailable(), completion([call()], { prompt_tokens: 7, completion_tokens: 2 }),
  );
  const result = await service.propose('Observe.');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.attempts.map(({ provider, status }) => [provider, status]), [
    ['openrouter', 'unavailable'], ['openrouter', 'unavailable'], ['groq', 'ok'],
  ]);
  assert.deepEqual(requests.map(({ body }) => body.model), [
    'mock/model:free', 'mock/model:free', 'mock-groq-model',
  ]);
  assert.equal(requests[2].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(requests[2].headers.authorization, 'Bearer mock-fallback');
  assert.equal(requests[2].body.provider, undefined);
  assert.equal(result.attempts[2].outputTokens, 2);
  assert.equal(result.attempts[2].costUsd, undefined);
});

test('transport errors retry once and fallback failure ends the proposal', async () => {
  const offline = () => { throw new TypeError('mock transport failure'); };
  const { service, requests } = setup(hosted, offline, offline, offline);
  const result = await service.propose('Observe.');
  assert.equal(result.status, 'network');
  assert.deepEqual(result.attempts.map(({ status }) => status), ['network', 'network', 'network']);
  assert.equal(requests.length, 3);
});

test('quota and recognized capability failures go directly to fallback, while other 4xx stop', async () => {
  for (const response of [
    new Response(null, { status: 429 }),
    Response.json({ error: { code: 404, message: 'No endpoints found that support tool use.' } }, { status: 404 }),
  ]) {
    const { service, requests } = setup(hosted, response, completion());
    assert.equal((await service.propose('Observe.')).status, 'ok');
    assert.equal(requests.length, 2);
  }
  for (const status of [400, 401, 402, 403, 404]) {
    const { service, requests } = setup(hosted, new Response(null, { status }));
    assert.equal((await service.propose('Observe.')).status, 'request_rejected');
    assert.equal(requests.length, 1);
  }
  const { service, requests } = setup(
    { ...hosted, GROQ_FREE_PLAN: '0' }, new Response(null, { status: 429 }),
  );
  assert.equal((await service.propose('Observe.')).status, 'rate_limited');
  assert.equal(requests.length, 1);
});

test('Ollama uses the loopback endpoint and normalizes object arguments and token counts', async () => {
  const { service, requests } = setup({ ...hosted, ...local }, {
    model: 'local-model:latest', done: true, message: { tool_calls: [call('observe', {})] },
    prompt_eval_count: 9, eval_count: 3,
  }, new Response(null, { status: 429 }));
  const result = await service.propose('Observe.');
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.action, { tool: 'observe' });
  assert.equal(result.attempts[0].inputTokens, 9);
  assert.equal(result.attempts[0].outputTokens, 3);
  assert.equal(result.attempts[0].costUsd, undefined);
  assert.equal((await service.propose('Observe.')).status, 'rate_limited');
  assert.deepEqual(requests.map(({ url, headers }) => [url, headers.authorization]), [
    ['http://127.0.0.1:11434/api/chat', undefined], ['http://127.0.0.1:11434/api/chat', undefined],
  ]);
});

test('attempt timeout aborts transport, the shared deadline bounds retries, and cancellation stops early', async () => {
  // AbortSignal timers are unref'ed. Keep the test process alive while mock I/O stalls.
  const keepAlive = setInterval(() => {}, 1000);
  try {
    const stall = () => new Promise(() => {});
    const { service, requests } = setup({
      ...hosted, LLM_ATTEMPT_TIMEOUT_MS: '15', LLM_TOTAL_TIMEOUT_MS: '100',
    }, stall);
    const result = await service.propose('Observe.');
    assert.equal(result.status, 'timeout');
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(requests.length, 1);

    const controller = new AbortController();
    const cancelled = setup(hosted, stall);
    const work = cancelled.service.propose('Observe.', controller.signal);
    controller.abort();
    assert.equal((await work).status, 'cancelled');
    assert.equal(cancelled.requests.length, 1);
    assert.equal(cancelled.requests[0].signal.aborted, true);
    assert.equal((await cancelled.service.propose('Observe.', controller.signal)).attempts.length, 0);
  } finally {
    clearInterval(keepAlive);
  }
});

test('in-band OpenRouter errors drive fallback and preserve reported usage', async () => {
  const { service, requests } = setup(hosted, {
    ...completion([call()], { prompt_tokens: 14, completion_tokens: 1 }),
    error: { code: 429, message: 'mock-fallback rejected' },
  }, completion());
  const result = await service.propose('Observe.');
  assert.equal(result.status, 'ok');
  assert.equal(requests.length, 2);
  assert.equal(result.attempts[0].status, 'rate_limited');
  assert.equal(result.attempts[0].inputTokens, 14);
  assert.equal(result.attempts[0].outputTokens, 1);
  assert.doesNotMatch(JSON.stringify(result), /mock-fallback/);
});

test('truncated responses and reported OpenRouter charges stop without retries', async () => {
  const truncated = completion();
  truncated.choices[0].finish_reason = 'length';
  for (const [body, status] of [[truncated, 'invalid_output'], [
    completion([call()], { cost: 0.001 }), 'request_rejected',
  ]]) {
    const { service, requests } = setup(hosted, body);
    const result = await service.propose('Observe.');
    assert.equal(result.status, status);
    assert.equal(requests.length, 1);
    if (status === 'request_rejected') assert.equal(result.attempts[0].costUsd, 0.001);
  }
  const { service } = setup(local, {
    done: true, done_reason: 'length', message: { tool_calls: [call('observe', {})] },
  });
  assert.equal((await service.propose('Observe.')).status, 'invalid_output');
});

test('body deadlines cancel unread streams and preserve terminal HTTP status', async () => {
  const keepAlive = setInterval(() => {}, 1000);
  try {
    for (const status of [200, 400, 401, 402, 429]) {
      let cancelled = false;
      const body = new ReadableStream({ cancel() { cancelled = true; } });
      const { service, requests } = setup(
        { ...hosted, LLM_ATTEMPT_TIMEOUT_MS: '25', LLM_TOTAL_TIMEOUT_MS: '150' },
        new Response(body, { status }), completion(),
      );
      const result = await service.propose('Observe.');
      assert.equal(cancelled, true);
      if (status === 429) {
        assert.equal(result.status, 'ok');
        assert.equal(result.attempts[0].status, 'rate_limited');
        assert.equal(requests.length, 2);
      } else {
        assert.equal(result.status, status === 200 ? 'timeout' : 'request_rejected');
        assert.equal(requests.length, 1);
      }
    }
  } finally {
    clearInterval(keepAlive);
  }
});

test('credentials stay out of prompts, model metadata, and action proposals', async () => {
  const { service, requests } = setup(hosted, {
    ...completion([call('navigate', '{"url":"https://navigent.test/mock-fallback"}')]),
    model: 'echo/mock-primary',
  });
  assert.equal((await service.propose('Observe mock-primary.')).status, 'invalid_input');
  assert.equal(requests.length, 0);
  const result = await service.propose('Observe.');
  assert.equal(result.status, 'invalid_output');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].headers.authorization, 'Bearer mock-primary');
  assert.doesNotMatch(JSON.stringify(requests[0].body), /mock-primary|mock-fallback/);
  assert.doesNotMatch(JSON.stringify(result), /mock-primary|mock-fallback/);
});

test('configuration preserves credential-free startup and rejects paid or cloud settings', async () => {
  const { service, requests } = setup({});
  assert.equal((await service.propose('Observe.')).status, 'unconfigured');
  assert.equal((await service.propose('')).status, 'invalid_input');
  assert.equal(requests.length, 0);
  assert.throws(() => loadConfig({ OPENROUTER_MODEL: 'openrouter/auto' }), /OPENROUTER_MODEL/);
  assert.throws(() => loadConfig({ OPENROUTER_MODEL: 'mock/model' }), /OPENROUTER_MODEL/);
  assert.throws(() => loadConfig({ ...local, OLLAMA_MODEL: 'model:cloud' }), /OLLAMA_MODEL/);
  assert.throws(() => loadConfig({ ...local, OLLAMA_NO_CLOUD: '0' }), /OLLAMA_NO_CLOUD/);
  assert.throws(() => loadConfig({ LLM_MODE: 'ollama' }), /OLLAMA_MODEL/);
  assert.throws(() => loadConfig({ LLM_TOTAL_TIMEOUT_MS: '0' }), /LLM_TOTAL_TIMEOUT_MS/);
});

for (const [flag, mode] of [['LLM_SMOKE_OPENROUTER', 'hosted'], ['LLM_SMOKE_OLLAMA', 'ollama']]) {
  test(`opt-in ${mode} smoke test returns one observe proposal`, {
    skip: process.env[flag] !== '1',
    timeout: 125_000,
  }, async () => {
    const config = loadConfig({ ...process.env, LLM_MODE: mode, GROQ_FREE_PLAN: '0' });
    const service = new LlmService(config, globalThis.fetch);
    const result = await service.propose('Call observe exactly once with no arguments on this synthetic fixture.');
    assert.equal(result.status, 'ok');
    assert.deepEqual(result.action, { tool: 'observe' });
  });
}
