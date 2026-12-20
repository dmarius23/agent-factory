#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openInBrowser, runDashboardCommand } from '../dashboard/command.js';
import {
  environmentWithCredentialsFile,
  cacheSources,
  commitCacheOf,
  createStoreCache,
  defaultProbes,
  limitAwareFetch,
  registerCodeSource,
  registerConfluenceSource,
  registerGitHubIssuesSource,
  registerJiraSource,
  registerLocalMarkdownSource,
  registerRepositorySpecSource,
} from '../stores/index.js';
import { runRecord } from './record.js';
import { runSync } from './sync.js';
import { cacheFileIn, gitIn, githubLoginToken, isGitIgnoredIn } from './local-machine.js';
import { runAsync } from './run-async.js';
import { createSourceRegistry } from './source-registry.js';

/** The text of a file of the repository the tool is run in, or nothing when it cannot be read. */
function readFile(path: string): string | undefined {
  try {
    return readFileSync(join(process.cwd(), path), 'utf8');
  } catch {
    return undefined;
  }
}

// Credentials come from the environment, and from the git-ignored file in .agent-factory.
const { environment, notes } = environmentWithCredentialsFile(process.env, {
  readFile,
  isGitIgnored: isGitIgnoredIn(process.cwd()),
});
notes.forEach((note) => console.error(note));

// A system that limits requests is waited for as long as it asks, and asked again.
const { fetch, watch: limits } = limitAwareFetch(globalThis.fetch, {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});

const sources = createSourceRegistry();
registerJiraSource(sources, { fetch, environment });
registerConfluenceSource(sources, { fetch, environment, loginToken: githubLoginToken });
registerGitHubIssuesSource(sources, { fetch, environment, loginToken: githubLoginToken });
registerLocalMarkdownSource(sources, { fetch, environment, loginToken: githubLoginToken });
registerRepositorySpecSource(sources, {
  fetch,
  environment,
  git: gitIn(process.cwd()),
  loginToken: githubLoginToken,
});
// What was read is kept in `.agent-factory/`, and a run asks each system only whether it changed.
const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };
const cache = createStoreCache(cacheFileIn(process.cwd()), version);
registerCodeSource(sources, {
  fetch,
  environment,
  git: gitIn(process.cwd()),
  loginToken: githubLoginToken,
  // A commit never changes: its facts are read once.
  commitCache: commitCacheOf(cache),
});
cacheSources(sources, {
  limits,
  cache,
  probes: defaultProbes({
    fetch,
    environment,
    git: gitIn(process.cwd()),
    loginToken: githubLoginToken,
  }),
});

if (process.argv[2] === 'record') {
  // The recording reads the real systems without the cache, through a fetch that keeps each exchange.
  const secrets = [
    ...Object.entries(environment)
      .filter(([name]) => /TOKEN|PASSWORD|SECRET/.test(name))
      .map(([, value]) => value ?? ''),
    (await githubLoginToken()) ?? '',
  ].filter((value) => value !== '');
  process.exitCode = await runRecord(
    process.argv.slice(2),
    { print: (line) => console.log(line), printError: (line) => console.error(line) },
    {
      readFile,
      fetch,
      secrets,
      buildSources: (recording) => {
        const recorded = createSourceRegistry();
        registerJiraSource(recorded, { fetch: recording, environment });
        registerConfluenceSource(recorded, {
          fetch: recording,
          environment,
          loginToken: githubLoginToken,
        });
        registerGitHubIssuesSource(recorded, {
          fetch: recording,
          environment,
          loginToken: githubLoginToken,
        });
        registerLocalMarkdownSource(recorded, {
          fetch: recording,
          environment,
          loginToken: githubLoginToken,
        });
        registerRepositorySpecSource(recorded, {
          fetch: recording,
          environment,
          git: gitIn(process.cwd()),
          loginToken: githubLoginToken,
        });
        registerCodeSource(recorded, {
          fetch: recording,
          environment,
          git: gitIn(process.cwd()),
          loginToken: githubLoginToken,
        });
        return recorded;
      },
      writeFile: (path, text) => writeFileSync(join(process.cwd(), path), text),
      makeDirectory: (path) => mkdirSync(join(process.cwd(), path), { recursive: true }),
    },
  );
} else if (process.argv[2] === 'sync') {
  process.exitCode = await runSync(
    process.argv.slice(2),
    { print: (line) => console.log(line), printError: (line) => console.error(line) },
    { readFile, sources, fetch, credentials: environment },
  );
} else if (process.argv[2] === 'dashboard') {
  const started = await runDashboardCommand(process.argv.slice(3), {
    environment: { readFile, sources },
    credentials: environment,
    loginToken: githubLoginToken,
    version,
    pageDirectory: fileURLToPath(new URL('../dashboard/page/', import.meta.url)),
    print: (line) => console.log(line),
    printError: (line) => console.error(line),
    open: openInBrowser,
  });
  if ('exitCode' in started) process.exit(started.exitCode);
  // It runs until the person stops it.
  const stop = () => void started.close().then(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} else {
  process.exitCode = await runAsync(
    process.argv.slice(2),
    { print: (line) => console.log(line), printError: (line) => console.error(line) },
    { readFile, sources },
  );
}
