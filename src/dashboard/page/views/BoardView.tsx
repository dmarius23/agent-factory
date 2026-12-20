import type { ChangeEvent, CSSProperties } from 'react';
import type { Actor, ActorRole, Feature, FeatureStatus } from '../../../core/index.js';
import { FEATURE_STATUS_NAMES } from '../../../core/feature-status.js';
import type { ViewProps } from '../address.js';
import { FeatureLink } from '../FeatureLink.js';
import { cardCoverageText } from '../coverage.js';
import { Windowed } from '../Windowed.js';
import { SUMMARY_LABELS, featuresBehind, isSummaryKey } from '../summary.js';

/** The columns of the board, in the order of the pipeline. Dropped and Unknown come only when needed. */
const PIPELINE: readonly FeatureStatus[] = [
  'needs-info',
  'spec-in-progress',
  'spec-awaiting-approval',
  'breakdown-awaiting-approval',
  'ready',
  'in-build',
  'in-review',
  'shipped',
];

/** The heading of each column: the Feature status, except Ready, which says who picks it up. */
const columnName = (status: FeatureStatus): string =>
  status === 'ready' ? 'Ready for agents' : FEATURE_STATUS_NAMES[status];

const ROLE_NAMES: Record<ActorRole, string> = {
  'feature-owner': 'Feature owner',
  'question-assignee': 'Question assignee',
  'spec-approver': 'Spec approver',
  'breakdown-approver': 'Breakdown approver',
  'ticket-assignee': 'Ticket assignee',
  reviewer: 'Reviewer',
  agent: 'Agents',
};

const MARKS = { blocked: 'Blocked', drift: 'Drift' } as const;
type Mark = keyof typeof MARKS;
const isMark = (text: string | undefined): text is Mark => text === 'blocked' || text === 'drift';

/** Who is named for an actor: the person, or the role when no person is known. */
const whoOf = (actor: Actor): string => actor.person?.name ?? ROLE_NAMES[actor.role];

interface Filters {
  owner: string;
  next: string;
  mark: string;
  dropped: boolean;
}

const passes = (feature: Feature, filters: Filters): boolean =>
  (filters.owner === '' || feature.owner?.name === filters.owner) &&
  (filters.next === '' || feature.actsNext.actors.some((actor) => whoOf(actor) === filters.next)) &&
  (!isMark(filters.mark) || (filters.mark === 'blocked' ? feature.blocked : feature.drift));

/** What waits on people: the Features that wait for a person themselves, not those Blocked on others. */
function waitingByPerson(
  features: readonly Feature[],
): Map<string, { feature: string; ask: string }[]> {
  const groups = new Map<string, { feature: string; ask: string }[]>();
  for (const feature of features) {
    if (feature.waitsFor.length > 0 || feature.actsNext.waitingOn !== 'people') continue;
    for (const actor of feature.actsNext.actors) {
      const who = actor.person?.name ?? `${ROLE_NAMES[actor.role]} (no person named)`;
      groups.set(who, [
        ...(groups.get(who) ?? []),
        { feature: feature.name, ask: ROLE_NAMES[actor.role] },
      ]);
    }
  }
  return new Map([...groups].sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * The board of Features: one column for each Feature status in the order of the pipeline, one card
 * for each Feature, and a rail of what waits on people. The numbers of the summary open it with
 * `show`; the filters live in the address too: `#/board?owner=Ion+Radu&mark=blocked`.
 */
export function BoardView({ answer, query, addressOf }: ViewProps) {
  const key = isSummaryKey(query.show) ? query.show : 'all';
  const filters: Filters = {
    owner: query.owner ?? '',
    next: query.next ?? '',
    mark: query.mark ?? '',
    dropped: query.dropped === '1',
  };
  const { snapshot } = answer;
  const live = snapshot.features;
  const behind = featuresBehind(live, key);
  const candidates = filters.dropped
    ? [...behind, ...(key === 'all' ? snapshot.droppedFeatures : [])]
    : behind;
  const features = candidates.filter((feature) => passes(feature, filters));

  const columns: FeatureStatus[] = [
    ...PIPELINE,
    ...(filters.dropped ? (['dropped'] as const) : []),
    ...(live.some((feature) => feature.status === 'unknown') ? (['unknown'] as const) : []),
  ];

  const owners = [
    ...new Set(
      [...live, ...snapshot.droppedFeatures].flatMap((f) => (f.owner ? [f.owner.name] : [])),
    ),
  ].sort();
  const actors = [...new Set(live.flatMap((f) => f.actsNext.actors.map(whoOf)))].sort();

  const open = (change: Record<string, string>) => {
    const next: Record<string, string> = {
      ...(key === 'all' ? {} : { show: key }),
      ...(filters.owner === '' ? {} : { owner: filters.owner }),
      ...(filters.next === '' ? {} : { next: filters.next }),
      ...(filters.mark === '' ? {} : { mark: filters.mark }),
      ...(filters.dropped ? { dropped: '1' } : {}),
      ...change,
    };
    for (const [name, value] of Object.entries(next)) if (value === '') delete next[name];
    window.location.hash = addressOf('board', {}, next);
  };
  const select = (name: string) => (event: ChangeEvent<HTMLSelectElement>) =>
    open({ [name]: event.target.value });

  const waiting = waitingByPerson(live);

  return (
    <>
      <h2>{SUMMARY_LABELS[key]}</h2>
      <form className="filters" onSubmit={(event) => event.preventDefault()}>
        <label>
          Owner
          <select value={filters.owner} onChange={select('owner')}>
            <option value="">Anyone</option>
            {owners.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Acts next
          <select value={filters.next} onChange={select('next')}>
            <option value="">Anyone</option>
            {actors.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Mark
          <select value={filters.mark} onChange={select('mark')}>
            <option value="">Any</option>
            {(Object.keys(MARKS) as Mark[]).map((mark) => (
              <option key={mark} value={mark}>
                {MARKS[mark]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={filters.dropped}
            onChange={(event) => open({ dropped: event.target.checked ? '1' : '' })}
          />
          Show dropped Features
        </label>
      </form>
      {features.length === 0 && <p>No Feature matches these filters.</p>}
      <div className="board-layout">
        <section aria-label="Pipeline board" className="board">
          {columns.map((status) => (
            <section
              key={status}
              aria-label={`Column ${columnName(status)}`}
              className="column"
            >
              <h3>{columnName(status)}</h3>
              {/* Only the cards that can be seen are drawn: a column may hold hundreds. */}
              <Windowed
                label={`Features ${columnName(status)}`}
                items={features.filter((feature) => feature.status === status)}
                rowHeight={CARD_HEIGHT}
                keyOf={(feature) => feature.name}
                renderItem={(feature, style) => (
                  <Card feature={feature} addressOf={addressOf} style={style} />
                )}
              />
            </section>
          ))}
        </section>
        <aside aria-label="Waiting on people" className="rail">
          <h2>Waiting on people</h2>
          {waiting.size === 0 && <p>Nothing waits on people.</p>}
          {[...waiting].map(([who, items]) => (
            <div key={who}>
              <h3>{who}</h3>
              <ul aria-label={`Waiting on ${who}`}>
                {items.map((item) => (
                  <li key={item.feature}>
                    <FeatureLink name={item.feature} addressOf={addressOf} />: {item.ask}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}

/** The room of a card in its column, with the gap below it. */
const CARD_HEIGHT = 200;

function Card({
  feature,
  addressOf,
  style,
}: {
  feature: Feature;
  addressOf: ViewProps['addressOf'];
  style: CSSProperties;
}) {
  const coverage = cardCoverageText(feature);
  const unknownTickets = feature.tickets.some((ticket) => ticket.status === 'unknown');
  return (
    <article className="card" style={{ ...style, height: CARD_HEIGHT - 8 }}>
      <a className="feature-name" href={addressOf('feature', { name: feature.name })}>
        {feature.name}
      </a>
      <p>Owner: {feature.owner?.name ?? 'Unknown'}</p>
      <p>
        Next:{' '}
        {feature.actsNext.actors.length === 0
          ? 'Nobody'
          : feature.actsNext.actors
              .map((actor) =>
                actor.person === undefined
                  ? ROLE_NAMES[actor.role]
                  : `${actor.person.name} (${ROLE_NAMES[actor.role]})`,
              )
              .join(', ')}
      </p>
      <p>
        {unknownTickets
          ? 'Tickets: Unknown'
          : `Tickets: ${feature.ticketsDone} of ${feature.ticketsTotal} done`}
      </p>
      <p>Open Questions: {feature.openQuestions}</p>
      {coverage !== undefined && <p>Coverage: {coverage}</p>}
      {feature.blocked && (
        <p className="mark blocked">
          <strong>Blocked</strong>
          {feature.waitsFor.map((wait) => (
            <span key={`${wait.feature}@${wait.stage}`} className="waits-for">
              Waits for {wait.feature} at {wait.stage}
            </span>
          ))}
        </p>
      )}
      {feature.drift && (
        <p className="mark drift">
          <strong>Drift</strong>
        </p>
      )}
    </article>
  );
}
