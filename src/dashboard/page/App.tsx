import { useEffect, useState } from 'react';
import type { SnapshotAnswer } from '../operations/snapshot.js';
import { FeatureList } from './FeatureList.js';

type Reading =
  | { state: 'loading' }
  | { state: 'failed'; message: string }
  | { state: 'read'; answer: SnapshotAnswer };

/** The page. It holds no rule: it draws what the Snapshot operation answers. */
export function App({ snapshot }: { snapshot: () => Promise<SnapshotAnswer> }) {
  const [reading, setReading] = useState<Reading>({ state: 'loading' });
  useEffect(() => {
    let current = true;
    snapshot().then(
      (answer) => current && setReading({ state: 'read', answer }),
      (error: unknown) =>
        current &&
        setReading({
          state: 'failed',
          message: error instanceof Error ? error.message : String(error),
        }),
    );
    return () => {
      current = false;
    };
  }, [snapshot]);

  return (
    <main>
      <h1>Agent factory</h1>
      {reading.state === 'loading' && <p>Reading the project...</p>}
      {reading.state === 'failed' && (
        <p role="alert">The dashboard could not read the project: {reading.message}</p>
      )}
      {reading.state === 'read' && reading.answer.ok && (
        <FeatureList features={reading.answer.snapshot.features} />
      )}
      {reading.state === 'read' && !reading.answer.ok && (
        <div role="alert">
          {reading.answer.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {reading.state === 'read' && <footer>agent-factory {reading.answer.version}</footer>}
    </main>
  );
}
