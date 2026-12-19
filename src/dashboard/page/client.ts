import type { SnapshotAnswer } from '../operations/snapshot.js';

/**
 * The Snapshot operation as the page calls it. The secret comes from the address the command
 * printed and goes with every request.
 */
export function snapshotClient(
  location: Pick<Location, 'search'>,
  fetchFrom: typeof fetch = (...args) => fetch(...args),
): () => Promise<SnapshotAnswer> {
  const secret = new URLSearchParams(location.search).get('secret') ?? '';
  return async () => {
    const response = await fetchFrom('/api/snapshot', {
      headers: { Authorization: `Bearer ${secret}` },
    });
    // A 503 still carries the lines that say what is wrong.
    if (response.status === 401) {
      throw new Error('The secret is missing or wrong. Open the address that the command printed.');
    }
    if (!response.ok && response.status !== 503) {
      throw new Error(`The local program answered ${response.status}.`);
    }
    return (await response.json()) as SnapshotAnswer;
  };
}
