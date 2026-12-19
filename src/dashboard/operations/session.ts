import type { Reading } from './reading.js';
import type { SignIn } from './sign-ins.js';
import type { SourceStatus } from './snapshot.js';

/** What the Session operation answers: who the person is, how each source stands, and which tool this is. */
export interface SessionAnswer {
  version: string;
  /** Who the person is signed in as in each system. Never the sign-in itself. */
  signedInAs: SignIn[];
  /** The state and the last reading of each source. */
  sources: SourceStatus[];
  refreshIntervalSeconds: number;
  /** Whether the tab is shown: the local program refreshes only while it is. */
  visible: boolean;
}

/** The Session operation. */
export async function sessionOperation(options: {
  reading: Reading;
  version: string;
  signIns: () => Promise<SignIn[]>;
}): Promise<SessionAnswer> {
  // The first call waits for the first reading, so that the sources are known.
  await options.reading.snapshot();
  const { visible, intervalSeconds } = options.reading.state();
  return {
    version: options.version,
    signedInAs: await options.signIns(),
    sources: options.reading.sources(),
    refreshIntervalSeconds: intervalSeconds,
    visible,
  };
}
