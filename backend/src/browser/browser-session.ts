import { randomUUID } from 'node:crypto';
import { errors, type BrowserContext, type ElementHandle, type Page } from 'playwright';
import { z } from 'zod';

export const FIXTURE_URL = 'https://navigent.test/';
const SECOND_FIXTURE_URL = 'https://navigent.test/details';
const FIXTURES = new Map([
  [FIXTURE_URL, `<!doctype html><title>Browser tools</title>
    <h1>Browser tools</h1><details><summary>Show details</summary>Details shown</details>
    <label>Search <input type="text"></label>
    <label for="color">Color</label>
    <select id="color"><option value="blue">Blue</option><option value="green">Green</option></select>
    <label>Password <input type="password" value="fixture-secret"></label>
    <a href="/details">Details page</a>
    <a href="https://blocked.test/">Blocked destination</a>
    <a href="/details" target="_blank">Unexpected popup</a>
    <a href="/details" download>Download</a>
    <div style="margin-top:1800px">End of fixture</div>`],
  [SECOND_FIXTURE_URL, '<!doctype html><title>Details</title><h1>Details</h1>'],
]);

const id = z.string().uuid();
const url = z.string().max(2048);
export const browserActionSchema = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('navigate'), url }),
  z.strictObject({ tool: z.literal('observe') }),
  z.strictObject({ tool: z.literal('click'), elementId: id }),
  z.strictObject({ tool: z.literal('type'), elementId: id, text: z.string().max(1024) }),
  z.strictObject({ tool: z.literal('scroll'), direction: z.enum(['up', 'down']) }),
  z.strictObject({ tool: z.literal('select'), elementId: id, value: z.string().max(256) }),
  z.strictObject({ tool: z.literal('open_tab'), url }),
  z.strictObject({ tool: z.literal('switch_tab'), tabId: id }),
]);

export type BrowserAction = z.infer<typeof browserActionSchema>;
type FailureCode = 'invalid_input' | 'blocked' | 'stale' | 'timeout' | 'browser_failure' | 'busy' | 'tab_limit';
interface ElementDescription {
  role: string;
  name: string;
  target: string;
}
interface Observation {
  title: string;
  text: string;
  scrollY: number;
  elements: { id: string; role: string; name: string }[];
}
export type BrowserResult =
  | { status: 'ok'; tabId: string; observation?: Observation }
  | { status: FailureCode };

export interface BrowserSession {
  execute(input: unknown): Promise<BrowserResult>;
}

const ACTIONABLE = 'a[href], button, summary, input[type=text], textarea, select';
const TAB_LIMIT = 4;
const ELEMENT_LIMIT = 32;

function describe(element: Element): ElementDescription | null {
  if (!element.isConnected || !element.matches('a[href], button, summary, input[type=text], textarea, select') ||
      element.closest('[hidden], [inert], [aria-hidden="true"]') ||
      element.matches(':disabled') || !element.getClientRects().length ||
      getComputedStyle(element).visibility !== 'visible') return null;
  const roles: Record<string, string> = {
    A: 'link', BUTTON: 'button', SUMMARY: 'button', INPUT: 'textbox',
    TEXTAREA: 'textbox', SELECT: 'combobox',
  };
  const labelledBy = element.getAttribute('aria-labelledby')?.split(/\s+/)
    .map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const labels = (element as HTMLInputElement).labels;
  const label = labels && Array.from(labels, (item) => item.textContent ?? '').join(' ').trim();
  const name = labelledBy || element.getAttribute('aria-label') || label ||
    (['A', 'BUTTON', 'SUMMARY'].includes(element.tagName) ? element.textContent : '') || '';
  const target = element instanceof HTMLAnchorElement
    ? JSON.stringify([element.href, element.target, element.hasAttribute('download')])
    : '';
  return { role: roles[element.tagName], name: name.trim().slice(0, 160), target };
}

class ToolFailure extends Error {
  constructor(readonly status: FailureCode) { super(status); }
}

interface Reference {
  handle: ElementHandle;
  description: ElementDescription;
}

export class FixtureBrowserSession implements BrowserSession {
  private readonly tabs = new Map<string, Page>();
  private readonly references = new Map<string, Reference>();
  private activeTab = '';
  private running = false;
  private closed = false;

  constructor(
    private readonly context: BrowserContext,
    private readonly timeout: number,
    private readonly disposeBrowser: () => Promise<void>,
  ) {}

  async initialize(): Promise<void> {
    await this.context.routeWebSocket('**/*', (socket) => socket.close());
    await this.context.route('**/*', async (route) => {
      const request = route.request();
      const html = FIXTURES.get(request.url());
      if (html === undefined || request.method() !== 'GET' || !request.isNavigationRequest()) {
        await route.abort('blockedbyclient');
        return;
      }
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        headers: {
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
        },
        body: html,
      });
    });
    this.activeTab = await this.openTab(FIXTURE_URL);
  }

  async execute(input: unknown): Promise<BrowserResult> {
    if (this.closed) return { status: 'browser_failure' };
    if (this.running) return { status: 'busy' };
    const parsed = browserActionSchema.safeParse(input);
    if (!parsed.success) return { status: 'invalid_input' };
    this.running = true;
    try {
      return await withDeadline(this.perform(parsed.data), this.timeout);
    } catch (error) {
      if (error instanceof errors.TimeoutError || (error instanceof ToolFailure && error.status === 'timeout')) {
        await this.close();
        return { status: 'timeout' };
      }
      if (error instanceof ToolFailure) {
        return { status: error.status };
      }
      return { status: 'browser_failure' };
    } finally {
      this.running = false;
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.disposeBrowser();
  }

  private async openTab(url: string): Promise<string> {
    this.requireDestination(url);
    if (this.tabs.size >= TAB_LIMIT) throw new ToolFailure('tab_limit');
    const page = await this.context.newPage();
    page.on('popup', (popup) => { void popup.close().catch(() => undefined); });
    page.on('download', (download) => { void download.cancel().catch(() => undefined); });
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: this.timeout });
    } catch (error) {
      await page.close();
      throw error;
    }
    const tabId = randomUUID();
    this.tabs.set(tabId, page);
    return tabId;
  }

  private requireDestination(url: string): void {
    if (!FIXTURES.has(url)) throw new ToolFailure('blocked');
  }

  private async clearReferences(): Promise<void> {
    const references = [...this.references.values()];
    this.references.clear();
    await Promise.all(references.map(({ handle }) => handle.dispose()));
  }

  private async observe(page: Page): Promise<Observation> {
    await this.clearReferences();
    const state = await page.evaluate(() => ({
      title: document.title.slice(0, 160),
      text: (document.body?.innerText ?? '').trim().slice(0, 4000),
      scrollY: window.scrollY,
    }));
    const elements = [];
    const matches = page.locator(ACTIONABLE);
    const count = Math.min(await matches.count(), ELEMENT_LIMIT);
    for (let index = 0; index < count; index += 1) {
      const handle = await matches.nth(index).elementHandle({ timeout: this.timeout });
      const description = await handle.evaluate(describe);
      if (!description) {
        await handle.dispose();
        continue;
      }
      const id = randomUUID();
      this.references.set(id, { handle, description });
      elements.push({ id, role: description.role, name: description.name });
    }
    return { ...state, elements };
  }

  private async actOnElement(action: Extract<BrowserAction, { elementId: string }>): Promise<void> {
    const reference = this.references.get(action.elementId);
    if (!reference) throw new ToolFailure('stale');
    const { handle, description } = reference;
    const current = await handle.evaluate(describe).catch(() => null);
    if (!current || JSON.stringify(current) !== JSON.stringify(description)) throw new ToolFailure('stale');
    if (current.target) {
      const [destination, target, download] = JSON.parse(current.target) as [string, string, boolean];
      if ((target && target !== '_self') || download) throw new ToolFailure('blocked');
      this.requireDestination(destination);
    }
    const options = { timeout: this.timeout };
    switch (action.tool) {
      case 'click':
        await handle.click(options);
        break;
      case 'type':
        if (current.role !== 'textbox') throw new ToolFailure('invalid_input');
        await handle.fill(action.text, options);
        break;
      case 'select':
        if (current.role !== 'combobox') throw new ToolFailure('invalid_input');
        await handle.selectOption({ value: action.value }, options);
        break;
    }
    await this.clearReferences();
  }

  private async perform(action: BrowserAction): Promise<BrowserResult> {
    const page = this.tabs.get(this.activeTab);
    if (!page || page.isClosed()) throw new ToolFailure('browser_failure');
    switch (action.tool) {
      case 'observe':
        return { status: 'ok', tabId: this.activeTab, observation: await this.observe(page) };
      case 'navigate':
        this.requireDestination(action.url);
        await this.clearReferences();
        await page.goto(action.url, { timeout: this.timeout, waitUntil: 'domcontentloaded' });
        break;
      case 'open_tab':
        this.activeTab = await this.openTab(action.url);
        await this.clearReferences();
        break;
      case 'switch_tab':
        if (!this.tabs.has(action.tabId)) throw new ToolFailure('stale');
        await this.clearReferences();
        this.activeTab = action.tabId;
        break;
      case 'scroll':
        await page.evaluate((direction) => window.scrollBy(0, direction === 'down' ? 600 : -600), action.direction);
        break;
      default:
        await this.actOnElement(action);
    }
    return { status: 'ok', tabId: this.activeTab };
  }
}

export async function withDeadline<T>(work: Promise<T>, timeout: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ToolFailure('timeout')), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
