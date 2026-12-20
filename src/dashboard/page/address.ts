import type { ComponentType } from 'react';
import type { SnapshotAnswer } from '../operations/snapshot.js';
import type { PageApi } from './client.js';

/** What every view gets: the snapshot answer that the page holds, and what its address said. */
export interface ViewProps {
  /** Only an answer that could be read: a project that could not be read has no views. */
  answer: Extract<SnapshotAnswer, { ok: true }>;
  /** The address of a route, bound to the routes of the page: `addressOf('feature', { name: 'payments' })`. */
  addressOf: (
    id: string,
    params?: Record<string, string>,
    query?: Record<string, string>,
  ) => string;
  /** The parts of the address that start with a colon in the pattern: `/feature/:name`. */
  params: Readonly<Record<string, string>>;
  /** The query of the address: `#/board?show=blocked`. */
  query: Readonly<Record<string, string>>;
  /** The operations of the local program, for a view that asks for more than the snapshot holds. */
  api: PageApi;
  /** Reads the sources again at once, as the button Refresh now does: a view that wrote something calls it. */
  refreshNow?: () => void;
}

/**
 * One row for each address of the page. A view is one more row in `routes.ts` and one component in
 * `views/`: the frame (summary, navigation, refresh, freshness, warnings) is drawn around it.
 *
 * The address is the hash of the page, `#/board`, `#/feature/payments`, so it is the same on every
 * machine and a colleague's dashboard on the default port opens the same view.
 */
export interface Route {
  /** Stable name of the view. */
  id: string;
  /** What the navigation calls it. */
  label: string;
  /** The path after `#`, with `:name` for a part that varies. */
  pattern: string;
  /** Whether the navigation lists it. A page of one Feature is reached from a Feature name, not from the navigation. */
  inNavigation: boolean;
  view: ComponentType<ViewProps>;
}

export interface Match {
  route: Route;
  params: Record<string, string>;
  query: Record<string, string>;
}

/** The route that an address opens, or nothing when no route has that address. An empty address opens the first route. */
export function matchRoute(hash: string, routes: readonly Route[]): Match | undefined {
  const text = hash.replace(/^#/, '');
  const [path = '', search = ''] = text.split('?');
  const query = Object.fromEntries(new URLSearchParams(search));
  const parts = segments(path);
  if (parts.length === 0) {
    const first = routes[0];
    return first === undefined ? undefined : { route: first, params: {}, query };
  }
  for (const route of routes) {
    const wanted = segments(route.pattern);
    if (wanted.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const fits = wanted.every((part, index) => {
      const given = parts[index] ?? '';
      if (part.startsWith(':')) {
        params[part.slice(1)] = given;
        return true;
      }
      return part === given;
    });
    if (fits) return { route, params, query };
  }
  return undefined;
}

/** The address of a route, such as `addressOf('feature', { name: 'payments' })` for `#/feature/payments`. */
export function addressOf(
  id: string,
  params: Record<string, string> = {},
  query: Record<string, string> = {},
  routes: readonly Route[],
): string {
  const route = routes.find((candidate) => candidate.id === id);
  if (route === undefined) throw new Error(`No route named ${id}.`);
  const path = route.pattern.replace(/:(\w+)/g, (_, name: string) =>
    encodeURIComponent(params[name] ?? ''),
  );
  const search = new URLSearchParams(query).toString();
  return `#${path}${search === '' ? '' : `?${search}`}`;
}

function segments(path: string): string[] {
  return path
    .split('/')
    .filter((part) => part !== '')
    .map((part) => decodeURIComponent(part));
}
