import type { HttpAnswer, HttpFetch } from './recording.js';

/**
 * Waiting when a system limits requests. A limit answer that says how long to wait is not an
 * error: the `fetch` made here waits that long and asks again. While it waits, the watch tells
 * the cached stores that the system is limited, so that they serve what they hold.
 */

/** Which systems are limited at the moment. */
export interface LimitWatch {
  /** The time in milliseconds when the wait for the system ends, or nothing when it is not limited. */
  limitedUntil: (system: string) => number | undefined;
}

export interface LimitOptions {
  /** Waits that many milliseconds. Tests give one that does not wait. */
  sleep: (ms: number) => Promise<void>;
  /** The time now in milliseconds. Without it, the clock. */
  now?: () => number;
  /** How many times a request is made before the limit answer is handed on. Without it, 4. */
  tries?: number;
  /** The longest wait the store accepts. A system that asks for more gets its limit answer handed on. Without it, five minutes. */
  longestWaitMs?: number;
}

/** The system a request goes to: Jira and Confluence share the limits of Atlassian. */
export function systemOfUrl(url: string): string {
  const { hostname } = new URL(url);
  if (hostname.endsWith('atlassian.net') || hostname.endsWith('atlassian.com')) return 'atlassian';
  return hostname.endsWith('github.com') ? 'github' : hostname;
}

/** How long a limit answer asks to wait, in milliseconds, or nothing when the answer is no limit with a waiting time. */
function waitOf(answer: HttpAnswer, now: number): number | undefined {
  const header = (name: string): string | null => answer.headers?.get(name) ?? null;
  const retryAfter = header('retry-after');
  const limitStatus = answer.status === 429 || answer.status === 403;
  if (limitStatus && retryAfter !== null) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const date = Date.parse(retryAfter);
    return Number.isNaN(date) ? undefined : Math.max(0, date - now);
  }
  const reset = header('x-ratelimit-reset');
  if (limitStatus && header('x-ratelimit-remaining') === '0' && reset !== null) {
    return Math.max(0, Number(reset) * 1000 - now);
  }
  return undefined;
}

/** A `fetch` that waits as long as a limit answer asks and asks again, with the watch of the systems it is waiting for. */
export function limitAwareFetch(
  fetch: HttpFetch,
  options: LimitOptions,
): { fetch: HttpFetch; watch: LimitWatch } {
  const now = options.now ?? (() => Date.now());
  const tries = options.tries ?? 4;
  const longest = options.longestWaitMs ?? 300_000;
  const until = new Map<string, number>();
  return {
    watch: { limitedUntil: (system) => until.get(system) },
    fetch: async (url, init) => {
      const system = systemOfUrl(url);
      for (let attempt = 1; ; attempt++) {
        const answer = await fetch(url, init);
        const wait = waitOf(answer, now());
        if (wait === undefined || wait > longest || attempt >= tries) return answer;
        until.set(system, now() + wait);
        try {
          await options.sleep(wait);
        } finally {
          until.delete(system);
        }
      }
    },
  };
}
