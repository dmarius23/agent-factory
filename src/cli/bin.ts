#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cacheSources,
  createStoreCache,
  defaultProbes,
  registerCodeSource,
  registerConfluenceSource,
  registerJiraSource,
} from '../stores/index.js';
import { cacheFileIn, gitIn, githubLoginToken } from './local-machine.js';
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

const sources = createSourceRegistry();
registerJiraSource(sources, { fetch, environment: process.env });
registerConfluenceSource(sources, { fetch, environment: process.env });
registerCodeSource(sources, {
  fetch,
  environment: process.env,
  git: gitIn(process.cwd()),
  loginToken: githubLoginToken,
});
// What was read is kept in `.agent-factory/`, and a run asks each system only whether it changed.
const { version } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };
cacheSources(sources, {
  cache: createStoreCache(cacheFileIn(process.cwd()), version),
  probes: defaultProbes({
    fetch,
    environment: process.env,
    git: gitIn(process.cwd()),
    loginToken: githubLoginToken,
  }),
});

process.exitCode = await runAsync(
  process.argv.slice(2),
  { print: (line) => console.log(line), printError: (line) => console.error(line) },
  { readFile, sources },
);
