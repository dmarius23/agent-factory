#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from './run.js';

/** The text of a file of the repository the tool is run in, or nothing when it cannot be read. */
function readFile(path: string): string | undefined {
  try {
    return readFileSync(join(process.cwd(), path), 'utf8');
  } catch {
    return undefined;
  }
}

process.exitCode = run(
  process.argv.slice(2),
  { print: (line) => console.log(line), printError: (line) => console.error(line) },
  { readFile },
);
