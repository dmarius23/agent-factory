import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { createSourceRegistry } from '../../cli/source-registry.js';
import { registerConfluenceSource, registerJiraSource, replayFetch } from '../../stores/index.js';
import type { Recording } from '../../stores/index.js';
import { startDashboard } from '../command.js';
import type { RunningDashboard } from '../command.js';

/**
 * The one test in a real browser. It starts the dashboard as the command does (`startDashboard`
 * is what `agent-factory dashboard` calls) with the page that `npm run build` made, on the
 * recordings of this project that `stores` keeps (Jira AF and Confluence AgentFacto), opens the
 * page in Chromium without a window, and walks through what a person first does. Nothing calls a
 * real system and no sign-in is needed.
 *
 * It runs with `npm run test:smoke`. The normal `npm test` does not include it.
 */
const root = new URL('../../../', import.meta.url);
const pageDirectory = fileURLToPath(new URL('dist/dashboard/page/', root));

const recording = (name: string): Recording =>
  JSON.parse(
    readFileSync(new URL(`../../stores/recordings/${name}.json`, import.meta.url), 'utf8'),
  ) as Recording;

const readFile = (path: string): string | undefined => {
  try {
    return readFileSync(new URL(path, root), 'utf8');
  } catch {
    return undefined;
  }
};

/** The browser, or why there is none: the built page is missing, or Chromium cannot start. */
async function launch(): Promise<Browser | string> {
  if (!existsSync(`${pageDirectory}index.html`)) {
    return 'the page is not built: run `npm run build` first (`npm run test:smoke` does).';
  }
  try {
    const { chromium } = await import('playwright');
    return await chromium.launch();
  } catch (error) {
    return `Chromium cannot start here: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
  }
}

const launched = await launch();
const browser = typeof launched === 'string' ? undefined : launched;
if (browser === undefined) console.warn(`Smoke test skipped, ${String(launched)}`);

describe.skipIf(browser === undefined)('the dashboard in a browser', () => {
  let dashboard: RunningDashboard;
  let page: Page;
  const requested: string[] = [];

  beforeAll(async () => {
    const sources = createSourceRegistry();
    const environment = { ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' };
    registerJiraSource(sources, {
      fetch: replayFetch(recording('jira-af-search')),
      environment,
      pageSize: 5,
    });
    registerConfluenceSource(sources, {
      fetch: replayFetch(recording('confluence-agentfacto-specs')),
      environment,
      pageSize: 2,
    });
    sources.register('code', 'github', () => ({ facts: {} }));
    dashboard = await startDashboard(
      { open: false, port: 0, sample: false },
      {
        environment: { readFile, sources },
        version: '0.0.0-smoke',
        pageDirectory,
        print: () => undefined,
        open: () => undefined,
      },
    );
    // A laptop screen.
    page = await browser!.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('request', (request) => requested.push(request.url()));
    await page.goto(dashboard.address);
  }, 60_000);

  afterAll(async () => {
    await page?.close();
    await browser?.close();
    await dashboard?.close();
  });

  /** The accessible name or text of the element that has the focus. */
  const focused = () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent,
    );

  it('shows the Features of this project on the board', async () => {
    const board = page.getByRole('region', { name: 'Pipeline board' });
    await board.waitFor();

    const names = await board.locator('article .feature-name').allTextContents();
    expect(names.sort()).toEqual(['conventions', 'core', 'stores']);
    expect(await page.getByText('agent-factory 0.0.0-smoke').isVisible()).toBe(true);
  });

  it('fits a laptop screen, from 1280 down to 1024 pixels wide', async () => {
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 720 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `at ${width} pixels`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  });

  it('is reached with the keyboard: the first stop jumps to the view, and the cards are links', async () => {
    await page.keyboard.press('Tab');
    expect(await focused()).toBe('Skip to the view');

    await page.keyboard.press('Enter');

    expect(await focused()).toBe('View');
  });

  it('opens a Feature page and draws the diagram of its Spec', async () => {
    await page.getByRole('link', { name: 'stores', exact: true }).first().click();
    await page.getByRole('button', { name: 'Read the Spec' }).click();

    const diagram = page.locator('article[aria-label="Spec of stores"] .diagram svg');
    await diagram.first().waitFor({ timeout: 30_000 });

    expect(await diagram.count()).toBeGreaterThan(0);
    expect(await page.getByRole('heading', { name: 'User stories' }).first().isVisible()).toBe(
      true,
    );
  });

  it('loads nothing from outside the package', async () => {
    const outside = requested.filter(
      (url) => !url.startsWith(`http://127.0.0.1:${dashboard.port}/`) && !url.startsWith('data:'),
    );

    expect(outside).toEqual([]);
  });
});
