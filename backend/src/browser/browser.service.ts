import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { BrowserType } from 'playwright';
import { APP_CONFIG, AppConfig } from '../config';
import { BrowserSession, FixtureBrowserSession, withDeadline } from './browser-session';

export const BROWSER_ENGINE = Symbol('BROWSER_ENGINE');

export interface FixtureObservation {
  title: string;
  heading: string;
}

@Injectable()
export class BrowserService implements OnModuleDestroy {
  private activeRun?: Promise<unknown>;
  private shuttingDown = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(BROWSER_ENGINE) private readonly engine: Pick<BrowserType, 'launch'>,
  ) {}

  observeFixture(): Promise<FixtureObservation> {
    return this.runExclusive(() => this.runFixture());
  }

  withFixtureSession<T>(work: (session: BrowserSession) => Promise<T>): Promise<T> {
    return this.runExclusive(async () => {
      const timeout = this.config.BROWSER_TIMEOUT_MS;
      const browser = await this.launchBrowser();
      let cleanup: Promise<void> | undefined;
      const disposeBrowser = () => cleanup ??= browser.close();
      let session: FixtureBrowserSession | undefined;
      try {
        session = await withDeadline((async () => {
          const context = await browser.newContext({
            offline: true,
            acceptDownloads: false,
            serviceWorkers: 'block',
          });
          const fixtureSession = new FixtureBrowserSession(context, timeout, disposeBrowser);
          await fixtureSession.initialize();
          return fixtureSession;
        })(), timeout);
        const activeSession = session;
        return await withDeadline(Promise.resolve().then(() => work(activeSession)), timeout * 4);
      } finally {
        await (session ? session.close() : disposeBrowser());
      }
    });
  }

  private async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.shuttingDown) throw new Error('Browser service is shutting down');
    if (this.activeRun) throw new Error('A fixture run is already active');

    const run = Promise.resolve().then(work);
    this.activeRun = run;
    try {
      return await run;
    } finally {
      this.activeRun = undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    await this.activeRun?.catch(() => undefined);
  }

  private async runFixture(): Promise<FixtureObservation> {
    const timeout = this.config.BROWSER_TIMEOUT_MS;
    const fixturePath = resolve(__dirname, '../../test/fixtures/basic.html');
    const html = await readFile(fixturePath, {
      encoding: 'utf8',
      signal: AbortSignal.timeout(timeout),
    });
    const browser = await this.launchBrowser();
    let timer: NodeJS.Timeout | undefined;

    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Fixture observation timed out')), timeout);
      });
      const observe = async (): Promise<FixtureObservation> => {
        const context = await browser.newContext({
          offline: true,
          acceptDownloads: false,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        await page.setContent(html, { timeout, waitUntil: 'domcontentloaded' });
        const title = await page.title();
        const heading = await page.locator('h1').first().innerText({ timeout });
        return { title, heading };
      };

      return await Promise.race([observe(), deadline]);
    } finally {
      clearTimeout(timer);
      // Closing this dedicated browser disposes its contexts and uses Playwright's process cleanup.
      await browser.close();
    }
  }

  private launchBrowser() {
    const { HOME, LANG, PATH, TMPDIR } = process.env;
    return this.engine.launch({
      headless: true,
      timeout: this.config.BROWSER_TIMEOUT_MS,
      env: { HOME, LANG, PATH, TMPDIR },
      handleSIGHUP: false,
      handleSIGINT: false,
      handleSIGTERM: false,
    });
  }
}
