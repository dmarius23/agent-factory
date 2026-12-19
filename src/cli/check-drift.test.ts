import { describe, expect, it } from 'vitest';
import { inventProject } from '../core/index.js';
import type { ProjectBuilder } from '../core/index.js';
import { run } from './run.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A shop whose payments Feature owns src/payments and has one Ticket. */
function shop(): ProjectBuilder {
  return inventProject().feature('payments', {
    spec: 'approved',
    area: 'src/payments/**',
    tickets: [{}],
  });
}

/** Runs `agent-factory check <args>` on the invented project and keeps what it prints. */
function check(builder: ProjectBuilder, ...args: string[]) {
  const printed: string[] = [];
  const errors: string[] = [];
  const exitCode = run(
    ['check', '--sample', ...args],
    { print: (line) => printed.push(line), printError: (line) => errors.push(line) },
    { sample: builder.build(), now },
  );
  return { exitCode, printed, errors };
}

const SAMPLE_LINE = 'Sample project: invented data that ships with agent-factory.';
const CLEAR =
  'Add one line to the accepted-commits file: "2f00d00 payments.T<n>" to say which Ticket of payments the commit belongs to, or "2f00d00 none: <reason>" to say that it needs none.';

describe('agent-factory check and drift findings', () => {
  it('lists a commit without a Ticket as a warning, with the line that clears it, and still exits with 0', () => {
    const { exitCode, printed } = check(
      shop().commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] }),
    );

    expect(exitCode).toBe(0);
    expect(printed.slice(0, 3)).toEqual([
      SAMPLE_LINE,
      `warning: payments: commit 2f00d00 "Fix rounding" by Ion Radu on 2026-12-10 touches src/payments/pay.ts and cites no Ticket of payments. ${CLEAR} (https://github.com/acme/shop/commit/2f00d00)`,
      '0 errors, 1 warning.',
    ]);
  });

  it('lists an approved Spec without an Area as a warning', () => {
    const { exitCode, printed } = check(
      inventProject().feature('payments', { spec: 'approved', area: null, tickets: [{}] }),
    );

    expect(exitCode).toBe(0);
    expect(printed[1]).toMatch(
      /^warning: payments: The Spec of payments is approved and has no Area/,
    );
  });

  it('lists no approved Spec without an Area while drift is not set up', () => {
    const { printed } = check(
      inventProject()
        .driftNotSetUp()
        .feature('payments', { spec: 'approved', area: null, tickets: [{}] }),
    );

    expect(printed.join('\n')).not.toContain('has no Area');
  });

  it('lists the files that no Feature owns', () => {
    const { printed } = check(
      shop().files('src/payments/pay.ts', 'src/misc/a.ts', 'src/misc/b.ts'),
    );

    expect(printed.slice(-4)).toEqual(['', 'Unowned code:', '  src/misc/a.ts', '  src/misc/b.ts']);
  });

  it('lists the accepted commits with their Ticket or their reason', () => {
    const { printed } = check(
      shop()
        .commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] })
        .commit({ message: 'Hotfix', paths: ['src/payments/pay.ts'] })
        .acceptedCommits('2f00d00 payments.T1\n2f00d01 none: emergency fix\n'),
    );

    expect(printed).toEqual([
      SAMPLE_LINE,
      'No problems.',
      '',
      'Accepted commits:',
      '  payments: 2f00d01 "Hotfix" needs no Ticket: emergency fix',
      '  payments: 2f00d00 "Fix rounding" belongs to payments.T1',
    ]);
  });

  it('lists the exempt commits apart, with the reason', () => {
    const { printed } = check(
      shop()
        .commit({ message: 'chore: bump', paths: ['src/payments/pay.ts'] })
        .commit({ message: 'Merge branch', paths: ['src/payments/pay.ts'], merge: true })
        .commit({ message: 'Fix docs', paths: ['README.md'] }),
    );

    expect(printed).toEqual([
      SAMPLE_LINE,
      'No problems.',
      '',
      'Exempt commits, which need no Ticket:',
      '  2f00d02 "Fix docs": it touches no Area',
      '  2f00d01 "Merge branch": it is a merge commit',
      '  2f00d00 "chore: bump": its type is exempt',
    ]);
  });

  it('says that drift is not set up, and reports nothing about commits', () => {
    const { exitCode, printed } = check(
      shop()
        .driftNotSetUp()
        .commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] }),
    );

    expect(exitCode).toBe(0);
    expect(printed).toEqual([
      SAMPLE_LINE,
      'No problems.',
      '',
      'Drift is not set up: the project has no docs/agents/drift.md. Run /setup-agent-factory to write it.',
    ]);
  });
});

describe('agent-factory check with a range of commits', () => {
  const history = () =>
    shop()
      .commit({ id: 'aaa1111', message: 'Old fix', paths: ['src/payments/old.ts'] })
      .commit({ id: 'bbb2222', message: 'Pay later', paths: ['src/payments/later.ts'] })
      .commit({
        id: 'ccc3333',
        message: 'Not merged yet',
        paths: ['src/payments/new.ts'],
        onDefaultBranch: false,
      });

  it('judges only the commits after the first and up to the last, merged or not', () => {
    const { exitCode, printed } = check(history(), '--range=aaa1111..ccc3333');

    expect(exitCode).toBe(0);
    expect(
      printed.flatMap((line) => /^warning: payments: commit (\w+) /.exec(line)?.slice(1) ?? []),
    ).toEqual(['ccc3333', 'bbb2222']);
    expect(printed.at(-1)).toBe('0 errors, 2 warnings.');
  });

  it('without the end of the range goes up to the newest commit', () => {
    const { printed } = check(history(), '--range=bbb2222..');

    expect(printed.at(-1)).toBe('0 errors, 1 warning.');
  });

  it('judges no commit outside the range', () => {
    const { printed } = check(history(), '--range=ccc3333..ccc3333');

    expect(printed).toEqual([SAMPLE_LINE, 'No problems.']);
  });

  it('takes the baseline of the drift file as the start, though the commits after it do not hold it', () => {
    const { exitCode, printed } = check(
      shop()
        .driftSince('0000aaa')
        .commit({ id: 'bbb2222', message: 'Pay later', paths: ['src/payments/later.ts'] })
        .commit({ id: 'ccc3333', message: 'Pay now', paths: ['src/payments/now.ts'] }),
      '--range=0000aaa..ccc3333',
    );

    expect(exitCode).toBe(0);
    expect(
      printed.flatMap((line) => /^warning: payments: commit (\w+) /.exec(line)?.slice(1) ?? []),
    ).toEqual(['ccc3333', 'bbb2222']);
  });

  it.each([
    ['an unknown commit', '--range=zzz9999..ccc3333', 'The range names the commit zzz9999'],
    ['no two dots', '--range=aaa1111', 'Write the range as <from>..<to>'],
  ])('exits with 2 for %s', (_, option, message) => {
    const { exitCode, errors } = check(history(), option);

    expect(exitCode).toBe(2);
    expect(errors[0]).toContain(message);
  });
});

describe('agent-factory check --json and drift', () => {
  it('carries the findings, the accepted and exempt commits and the unowned code', () => {
    const { printed } = check(
      shop()
        .commit({ message: 'Fix rounding', paths: ['src/payments/pay.ts'] })
        .commit({ message: 'chore: bump', paths: ['src/payments/pay.ts'] })
        .files('src/misc/a.ts'),
      '--json',
    );
    const { drift } = JSON.parse(printed.join('\n'));

    expect(drift.setUp).toBe(true);
    expect(
      drift.findings.map((finding: { feature: string; commit: string }) => [
        finding.feature,
        finding.commit,
      ]),
    ).toEqual([['payments', '2f00d00']]);
    expect(drift.exemptCommits.map((commit: { commit: string }) => commit.commit)).toEqual([
      '2f00d01',
    ]);
    expect(drift.acceptedCommits).toEqual([]);
    expect(drift.unownedCode.files).toEqual(['src/misc/a.ts']);
  });

  it('says that drift is not set up', () => {
    const { printed } = check(shop().driftNotSetUp(), '--json');

    expect(JSON.parse(printed.join('\n')).drift).toEqual({ setUp: false });
  });
});
