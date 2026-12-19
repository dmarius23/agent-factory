import { useEffect, useMemo, useRef, useState } from 'react';
import { FEATURE_STATUS_NAMES } from '../../core/feature-status.js';
import type { Feature, FeatureStatus } from '../../core/index.js';
import type { ViewProps } from './address.js';

const ORDER = Object.keys(FEATURE_STATUS_NAMES) as FeatureStatus[];

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * The list of Features that stands beside every Feature view: a search, groups by Feature status,
 * and the key `/` that puts the cursor in the search. A later Feature view wraps itself in
 * `WithFeatureList`.
 */
export function FeatureList({
  features,
  current,
  addressOf,
}: {
  features: readonly Feature[];
  current?: string | undefined;
  addressOf: ViewProps['addressOf'];
}) {
  const [search, setSearch] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || isTyping(event.target)) return;
      event.preventDefault();
      box.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const groups = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    const shown = features.filter(
      ({ name, title }) =>
        wanted === '' ||
        name.toLowerCase().includes(wanted) ||
        title.toLowerCase().includes(wanted),
    );
    return ORDER.map((status) => ({
      status,
      features: shown.filter((feature) => feature.status === status),
    })).filter((group) => group.features.length > 0);
  }, [features, search]);
  return (
    <aside aria-label="Features list" className="feature-list">
      <input
        ref={box}
        type="search"
        aria-label="Search Features"
        placeholder="Search (press /)"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {groups.length === 0 && <p>No Feature matches.</p>}
      {groups.map(({ status, features: inGroup }) => (
        <div key={status} role="group" aria-label={FEATURE_STATUS_NAMES[status]}>
          <h3>
            {FEATURE_STATUS_NAMES[status]} ({inGroup.length})
          </h3>
          <ul>
            {inGroup.map(({ name }) => (
              <li key={name}>
                <a
                  href={addressOf('feature', { name })}
                  {...(name === current ? { 'aria-current': 'page' as const } : {})}
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </aside>
  );
}

/** Puts the list of Features beside a Feature view. */
export function WithFeatureList({
  answer,
  addressOf,
  current,
  children,
}: Pick<ViewProps, 'answer' | 'addressOf'> & {
  current?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="with-feature-list">
      <FeatureList
        features={[...answer.snapshot.features, ...answer.snapshot.droppedFeatures]}
        current={current}
        addressOf={addressOf}
      />
      <div className="beside-list">{children}</div>
    </div>
  );
}
