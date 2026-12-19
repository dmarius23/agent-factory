import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { SnapshotAnswer } from '../operations/snapshot.js';
import { addressOf as addressIn, matchRoute } from './address.js';
import type { Route, ViewProps } from './address.js';
import type { PageApi } from './client.js';
import { FirstLoad } from './FirstLoad.js';
import { Freshness, Navigation, Session, Summary, Warnings } from './Frame.js';
import { ROUTES } from './routes.js';
import { useProject } from './use-project.js';

const useHash = (): string => {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const changed = () => setHash(window.location.hash);
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return hash;
};

/** Draws one view. It draws again only when the snapshot or the address changed, not at every reading. */
const ViewHost = memo(function ViewHost(props: ViewProps & { route: Route }) {
  const { route, ...view } = props;
  return <route.view {...view} />;
});

/** The page: the frame of every view, and the view that the address opens. It holds no rule. */
export function App({ api, routes = ROUTES }: { api: PageApi; routes?: readonly Route[] }) {
  const { project, refreshNow } = useProject(api);
  const hash = useHash();
  const view = useRef<HTMLDivElement>(null);
  const match = useMemo(() => matchRoute(hash, routes), [hash, routes]);
  const addressOf = useMemo(
    () => (id: string, params?: Record<string, string>, query?: Record<string, string>) =>
      addressIn(id, params, query, routes),
    [routes],
  );
  const answer: SnapshotAnswer | undefined = project.state === 'read' ? project.answer : undefined;

  return (
    <main>
      {answer?.ok && (
        <button type="button" className="skip" onClick={() => view.current?.focus()}>
          Skip to the view
        </button>
      )}
      <header>
        <h1>Agent factory</h1>
        {answer?.ok && <Navigation routes={routes} addressOf={addressOf} />}
        <button
          type="button"
          onClick={refreshNow}
          disabled={project.state !== 'read' || project.refreshing}
        >
          Refresh now
        </button>
        <Session api={api} mark={answer?.mark} />
      </header>
      {project.state === 'loading' && <FirstLoad api={api} />}
      {project.state === 'failed' && (
        <p role="alert">The dashboard could not read the project: {project.message}</p>
      )}
      {project.state === 'read' && project.stale !== undefined && (
        <p role="alert">
          The dashboard could not reach the local program, so it shows what it read at{' '}
          {project.readAt}: {project.stale}
        </p>
      )}
      {project.state === 'read' && answer?.ok && (
        <>
          <Summary answer={answer} addressOf={addressOf} />
          <Warnings sources={project.sources} />
          <Freshness sources={project.sources} />
          {answer.warnings.map((warning) => (
            <p key={warning} className="note">
              {warning}
            </p>
          ))}
          <div ref={view} role="region" aria-label="View" tabIndex={-1} className="view">
            {match === undefined ? (
              <p role="alert">
                No view has this address.{' '}
                <a href={addressOf(routes[0]?.id ?? 'board')}>Open the Features.</a>
              </p>
            ) : (
              <ViewHost
                route={match.route}
                answer={answer}
                params={match.params}
                query={match.query}
                addressOf={addressOf}
                api={api}
                refreshNow={refreshNow}
              />
            )}
          </div>
        </>
      )}
      {project.state === 'read' && answer !== undefined && !answer.ok && (
        <div role="alert">
          {answer.notSetUp !== undefined && (
            <p>
              This project has not been set up. Run the skill <code>{answer.notSetUp.skill}</code>.
            </p>
          )}
          {answer.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      {answer !== undefined && <footer>agent-factory {answer.version}</footer>}
    </main>
  );
}
