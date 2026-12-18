#!/usr/bin/env node
import { run } from './run.js';

process.exitCode = run(process.argv.slice(2), {
  print: (line) => console.log(line),
  printError: (line) => console.error(line),
});
