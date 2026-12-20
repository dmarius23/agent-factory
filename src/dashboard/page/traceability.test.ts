import { describe, expect, it } from 'vitest';
import { traceSnapshot } from './fixed-snapshots.js';
import { searchTrace, traceRowsOf } from './traceability.js';
import type { TraceRow } from './traceability.js';

const ids = (row: TraceRow) => ({
  origin: row.origin?.id,
  userStory: row.userStory?.id,
  ticket: row.ticket?.id,
  code: row.code.map(({ id }) => id),
  breaks: row.breaks.map(({ at }) => at),
});

describe('the rows of a Feature', () => {
  it('follow the chain from Requirement to User story to Ticket to commits and pull requests', () => {
    const rows = traceRowsOf(traceSnapshot(), 'payments');

    expect(rows.map(ids)[0]).toEqual({
      origin: 'REQ-1',
      userStory: 'payments/S1',
      ticket: 'payments.T1',
      code: ['1a2b3c1', 'pull/1'],
      breaks: [],
    });
  });

  it('give each artifact the link to its place in its store', () => {
    const [row] = traceRowsOf(traceSnapshot(), 'payments');

    expect(
      [row?.origin, row?.userStory, row?.ticket, ...(row?.code ?? [])].map((n) => n?.link),
    ).toEqual([
      'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/1002',
      'https://example.atlassian.net/wiki/spaces/SHOPDOCS/pages/2001',
      'https://example.atlassian.net/browse/SHOP-2',
      'https://github.com/acme/shop/commit/1a2b3c1',
      'https://github.com/acme/shop/pull/1',
    ]);
  });

  it('flag a User story without a Ticket at the Ticket place', () => {
    const rows = traceRowsOf(traceSnapshot(), 'payments');

    const row = rows.find((r) => r.userStory?.id === 'payments/S2');
    expect(row && ids(row)).toEqual({
      origin: 'REQ-2',
      userStory: 'payments/S2',
      ticket: undefined,
      code: [],
      breaks: ['ticket'],
    });
    expect(row?.breaks[0]?.message).toContain('No Ticket traces to payments/S2');
  });

  it('flag a User story that names an unknown Requirement at the Requirement place', () => {
    const rows = traceRowsOf(traceSnapshot(), 'payments');

    const row = rows.find((r) => r.userStory?.id === 'payments/S3');
    expect(row?.breaks.map(({ at }) => at)).toEqual(['origin', 'ticket']);
    expect(row?.breaks[0]?.message).toContain('REQ-9');
  });

  it('flag a Ticket that traces to an unknown User story at the User story place', () => {
    const rows = traceRowsOf(traceSnapshot(), 'payments');

    const row = rows.find((r) => r.ticket?.id === 'payments.T2');
    expect(row && ids(row)).toEqual({
      origin: undefined,
      userStory: undefined,
      ticket: 'payments.T2',
      code: [],
      breaks: ['user-story'],
    });
    expect(row?.breaks[0]?.message).toContain('payments/S7');
  });

  it('are empty for a Feature that does not exist', () => {
    expect(traceRowsOf(traceSnapshot(), 'ghost')).toEqual([]);
  });
});

describe('a search', () => {
  it.each([
    ['a Requirement', 'REQ-1', 'payments.T1'],
    ['a User story', 'payments/S1', 'payments.T1'],
    ['a Ticket', 'payments.T1', 'payments.T1'],
    ['a commit by its ID', '1a2b3c1', 'payments.T1'],
    ['a commit by the start of its ID', '1a2b3', 'payments.T1'],
    ['a commit by its link', 'https://github.com/acme/shop/commit/1a2b3c1', 'payments.T1'],
  ])('that starts from %s shows the chain in both directions', (_name, query, ticket) => {
    const rows = searchTrace(traceSnapshot(), query);

    expect(rows.map(ids)).toEqual([
      {
        origin: 'REQ-1',
        userStory: 'payments/S1',
        ticket,
        code: ['1a2b3c1', 'pull/1'],
        breaks: [],
      },
    ]);
  });

  it('that starts from a commit that cites an unknown Ticket flags the Ticket place', () => {
    const rows = searchTrace(traceSnapshot(), '9f8e7d6');

    expect(rows.map(ids)).toEqual([
      {
        origin: undefined,
        userStory: undefined,
        ticket: undefined,
        code: ['9f8e7d6c5b4a'],
        breaks: ['ticket'],
      },
    ]);
    expect(rows[0]?.breaks[0]?.message).toContain('payments.T9');
  });

  it('that starts from a commit that cites no Ticket says so', () => {
    const rows = searchTrace(traceSnapshot(), '1111111');

    expect(rows[0]?.breaks[0]?.message).toContain('cites no Ticket');
  });

  it('that starts from a Requirement without a User story flags the User story place', () => {
    const rows = searchTrace(traceSnapshot(), 'REQ-2').map(ids);

    expect(rows).toEqual([
      {
        origin: 'REQ-2',
        userStory: 'payments/S2',
        ticket: undefined,
        code: [],
        breaks: ['ticket'],
      },
    ]);
  });

  it('ignores case and surrounding spaces', () => {
    expect(searchTrace(traceSnapshot(), '  req-1 ')).toHaveLength(1);
  });

  it('finds nothing for an ID that nothing carries', () => {
    expect(searchTrace(traceSnapshot(), 'payments.T77')).toEqual([]);
  });
});
