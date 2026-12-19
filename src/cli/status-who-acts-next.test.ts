import { describe, expect, it } from 'vitest';
import { run } from './run.js';

function printed(args: string[]): string[] {
  const lines: string[] = [];
  run([...args, '--sample'], { print: (line) => lines.push(line), printError: () => undefined });
  return lines;
}

describe('the status command', () => {
  it('shows who acts next for each Feature', () => {
    const lines = printed(['status']);
    expect(lines.filter((line) => line.startsWith('  Acts next:')).length).toBeGreaterThan(0);
    expect(lines).toContain('  Acts next: Spec approver Ana Pop (waits on people)');
  });
});
