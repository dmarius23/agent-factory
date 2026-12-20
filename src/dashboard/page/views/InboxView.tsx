import { useEffect, useMemo, useState } from 'react';
import type { SignIn } from '../../operations/sign-ins.js';
import type { ViewProps } from '../address.js';
import { FeatureLink } from '../FeatureLink.js';
import { inboxOf } from '../inbox.js';
import type { InboxItem } from '../inbox.js';
import { ApprovalActions } from './feature/ApprovalActions.js';
import { BreakdownDetails } from './feature/BreakdownApproval.js';
import { SpecDetails } from './feature/SpecApproval.js';

const plural = (count: number, noun: string): string =>
  `${count} ${count === 1 ? noun : `${noun}s`}`;

/**
 * The inbox: what waits for the person first, then everything that waits, grouped by who acts
 * next. The items come from the who-acts-next data of the snapshot (see `inbox.ts`); this view
 * only draws them. The person is known by the accounts of their sign-ins, which the Session
 * operation gives.
 */
export function InboxView({ answer, api, addressOf, refreshNow }: ViewProps) {
  const [signIns, setSignIns] = useState<SignIn[] | undefined>(undefined);
  useEffect(() => {
    let current = true;
    api.session().then(
      (session) => current && setSignIns(session.signedInAs),
      () => current && setSignIns([]),
    );
    return () => {
      current = false;
    };
  }, [api]);

  const { snapshot, configuration } = answer;
  const inbox = useMemo(
    () => inboxOf({ snapshot, configuration, signIns: signIns ?? [] }),
    [snapshot, configuration, signIns],
  );
  const feature = (name: string) => snapshot.features.find((f) => f.name === name);

  const entry = (item: InboxItem, withApproval: boolean) => {
    const found = feature(item.feature);
    return (
      <li key={`${item.feature}-${item.role}`} data-ask={item.ask}>
        <FeatureLink name={item.feature} addressOf={addressOf} />: {item.ask}
        {item.people.length > 0 && <> ({item.people.join(', ')})</>}{' '}
        <a href={item.link.href}>{item.link.label}</a>
        {withApproval && item.approval !== undefined && found !== undefined && (
          <ApprovalActions
            feature={found}
            subject={item.approval}
            configuration={configuration}
            api={api}
            details={
              item.approval === 'spec' ? (
                <SpecDetails feature={found} />
              ) : (
                <BreakdownDetails feature={found} />
              )
            }
            refreshNow={refreshNow ?? (() => undefined)}
          />
        )}
      </li>
    );
  };

  const nothing = inbox.groups.length === 0;
  return (
    <section aria-label="Inbox">
      <h2>Inbox</h2>
      <p>
        {plural(inbox.waiting.people, 'Feature')} wait{inbox.waiting.people === 1 ? 's' : ''} on
        people.
      </p>
      <p>
        {plural(inbox.waiting.agents, 'Feature')} wait{inbox.waiting.agents === 1 ? 's' : ''} on
        agents.
      </p>
      <h3>Waiting for you</h3>
      {signIns === undefined && <p>Reading who you are signed in as.</p>}
      {signIns !== undefined && inbox.mine.length === 0 && <p>Nothing waits for you.</p>}
      {inbox.mine.length > 0 && (
        <ul aria-label="Waiting for you">{inbox.mine.map((item) => entry(item, true))}</ul>
      )}
      {nothing && <p>Nothing waits.</p>}
      {inbox.groups.map((group) => (
        <div key={group.label}>
          <h3>{group.label}</h3>
          <ul aria-label={group.label}>{group.items.map((item) => entry(item, false))}</ul>
        </div>
      ))}
    </section>
  );
}
