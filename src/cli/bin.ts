#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dashboardOptions, openInBrowser, startDashboard } from '../dashboard/command.js';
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
import { signInReader } from '../dashboard/operations/sign-ins.js';
import { configurationOf } from './read-project.js';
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

if (process.argv[2] === 'dashboard') {
  const options = dashboardOptions(process.argv.slice(3));
  if ('error' in options) {
    console.error(options.error);
    process.exit(2);
  }
  const dashboard = await startDashboard(options, {
    environment: { readFile, sources },
    version,
    pageDirectory: fileURLToPath(new URL('../dashboard/page/', import.meta.url)),
    print: (line) => console.log(line),
    open: openInBrowser,
    access: { fetch: globalThis.fetch, environment, loginToken: githubLoginToken },
    signIns: signInReader({
      configuration: () => configurationOf({ readFile }),
      environment,
      fetch: globalThis.fetch,
      loginToken: githubLoginToken,
    }),
  });
  // It runs until the person stops it.
  const stop = () => void dashboard.close().then(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} else {
  process.exitCode = await runAsync(
    process.argv.slice(2),
    { print: (line) => console.log(line), printError: (line) => console.error(line) },
    { readFile, sources },
  );
}
