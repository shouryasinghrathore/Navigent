require('reflect-metadata');

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright');
const { BrowserService } = require('../dist/browser/browser.service');
const { loadConfig } = require('../dist/config');

test('real Chromium observes the fixture in fresh contexts and disconnects after each run', async () => {
  const browsers = [];
  const service = new BrowserService(loadConfig({}), {
    async launch(options) {
      assert.deepEqual(Object.keys(options.env).sort(), ['HOME', 'LANG', 'PATH', 'TMPDIR']);
      assert.equal(options.handleSIGHUP, false);
      assert.equal(options.handleSIGINT, false);
      assert.equal(options.handleSIGTERM, false);
      const browser = await chromium.launch(options);
      browsers.push(browser);
      return browser;
    },
  });

  try {
    for (let index = 0; index < 2; index += 1) {
      assert.deepEqual(await service.observeFixture(), {
        title: 'Navigent Fixture',
        heading: 'Browser foundation',
      });
      assert.equal(browsers[index].isConnected(), false);
      assert.equal(browsers[index].contexts().length, 0);
    }
  } finally {
    await service.onModuleDestroy();
    await Promise.all(browsers.map((browser) => browser.close()));
  }
});

test('context setup failure closes Chromium and allows another run', async () => {
  let closes = 0;
  const service = new BrowserService(loadConfig({}), {
    async launch() {
      return {
        async newContext() { throw new Error('Context setup failed'); },
        async close() { closes += 1; },
      };
    },
  });
  await assert.rejects(service.observeFixture(), /Context setup failed/);
  await assert.rejects(service.observeFixture(), /Context setup failed/);
  assert.equal(closes, 2);
});

test('a stalled page times out and closes its owning browser', async () => {
  let browserClosed = false;
  const pendingPage = Promise.withResolvers();
  const service = new BrowserService(loadConfig({ BROWSER_TIMEOUT_MS: '100' }), {
    async launch() {
      return {
        async newContext(options) {
          assert.deepEqual(options, {
            offline: true,
            acceptDownloads: false,
            serviceWorkers: 'block',
          });
          return { newPage: () => pendingPage.promise };
        },
        async close() {
          browserClosed = true;
          pendingPage.reject(new Error('Browser closed'));
        },
      };
    },
  });
  await assert.rejects(service.observeFixture(), /Fixture observation timed out/);
  assert.equal(browserClosed, true);
});

test('overlapping runs are rejected and shutdown waits for active cleanup', async () => {
  const cleanupStarted = Promise.withResolvers();
  const releaseCleanup = Promise.withResolvers();
  const service = new BrowserService(loadConfig({}), {
    async launch() {
      return {
        async newContext() { throw new Error('Context setup failed'); },
        async close() {
          cleanupStarted.resolve();
          await releaseCleanup.promise;
        },
      };
    },
  });

  const observation = assert.rejects(service.observeFixture(), /Context setup failed/);
  await cleanupStarted.promise;
  try {
    await assert.rejects(service.observeFixture(), /already active/);
    let shutdownComplete = false;
    const shutdown = service.onModuleDestroy().then(() => { shutdownComplete = true; });
    await assert.rejects(service.observeFixture(), /shutting down/);
    assert.equal(shutdownComplete, false);
    releaseCleanup.resolve();
    await Promise.all([observation, shutdown]);
    assert.equal(shutdownComplete, true);
  } finally {
    releaseCleanup.resolve();
    await observation;
  }
});
