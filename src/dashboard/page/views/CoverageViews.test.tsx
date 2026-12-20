import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App.js';
import { coverageAnswer, fakeApi, shopAnswer } from '../fixed-snapshots.js';

async function open(hash: string, answer = coverageAnswer()) {
  window.location.hash = hash;
  render(<App api={fakeApi([answer]).api} />);
  return screen.findByRole('navigation', { name: 'Summary' });
}

beforeEach(() => {
  window.location.hash = '';
});

describe('the summary: legacy coverage', () => {
  it('shows the coverage of the project', async () => {
    const summary = await open('#/board');
    expect(within(summary).getByText('Legacy coverage')).toBeInTheDocument();
    expect(summary).toHaveTextContent('67%');
  });

  it('marks a coverage that comes from an unconfirmed inventory as provisional', async () => {
    const summary = await open('#/board', coverageAnswer(true));
    expect(summary).toHaveTextContent('67% (provisional)');
  });

  it('shows no coverage in a project without an inventory', async () => {
    const summary = await open('#/board', shopAnswer());
    expect(summary).not.toHaveTextContent(/coverage/i);
  });
});

describe('the cards of the board: legacy coverage', () => {
  const card = async (name: string) => {
    await open('#/board');
    const region = screen.getByRole('region', { name: 'Pipeline board' });
    return within(region)
      .getAllByRole('article')
      .find((article) => within(article).queryByRole('link', { name }) !== null)!;
  };

  it('shows the percentage on a Feature that has entry points', async () => {
    expect(await card('payments')).toHaveTextContent('Coverage: 67%');
  });

  it('shows Unknown on a Feature whose Spec was extracted and has no entry point', async () => {
    expect(await card('billing')).toHaveTextContent('Coverage: Unknown');
  });

  it('shows nothing on a Feature where coverage does not apply', async () => {
    expect(await card('customers')).not.toHaveTextContent(/coverage/i);
  });

  it('shows nothing on any card of a project without an inventory', async () => {
    await open('#/board', shopAnswer());
    expect(screen.getByRole('region', { name: 'Pipeline board' })).not.toHaveTextContent(
      /coverage/i,
    );
  });

  it('marks a provisional percentage', async () => {
    await open('#/board', coverageAnswer(true));
    expect(screen.getByRole('region', { name: 'Pipeline board' })).toHaveTextContent(
      'Coverage: 67% (provisional)',
    );
  });
});

describe('the Feature page: legacy coverage', () => {
  const section = async (name: string, answer = coverageAnswer()) => {
    await open(`#/feature/${name}`, answer);
    return screen.queryByRole('group', { name: 'Legacy coverage' });
  };

  it('shows the counts and each gap with its kind and its place in the code', async () => {
    const coverage = await section('payments');
    expect(coverage).toHaveTextContent('67%');
    expect(coverage).toHaveTextContent('1 covered, 0 in draft, 1 retired, 1 gap of 3');
    const gaps = within(coverage!).getByRole('list', { name: 'Gaps' });
    expect(gaps).toHaveTextContent('GET /gap');
    expect(gaps).toHaveTextContent('route');
    expect(gaps).toHaveTextContent('src/Gap.cs');
  });

  it('shows Unknown for an extracted Spec with no entry point', async () => {
    expect(await section('billing')).toHaveTextContent('Unknown');
  });

  it('shows Not applicable for a written Spec with no entry point', async () => {
    expect(await section('customers')).toHaveTextContent('Not applicable');
  });

  it.each(['payments', 'billing', 'customers'])(
    'marks the provisional result of %s as provisional',
    async (name) => {
      expect(await section(name, coverageAnswer(true))).toHaveTextContent('provisional');
    },
  );

  it('shows no coverage section in a project without an inventory', async () => {
    expect(await section('customers', shopAnswer())).toBeNull();
  });
});

describe('the Feature page: an extracted Spec', () => {
  const page = async (name: string) => {
    await open(`#/feature/${name}`);
    return screen.getByRole('region', { name: `Feature ${name}` });
  };

  it('shows what it was extracted from', async () => {
    const source = within(await page('billing')).getByRole('group', { name: 'Extracted from' });
    expect(source).toHaveTextContent('legacy-billing@4f2a9c1 (src/Invoices, src/Jobs)');
    expect(source).toHaveTextContent('docs/billing.md');
  });

  it('lists the User stories that wait for a Question', async () => {
    const waiting = within(await page('billing')).getByRole('list', {
      name: 'User stories that wait for a Question',
    });
    expect(waiting).toHaveTextContent('billing/S1');
    expect(waiting).toHaveTextContent('billing.Q1');
    expect(waiting).not.toHaveTextContent('billing/S2');
  });

  it('shows the evidence and the Question under each User story', async () => {
    const stories = within(await page('billing')).getByRole('list', { name: 'User stories' });
    const s1 = within(stories).getByRole('listitem', { name: 'billing/S1' });
    expect(s1).toHaveTextContent('Evidence: src/Invoices/Numbering.cs; docs/billing.md#Numbering');
    expect(s1).toHaveTextContent('Waits for billing.Q1 (open)');
    const s2 = within(stories).getByRole('listitem', { name: 'billing/S2' });
    expect(s2).toHaveTextContent('Evidence: src/Invoices/Rounding.cs');
    expect(s2).toHaveTextContent('Decided by billing.Q2 (answered)');
  });

  it('shows no source section for a written Spec', async () => {
    await page('customers');
    expect(screen.queryByRole('group', { name: 'Extracted from' })).toBeNull();
  });
});

describe('the Traceability view: legacy entry points', () => {
  const rowsOf = (region: HTMLElement) => within(region).getAllByRole('row').slice(1);

  it('shows a row that starts from a legacy entry point', async () => {
    await open('#/trace?feature=payments');
    const region = screen.getByRole('region', { name: 'Traceability' });
    const rows = rowsOf(region);
    const first = within(rows[0]!).getAllByRole('cell')[0]!;
    expect(first).toHaveTextContent('legacy:GET /invoices');
    expect(within(rows[0]!).getAllByRole('cell')[1]).toHaveTextContent('payments/S1');
  });

  it('flags a gap as an entry point that no User story traces to', async () => {
    await open('#/trace?feature=payments');
    const region = screen.getByRole('region', { name: 'Traceability' });
    const gap = rowsOf(region).find((row) => row.textContent?.includes('GET /gap'))!;
    expect(within(gap).getByRole('alert')).toHaveTextContent('No User story traces to');
  });

  it.each(['legacy:GET /invoices', 'GET /invoices'])(
    'starts a search from the entry point %s',
    async (text) => {
      await open(`#/trace?q=${encodeURIComponent(text)}`);
      const region = screen.getByRole('region', { name: 'Traceability' });
      expect(rowsOf(region)).toHaveLength(1);
      expect(region).toHaveTextContent('payments/S1');
    },
  );

  it('shows the coverage of the project and of each Feature as a bar', async () => {
    await open('#/trace?feature=payments');
    const project = screen.getByRole('meter', { name: 'Legacy coverage of the project' });
    expect(project).toHaveAttribute('aria-valuenow', '67');
    const payments = screen.getByRole('meter', { name: 'Legacy coverage of payments' });
    expect(payments).toHaveAttribute('aria-valuenow', '67');
    expect(screen.queryByRole('meter', { name: 'Legacy coverage of customers' })).toBeNull();
  });

  it('lists the Features that show Unknown', async () => {
    await open('#/trace?feature=payments');
    const unknown = screen.getByRole('list', { name: 'Features with Unknown coverage' });
    expect(unknown).toHaveTextContent('billing');
    expect(unknown).not.toHaveTextContent('customers');
  });

  it('marks the bar of a provisional result', async () => {
    await open('#/trace?feature=payments', coverageAnswer(true));
    expect(screen.getByRole('region', { name: 'Traceability' })).toHaveTextContent('provisional');
  });

  it('shows no bar and no legacy row in a project without an inventory', async () => {
    await open('#/trace?feature=payments', shopAnswer());
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Features with Unknown coverage' })).toBeNull();
  });
});
