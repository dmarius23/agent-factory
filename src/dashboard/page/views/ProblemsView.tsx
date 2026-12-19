import type { ViewProps } from '../address.js';
import {
  PROBLEM_KINDS,
  PROBLEM_KIND_LABELS,
  filterEntries,
  isProblemKind,
  problemEntries,
} from '../problems-list.js';

/** One list of every problem and finding of the snapshot: `#/problems?feature=payments&kind=drift`. */
export function ProblemsView({ answer, query, addressOf }: ViewProps) {
  const snapshot = answer.snapshot;
  const feature = query.feature === undefined || query.feature === '' ? undefined : query.feature;
  const kind = isProblemKind(query.kind) ? query.kind : undefined;
  const all = problemEntries(snapshot);
  const shown = filterEntries(all, { feature, kind });
  const choose = (name: 'feature' | 'kind', value: string) => {
    const next = { ...query, [name]: value };
    if (value === '') delete next[name];
    window.location.hash = addressOf('problems', {}, next);
  };
  return (
    <section aria-label="Problems">
      <h2>Problems</h2>
      <div className="filters">
        <label>
          Feature
          <select value={feature ?? ''} onChange={(event) => choose('feature', event.target.value)}>
            <option value="">All Features</option>
            {snapshot.features.map(({ name }) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Kind
          <select value={kind ?? ''} onChange={(event) => choose('kind', event.target.value)}>
            <option value="">All kinds</option>
            {PROBLEM_KINDS.map((each) => (
              <option key={each} value={each}>
                {PROBLEM_KIND_LABELS[each]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {all.length === 0 ? (
        <p>No problem and no finding in the project.</p>
      ) : shown.length === 0 ? (
        <p>No problem matches these filters.</p>
      ) : (
        <ul aria-label="Problems" className="problems">
          {shown.map((entry, index) => (
            <li
              key={index}
              data-kind={entry.kind}
              data-severity={entry.severity}
              className={`problem problem-${entry.severity}`}
            >
              <strong>{entry.severity === 'error' ? 'Error' : 'Warning'}</strong>{' '}
              <span className="problem-kind">{PROBLEM_KIND_LABELS[entry.kind]}</span>{' '}
              <code className="problem-artifact">{entry.artifact}</code>
              <p className="problem-reason">{entry.reason}</p>
              <p className="problem-fix">How to fix: {entry.fix}</p>
              {entry.link === undefined ? null : (
                <a href={entry.link} target="_blank" rel="noreferrer">
                  Open
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
