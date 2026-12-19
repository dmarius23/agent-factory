import { useEffect, useState } from 'react';
import type { SessionAnswer } from '../operations/session.js';
import type { PageApi } from './client.js';

/** How often the page asks how far the first load is. */
export const PROGRESS_INTERVAL_MS = 1000;

const STORE_NAMES = { tracker: 'Tracker', 'spec-store': 'Spec store', code: 'Code' } as const;

/**
 * Shown while the first load of the project goes on, which takes a while on a large project. It
 * asks the Session operation how many records each store has read, and says so.
 */
export function FirstLoad({ api }: { api: PageApi }) {
  const [load, setLoad] = useState<SessionAnswer['load']>();
  useEffect(() => {
    let current = true;
    const ask = () =>
      api.session().then(
        (answer) => current && setLoad(answer.load),
        () => undefined,
      );
    void ask();
    const timer = setInterval(() => void ask(), PROGRESS_INTERVAL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [api]);
  return (
    <section aria-label="First load">
      <p>Reading the project...</p>
      {load?.state === 'reading' && load.stores.length > 0 && (
        <ul aria-label="Progress of the first load">
          {load.stores.map(({ store, loaded, finished }) => (
            <li key={store}>
              {STORE_NAMES[store]}: {loaded} read{finished === true ? ', done' : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
