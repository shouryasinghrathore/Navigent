require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { loadConfig } = require('../dist/config');

function appSettings({ HOST, PORT, BROWSER_TIMEOUT_MS }) {
  return { HOST, PORT, BROWSER_TIMEOUT_MS };
}

test('configuration defaults and environment overrides', () => {
  assert.deepEqual(appSettings(loadConfig({})), {
    HOST: '127.0.0.1',
    PORT: 3000,
    BROWSER_TIMEOUT_MS: 10_000,
  });
  assert.deepEqual(appSettings(loadConfig({
    HOST: '::1',
    PORT: '8080',
    BROWSER_TIMEOUT_MS: '500',
    UNRELATED: 'ignored',
  })), {
    HOST: '::1',
    PORT: 8080,
    BROWSER_TIMEOUT_MS: 500,
  });
});

test('configuration rejects invalid host, port, and timeout values', () => {
  for (const [key, value] of [
    ['HOST', 'https://example.test'],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '1.5'],
    ['PORT', ''],
    ['BROWSER_TIMEOUT_MS', '0'],
    ['BROWSER_TIMEOUT_MS', '60001'],
    ['BROWSER_TIMEOUT_MS', 'NaN'],
  ]) {
    assert.throws(() => loadConfig({ [key]: value }), new RegExp(key));
  }
});

test('GET /health serves the expected JSON over HTTP', async () => {
  const config = loadConfig({});
  const app = await NestFactory.create(AppModule.register(config), { logger: false });
  try {
    await app.listen(0, config.HOST);
    const response = await fetch(`${await app.getUrl()}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  } finally {
    await app.close();
  }
});
