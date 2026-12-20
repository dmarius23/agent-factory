import { useState } from 'react';
import type { FormEvent } from 'react';
import { readCoverage } from '../../../core/index.js';
import type { ProjectSnapshot } from '../../../core/index.js';
import type { ViewProps } from '../address.js';
import { FeatureLink } from '../FeatureLink.js';
import { percentText } from '../coverage.js';
import { searchTrace, traceRowsOf } from '../traceability.js';
import type { TraceBreak, TraceNode, TracePlace, TraceRow } from '../traceability.js';

/**
 * How a row is drawn, left to right. A row starts from a Requirement or from a legacy entry point.
 */
const PLACES: readonly {
  place: TracePlace;
  heading: string;
  nodes: (row: TraceRow) => TraceNode[];
}[] = [
  {
    place: 'origin',
    heading: 'Requirement or legacy entry point',
    nodes: (row) => (row.origin ? [row.origin] : []),
  },
  {
    place: 'user-story',
    heading: 'User story',
    nodes: (row) => (row.userStory ? [row.userStory] : []),
  },
  { place: 'ticket', heading: 'Ticket', nodes: (row) => (row.ticket ? [row.ticket] : []) },
  { place: 'code', heading: 'Commits and pull requests', nodes: (row) => row.code },
];

/**
 * The rows from Requirement to User story to Ticket to code, for one Feature
 * (`#/trace?feature=payments`) or for a search (`#/trace?q=1a2b3c1`) that starts from any ID or
 * commit. A broken link is flagged in the cell where it breaks, and every artifact links to its
 * store. The chains are worked out by `traceability.ts`; this view only draws them.
 */
export function TraceabilityView({ answer, query, addressOf }: ViewProps) {
  const { snapshot } = answer;
  const search = query.q?.trim() ?? '';
  const names = snapshot.features.map(({ name }) => name);
  const feature = query.feature ?? names[0];
  const rows =
    search !== ''
      ? searchTrace(snapshot, search)
      : feature === undefined
        ? []
        : traceRowsOf(snapshot, feature);
  const [text, setText] = useState(search);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    window.location.hash = addressOf('trace', {}, text.trim() === '' ? {} : { q: text.trim() });
  };

  return (
    <section aria-label="Traceability">
      <h2>
        {search !== '' ? `Traces of ${search}` : `Traceability of ${feature ?? 'the project'}`}
      </h2>
      <form role="search" onSubmit={submit}>
        <input
          type="search"
          aria-label="Search by ID or commit"
          placeholder="REQ-1, payments/S1, payments.T1 or a commit"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit">Search</button>
      </form>
      <CoverageBars snapshot={snapshot} addressOf={addressOf} />
      <nav aria-label="Features">
        {names.map((name) => (
          <a
            key={name}
            href={addressOf('trace', {}, { feature: name })}
            aria-current={search === '' && name === feature ? 'true' : undefined}
          >
            {name}
          </a>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p>
          {search !== ''
            ? `Nothing in the project carries ${search}.`
            : 'This Feature has no User story to trace.'}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              {PLACES.map(({ heading }) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {PLACES.map(({ place, nodes }) => (
                  <td key={place}>
                    <Cell nodes={nodes(row)} breaks={row.breaks.filter(({ at }) => at === place)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Cell({ nodes, breaks }: { nodes: TraceNode[]; breaks: TraceBreak[] }) {
  return (
    <>
      {nodes.length === 0 && breaks.length === 0 && <span aria-label="none">—</span>}
      {nodes.map((node) => (
        <div key={node.id}>
          <a href={node.link}>{node.label}</a>
        </div>
      ))}
      {breaks.map((broken) => (
        <p key={broken.message} role="alert" className="trace-break">
          {broken.message} <a href={broken.link}>Open</a>
        </p>
      ))}
    </>
  );
}

function Bar({
  label,
  percent,
  provisional,
}: {
  label: string;
  percent: number;
  provisional: boolean;
}) {
  return (
    <p>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="coverage-bar"
      >
        <span className="coverage-fill" style={{ width: `${percent}%` }} />
      </span>{' '}
      {percentText(percent, provisional)}
    </p>
  );
}

/** The legacy coverage of the project and of each Feature as a bar, and the Features that show Unknown. A project without an inventory has none. */
function CoverageBars({
  snapshot,
  addressOf,
}: {
  snapshot: ProjectSnapshot;
  addressOf: ViewProps['addressOf'];
}) {
  const { coverage } = snapshot;
  if (coverage === undefined) return null;
  const counted = snapshot.features.flatMap((feature) => {
    const finding = readCoverage(feature);
    return finding?.state === 'counted' ? [{ name: feature.name, finding }] : [];
  });
  return (
    <section aria-label="Legacy coverage">
      <h3>Legacy coverage</h3>
      {coverage.percent === undefined ? (
        <p>No entry point is assigned to a Feature.</p>
      ) : (
        <Bar
          label="Legacy coverage of the project"
          percent={coverage.percent}
          provisional={coverage.provisional}
        />
      )}
      {counted.map(({ name, finding }) => (
        <div key={name}>
          {name}
          <Bar
            label={`Legacy coverage of ${name}`}
            percent={finding.percent}
            provisional={finding.provisional}
          />
        </div>
      ))}
      {coverage.unknownFeatures.length > 0 && (
        <>
          <h4>Features with Unknown coverage</h4>
          <ul aria-label="Features with Unknown coverage">
            {coverage.unknownFeatures.map((name) => (
              <li key={name}>
                <FeatureLink name={name} addressOf={addressOf} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
