import { describe, expect, it } from 'vitest';
import { buildProjectSnapshot, inventProject } from './index.js';
import type { InventedProject, InventedTicket, ProjectSnapshot } from './index.js';

const now = new Date('2026-12-18T09:30:00Z');

/** A project whose only Feature is `payments`, with an approved Spec and the given Tickets. */
function paymentsWith(...tickets: InventedTicket[]): InventedProject {
  return inventProject().feature('payments', { spec: 'approved', tickets }).build();
}

/** The Ticket IDs of the Feature `payments`, each with its Ticket status. */
function ticketStatuses(snapshot: ProjectSnapshot): [string, string][] {
  return (snapshot.features[0]?.tickets ?? []).map((ticket) => [ticket.id, ticket.status]);
}

/** The Ticket status of `payments.T1` in a project that has only this Ticket. */
function statusOf(ticket: InventedTicket): string | undefined {
  const snapshot = buildProjectSnapshot({ ...paymentsWith(ticket), now });
  return snapshot.features[0]?.tickets[0]?.status;
}

describe('the Ticket status of a Ticket that no work cites', () => {
  it.each([
    { inTheTracker: 'Draft', status: 'needs-triage' },
    { inTheTracker: 'Needs info', status: 'needs-info' },
    { inTheTracker: 'Ready for agent', status: 'ready-for-agent' },
    { inTheTracker: 'Ready for human', status: 'ready-for-human' },
  ])(
    'is the triage status $status for a Ticket that is "$inTheTracker" in the Tracker',
    ({ inTheTracker, status }) => {
      expect(statusOf({ status: inTheTracker })).toBe(status);
    },
  );
});

describe('translating the status names of the Tracker through the Project configuration', () => {
  it('reads the Ticket status by the name the Project configuration gives for it', () => {
    const project = paymentsWith({ status: 'To Do' }, { status: 'Selected for development' });
    project.configuration.ticketStatusNames = {
      'needs-triage': 'To Do',
      'needs-info': 'Waiting for answer',
      'ready-for-agent': 'Selected for development',
      'ready-for-human': 'Selected for a person',
      wontfix: 'Rejected',
      'in-build': 'In Progress',
      'in-review': 'Code review',
      done: 'Closed',
    };

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(ticketStatuses(snapshot)).toEqual([
      ['payments.T1', 'needs-triage'],
      ['payments.T2', 'ready-for-agent'],
    ]);
  });

  it('shows Unknown for a Ticket whose status in the Tracker the Project configuration does not name', () => {
    expect(statusOf({ status: 'On hold' })).toBe('unknown');
  });

  it('says how to fix a status in the Tracker that the Project configuration does not name', () => {
    const snapshot = buildProjectSnapshot({ ...paymentsWith({ status: 'On hold' }), now });

    expect(snapshot.problems).toEqual([
      {
        code: 'ticket-status-name-unknown',
        severity: 'warning',
        artifact: 'payments.T1',
        message:
          'The Tracker says that payments.T1 is "On hold", and the Project configuration names no Ticket status that way. Move the Ticket to a status that the Project configuration names, or give one of the eight Ticket statuses this name in docs/agents/triage-labels.md.',
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    ]);
  });

  it('shows Unknown for every Ticket when the Project configuration names no Ticket status', () => {
    const project = paymentsWith({ status: 'Draft' }, { status: 'Done' });
    delete project.configuration.ticketStatusNames;

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(ticketStatuses(snapshot)).toEqual([
      ['payments.T1', 'unknown'],
      ['payments.T2', 'unknown'],
    ]);
  });

  it('reports no problem on a Ticket when the Project configuration names no Ticket status', () => {
    const project = paymentsWith({ status: 'Draft' });
    delete project.configuration.ticketStatusNames;

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('the Ticket status, by the first rule that applies', () => {
  it('is wontfix for a Ticket that the Tracker says is wontfix', () => {
    expect(statusOf({ status: "Won't do" })).toBe('wontfix');
  });

  it('is in review for a Ticket that an open pull request cites', () => {
    expect(statusOf({ work: ['open-pull-request'] })).toBe('in-review');
  });

  it.each<{ work: string; ticket: InventedTicket }>([
    { work: 'a branch that is not merged', ticket: { work: ['unmerged-branch'] } },
    { work: 'a commit that is not merged', ticket: { work: ['unmerged-commit'] } },
  ])('is in build for a Ticket that $work cites', ({ ticket }) => {
    expect(statusOf(ticket)).toBe('in-build');
  });

  it('is done for a Ticket that a commit on the default branch cites', () => {
    expect(statusOf({ work: ['commit-on-default-branch'] })).toBe('done');
  });
});

describe('the order of the rules of the Ticket status', () => {
  it.each<{ ticket: string; payments: InventedTicket; status: string }>([
    {
      ticket: 'that the Tracker says is wontfix and an open pull request cites',
      payments: { status: "Won't do", work: ['open-pull-request'] },
      status: 'wontfix',
    },
    {
      ticket: 'that an open pull request and a branch that is not merged cite',
      payments: { work: ['unmerged-branch', 'open-pull-request'] },
      status: 'in-review',
    },
    {
      ticket: 'that a commit that is not merged and a commit on the default branch cite',
      payments: { work: ['commit-on-default-branch', 'unmerged-commit'] },
      status: 'in-build',
    },
  ])('gives $status to a Ticket $ticket', ({ payments, status }) => {
    expect(statusOf(payments)).toBe(status);
  });
});

describe('a Ticket that was done and that new work cites', () => {
  it.each<{ newWork: string; payments: InventedTicket; status: string }>([
    {
      newWork: 'a new branch that is not merged',
      payments: { work: ['commit-on-default-branch', 'unmerged-branch'] },
      status: 'in-build',
    },
    {
      newWork: 'a new open pull request',
      payments: { work: ['commit-on-default-branch', 'open-pull-request'] },
      status: 'in-review',
    },
  ])('goes back to $status when $newWork cites it', ({ payments, status }) => {
    expect(statusOf(payments)).toBe(status);
  });
});

describe('a Ticket for which the Tracker has its own status for in build, in review or done', () => {
  const differences: {
    inTheTracker: string;
    git: string;
    payments: InventedTicket;
    status: string;
    message: string;
  }[] = [
    {
      inTheTracker: 'In build',
      git: 'an open pull request that cites it',
      payments: { status: 'In build', work: ['unmerged-branch', 'open-pull-request'] },
      status: 'in-review',
      message:
        'The Tracker says that payments.T1 is "In build", but git shows it in review: an open pull request cites it. Move the Ticket to "In review" in the Tracker.',
    },
    {
      inTheTracker: 'Done',
      git: 'a branch that is not merged and cites it',
      payments: { status: 'Done', work: ['commit-on-default-branch', 'unmerged-branch'] },
      status: 'in-build',
      message:
        'The Tracker says that payments.T1 is "Done", but git shows it in build: a branch or a commit that is not merged cites it. Move the Ticket to "In build" in the Tracker.',
    },
    {
      inTheTracker: 'In review',
      git: 'only a commit on the default branch that cites it',
      payments: { status: 'In review', work: ['commit-on-default-branch'] },
      status: 'done',
      message:
        'The Tracker says that payments.T1 is "In review", but git shows it done: a commit on the default branch cites it. Move the Ticket to "Done" in the Tracker.',
    },
    {
      inTheTracker: 'Ready for agent',
      git: 'only a commit on the default branch that cites it',
      payments: { status: 'Ready for agent', work: ['commit-on-default-branch'] },
      status: 'done',
      message:
        'The Tracker says that payments.T1 is "Ready for agent", but git shows it done: a commit on the default branch cites it. Move the Ticket to "Done" in the Tracker.',
    },
    {
      inTheTracker: 'Done',
      git: 'no work that cites it',
      payments: { status: 'Done' },
      status: 'unknown',
      message:
        'The Tracker says that payments.T1 is "Done", but no branch, commit or open pull request cites it, so its Ticket status cannot be worked out. Cite the Ticket ID in the work that was done for it, or move the Ticket to a triage status in the Tracker.',
    },
  ];

  it.each(differences)(
    'shows $status when the Tracker says "$inTheTracker" and git shows $git',
    ({ payments, status }) => {
      expect(statusOf(payments)).toBe(status);
    },
  );

  it.each(differences)(
    'reports the difference when the Tracker says "$inTheTracker" and git shows $git',
    ({ payments, message }) => {
      const snapshot = buildProjectSnapshot({ ...paymentsWith(payments), now });

      expect(snapshot.problems).toEqual([
        {
          code: 'ticket-status-differs-from-git',
          severity: 'warning',
          artifact: 'payments.T1',
          message,
          link: 'https://example.atlassian.net/browse/SHOP-2',
        },
      ]);
    },
  );

  it.each<{ inTheTracker: string; git: string; payments: InventedTicket }>([
    {
      inTheTracker: 'In build',
      git: 'a commit that is not merged',
      payments: { status: 'In build', work: ['unmerged-commit'] },
    },
    {
      inTheTracker: 'In review',
      git: 'an open pull request',
      payments: { status: 'In review', work: ['unmerged-branch', 'open-pull-request'] },
    },
    {
      inTheTracker: 'Done',
      git: 'a commit on the default branch',
      payments: { status: 'Done', work: ['commit-on-default-branch'] },
    },
  ])('reports nothing when the Tracker says "$inTheTracker" and git shows $git', ({ payments }) => {
    const snapshot = buildProjectSnapshot({ ...paymentsWith(payments), now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('a Ticket that has a triage status in the Tracker and that work cites', () => {
  it.each<{ work: string; payments: InventedTicket }>([
    { work: 'a branch that is not merged', payments: { work: ['unmerged-branch'] } },
    { work: 'an open pull request', payments: { status: 'Draft', work: ['open-pull-request'] } },
    {
      work: 'a commit on the default branch',
      payments: { status: 'Needs info', work: ['commit-on-default-branch'] },
    },
  ])('is no problem when $work cites it', ({ payments }) => {
    const snapshot = buildProjectSnapshot({ ...paymentsWith(payments), now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('a Ticket that is closed as wontfix in the Tracker', () => {
  it.each<{ work: string; payments: InventedTicket; message: string }>([
    {
      work: 'an open pull request',
      payments: { status: "Won't do", work: ['unmerged-branch', 'open-pull-request'] },
      message:
        'payments.T1 is closed as wontfix in the Tracker, but an open pull request cites it. Reopen the Ticket in the Tracker, or take the work back.',
    },
    {
      work: 'a branch that is not merged',
      payments: { status: "Won't do", work: ['unmerged-branch'] },
      message:
        'payments.T1 is closed as wontfix in the Tracker, but a branch or a commit that is not merged cites it. Reopen the Ticket in the Tracker, or take the work back.',
    },
    {
      work: 'a commit on the default branch',
      payments: { status: "Won't do", work: ['commit-on-default-branch'] },
      message:
        'payments.T1 is closed as wontfix in the Tracker, but a commit on the default branch cites it. Reopen the Ticket in the Tracker, or take the work back.',
    },
  ])('is a problem when $work cites it', ({ payments, message }) => {
    const snapshot = buildProjectSnapshot({ ...paymentsWith(payments), now });

    expect(snapshot.problems).toEqual([
      {
        code: 'work-cites-wontfix-ticket',
        severity: 'warning',
        artifact: 'payments.T1',
        message,
        link: 'https://example.atlassian.net/browse/SHOP-2',
      },
    ]);
  });

  it('is no problem when no work cites it', () => {
    const snapshot = buildProjectSnapshot({ ...paymentsWith({ status: "Won't do" }), now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('which Tickets the work in git cites', () => {
  it('moves only the Ticket whose Ticket ID the work cites', () => {
    const project = inventProject()
      .feature('payments', {
        spec: 'approved',
        tickets: [
          { title: 'Send an invoice' },
          { title: 'Refund an invoice', work: ['open-pull-request'] },
        ],
      })
      .feature('customers', { spec: 'approved', tickets: [{ title: 'Register a customer' }] })
      .build();

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(
      snapshot.features.flatMap((feature) =>
        feature.tickets.map((ticket) => [ticket.id, ticket.status]),
      ),
    ).toEqual([
      ['payments.T1', 'ready-for-agent'],
      ['payments.T2', 'in-review'],
      ['customers.T1', 'ready-for-agent'],
    ]);
  });

  it('moves every Ticket that one commit cites', () => {
    const project = paymentsWith({ title: 'Send an invoice' }, { title: 'Refund an invoice' });
    project.sources.code.commits.push({
      message: 'payments.T1 payments.T2 Share the totals of an invoice',
      onDefaultBranch: true,
      link: 'https://github.com/acme/shop/commit/9f8e7d6',
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(ticketStatuses(snapshot)).toEqual([
      ['payments.T1', 'done'],
      ['payments.T2', 'done'],
    ]);
  });

  it('passes on the problem the parser finds in a commit message, with the link of the commit', () => {
    const project = paymentsWith({ title: 'Send an invoice' });
    project.sources.code.commits.push({
      message: 'payments.t1 Send an invoice',
      onDefaultBranch: false,
      link: 'https://github.com/acme/shop/commit/9f8e7d6',
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([
      {
        code: 'ticket-id-lower-case-t',
        severity: 'warning',
        message:
          '"payments.t1" looks like a Ticket ID, but the T is lower-case. Write it as "payments.T1".',
        place: { line: 1, column: 1, length: 11 },
        link: 'https://github.com/acme/shop/commit/9f8e7d6',
      },
    ]);
  });

  it('finds no problem in work that cites its Ticket the way the conventions ask for', () => {
    const project = paymentsWith({
      title: 'Send an invoice',
      work: ['commit-on-default-branch', 'unmerged-commit', 'unmerged-branch', 'open-pull-request'],
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems).toEqual([]);
  });
});

describe('the order of the problems in the project snapshot', () => {
  it('lists the problems of the Tickets before those of the work in git', () => {
    const project = paymentsWith({ status: 'On hold' });
    project.sources.code.unmergedBranches.push({
      name: 'payments.t1-send-an-invoice',
      link: 'https://github.com/acme/shop/tree/payments.t1-send-an-invoice',
    });

    const snapshot = buildProjectSnapshot({ ...project, now });

    expect(snapshot.problems.map((problem) => [problem.code, problem.link])).toEqual([
      ['ticket-status-name-unknown', 'https://example.atlassian.net/browse/SHOP-2'],
      ['ticket-id-lower-case-t', 'https://github.com/acme/shop/tree/payments.t1-send-an-invoice'],
    ]);
  });
});
