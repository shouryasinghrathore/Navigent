require('reflect-metadata');

const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { test } = require('node:test');
const { chromium } = require('playwright');
const { BrowserService } = require('../dist/browser/browser.service');
const { FIXTURE_URL } = require('../dist/browser/browser-session');
const { loadConfig } = require('../dist/config');

function createService() {
  const state = { browsers: [] };
  const service = new BrowserService(loadConfig({}), {
    async launch(options) {
      const browser = await chromium.launch(options);
      state.browsers.push(browser);
      return browser;
    },
  });
  return { service, state };
}

async function observe(session) {
  const result = await session.execute({ tool: 'observe' });
  assert.equal(result.status, 'ok');
  return result;
}

function element(observation, name, role) {
  const match = observation.elements.find((entry) => entry.name === name);
  assert.ok(match, name);
  if (role) assert.equal(match.role, role);
  return match.id;
}

test('fixture tools navigate, observe, click, type, select, scroll and isolate tab references', async () => {
  const { service, state } = createService();
  let previousTab;
  let previousElement;
  try {
    await service.withFixtureSession(async (session) => {
      const initial = await observe(session);
      previousTab = initial.tabId;
      const toggle = element(initial.observation, 'Show details', 'button');
      assert.equal((await session.execute({ tool: 'click', elementId: toggle })).status, 'ok');
      let { observation } = await observe(session);
      assert.match(observation.text, /Details shown/);
      assert.doesNotMatch(JSON.stringify(observation), /fixture-secret/);
      assert.equal(observation.elements.some(({ name }) => name === 'Password'), false);
      const page = state.browsers[0].contexts()[0].pages()[0];

      const search = element(observation, 'Search', 'textbox');
      assert.equal((await session.execute({ tool: 'type', elementId: search, text: 'test query' })).status, 'ok');
      assert.equal(await page.getByLabel('Search').inputValue(), 'test query');
      ({ observation } = await observe(session));
      assert.doesNotMatch(JSON.stringify(observation), /test query/);

      const color = element(observation, 'Color', 'combobox');
      assert.equal((await session.execute({ tool: 'select', elementId: color, value: 'green' })).status, 'ok');
      assert.equal(await page.getByLabel('Color').inputValue(), 'green');
      assert.equal((await session.execute({ tool: 'scroll', direction: 'down' })).status, 'ok');
      ({ observation } = await observe(session));
      assert.ok(observation.scrollY > 0);
      previousElement = element(observation, 'Details page', 'link');

      const tab = await session.execute({ tool: 'open_tab', url: FIXTURE_URL + 'details' });
      assert.equal(tab.status, 'ok');
      assert.notEqual(tab.tabId, initial.tabId);
      assert.equal((await observe(session)).observation.title, 'Details');
      assert.deepEqual(await session.execute({ tool: 'click', elementId: previousElement }), { status: 'stale' });
      assert.equal((await session.execute({ tool: 'switch_tab', tabId: initial.tabId })).status, 'ok');
      assert.equal((await observe(session)).observation.title, 'Browser tools');
      assert.equal((await session.execute({ tool: 'navigate', url: FIXTURE_URL + 'details' })).status, 'ok');
      assert.equal((await observe(session)).observation.title, 'Details');
      for (let i = 0; i < 2; i += 1) {
        assert.equal((await session.execute({ tool: 'open_tab', url: FIXTURE_URL })).status, 'ok');
      }
      assert.deepEqual(await session.execute({ tool: 'open_tab', url: FIXTURE_URL }), { status: 'tab_limit' });
    });

    await service.withFixtureSession(async (session) => {
      assert.deepEqual(await session.execute({ tool: 'switch_tab', tabId: previousTab }), { status: 'stale' });
      assert.deepEqual(await session.execute({ tool: 'click', elementId: previousElement }), { status: 'stale' });
    });
    assert.ok(state.browsers.every((browser) => !browser.isConnected()));
  } finally {
    await service.onModuleDestroy();
  }
});

test('tool policy rejects malformed actions, stale nodes, and unsafe destinations', async () => {
  const { service, state } = createService();
  await service.withFixtureSession(async (session) => {
    assert.deepEqual(await session.execute({ tool: 'observe', script: 'return 1' }), { status: 'invalid_input' });
    for (const url of [
      'file:///etc/passwd', 'javascript:void(0)', 'data:text/html,test', 'http://localhost/',
      'https://192.168.1.1/', 'https://[::1]/', 'https://169.254.169.254/',
      'https://navigent.test.example/', 'https://navigent.test@blocked.test/',
    ]) {
      assert.deepEqual(await session.execute({ tool: 'navigate', url }), { status: 'blocked' });
    }
    const { observation } = await observe(session);
    for (const name of ['Blocked destination', 'Unexpected popup', 'Download']) {
      assert.deepEqual(await session.execute({ tool: 'click', elementId: element(observation, name) }), { status: 'blocked' });
    }

    const page = state.browsers[0].contexts()[0].pages()[0];
    await page.locator('summary').evaluate((node) => node.replaceWith(node.cloneNode(true)));
    assert.deepEqual(await session.execute({
      tool: 'click', elementId: element(observation, 'Show details'),
    }), { status: 'stale' });
  });
});

test('context egress blocks direct requests and redirect targets before reaching loopback', async () => {
  let requests = 0;
  const server = createServer((_, response) => { requests += 1; response.end('unexpected'); });
  server.on('upgrade', (_, socket) => { requests += 1; socket.destroy(); });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const destination = `http://127.0.0.1:${server.address().port}/`;
    const { service, state } = createService();
    await service.withFixtureSession(async () => {
      const context = state.browsers[0].contexts()[0];
      const page = context.pages()[0];
      await assert.rejects(page.goto(destination), /BLOCKED_BY_CLIENT/);
      const redirectUrl = FIXTURE_URL + 'test-redirect';
      await context.route(redirectUrl, (route) => route.fulfill({
        status: 302, headers: { location: destination },
      }));
      await assert.rejects(page.goto(redirectUrl));
      const resourcePage = await context.newPage();
      const resourceUrl = FIXTURE_URL + 'test-resources';
      await context.route(resourceUrl, (route) => route.fulfill({
        contentType: 'text/html', body: '<!doctype html><title>Resource test</title>',
      }));
      await resourcePage.goto(resourceUrl);
      const socketResult = await resourcePage.evaluate((url) => new Promise((resolve) => {
        const socket = new WebSocket(url);
        socket.onopen = () => { socket.close(); resolve('open'); };
        socket.onclose = () => resolve('closed');
      }), destination.replace('http:', 'ws:'));
      assert.equal(socketResult, 'closed');
      const subresource = resourcePage.waitForEvent('requestfailed', {
        predicate: (request) => request.url() === destination,
      });
      await resourcePage.evaluate((url) => { document.body.appendChild(new Image()).src = url; }, destination);
      await subresource;
    });
    assert.equal(requests, 0);
  } finally {
    server.close();
  }
});

test('a stalled command rejects overlap, times out, and releases the run after disposal', async () => {
  let closes = 0;
  const page = {
    on() {},
    async goto() {},
    isClosed: () => false,
    evaluate: () => new Promise(() => {}),
  };
  const context = {
    async routeWebSocket() {},
    async route() {},
    async newPage() { return page; },
  };
  const service = new BrowserService(loadConfig({ BROWSER_TIMEOUT_MS: '100' }), {
    async launch() {
      return {
        async newContext() { return context; },
        async close() { closes += 1; },
      };
    },
  });
  for (let run = 0; run < 2; run += 1) {
    await service.withFixtureSession(async (session) => {
      const stalled = session.execute({ tool: 'observe' });
      assert.deepEqual(await session.execute({ tool: 'observe' }), { status: 'busy' });
      await assert.rejects(service.observeFixture(), /already active/);
      assert.deepEqual(await stalled, { status: 'timeout' });
      assert.deepEqual(await session.execute({ tool: 'observe' }), { status: 'browser_failure' });
    });
  }
  assert.equal(closes, 2);
  await service.onModuleDestroy();
});

test('fixture session setup failure closes its browser and allows a retry', async () => {
  let closes = 0;
  const service = new BrowserService(loadConfig({}), {
    async launch() {
      return {
        async newContext() { throw new Error('Context setup failed'); },
        async close() { closes += 1; },
      };
    },
  });
  for (let run = 0; run < 2; run += 1) {
    await assert.rejects(service.withFixtureSession(async () => {
      assert.fail('Session callback ran after setup failed');
    }), /Context setup failed/);
  }
  assert.equal(closes, 2);
  await service.onModuleDestroy();
});
