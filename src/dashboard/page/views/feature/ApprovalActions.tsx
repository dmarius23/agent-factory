import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { ProjectConfiguration } from '../../../../conventions/index.js';
import type { Feature } from '../../../../core/index.js';
import { approvalPlan } from '../../../operations/approval-plan.js';
import type { ApprovalSubject } from '../../../operations/approval-plan.js';
import type { SignIn } from '../../../operations/sign-ins.js';
import type { PageApi } from '../../client.js';

const NAMES: Record<ApprovalSubject, string> = { spec: 'Spec', breakdown: 'breakdown' };

type Step =
  | { step: 'idle' }
  | { step: 'comment'; comment: string }
  | { step: 'confirm'; verdict: 'approve' | 'request-changes'; comment: string }
  | { step: 'sending'; verdict: 'approve' | 'request-changes'; comment: string }
  | { step: 'recorded'; message: string }
  | { step: 'refused'; reason: string; comment: string };

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Approve and Request changes for something that awaits approval, with the confirmation that says
 * where the action is recorded and under whose name. It works for the Spec and for the breakdown:
 * `details` is what the person sees before approving (for a Spec, its version and the comparison;
 * for a breakdown, the Tickets against the User stories). Request changes is a Spec action only.
 * The page asks the local program, which writes through the stores: nothing is decided here that
 * the snapshot and the sign-ins do not say.
 */
export function ApprovalActions({
  feature,
  subject,
  configuration,
  api,
  refreshNow,
  details,
}: {
  feature: Feature;
  subject: ApprovalSubject;
  configuration: ProjectConfiguration;
  api: PageApi;
  /** Reads the sources again at once, so that the page shows the new Feature status. */
  refreshNow: () => void;
  details?: ReactNode;
}) {
  const name = NAMES[subject];
  const [signIns, setSignIns] = useState<SignIn[] | undefined>(undefined);
  const [step, setStep] = useState<Step>({ step: 'idle' });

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

  // After a success the Feature no longer awaits approval and the actions give way to the new status.
  if (step.step === 'recorded') {
    return (
      <p role="status" aria-label={`Approving the ${name}`}>
        {step.message}
      </p>
    );
  }
  const plan = approvalPlan({ configuration, feature, subject, signIns: signIns ?? [] });
  if (!plan.offered && plan.reason === `The ${name} of ${feature.name} does not await approval.`) {
    return null;
  }
  if (signIns === undefined) return null;
  if (!plan.offered) {
    return (
      <p role="note" aria-label={`Approving the ${name}`}>
        Approve and Request changes are not offered to you. {plan.reason}
      </p>
    );
  }

  const send = (verdict: 'approve' | 'request-changes', comment: string) => {
    setStep({ step: 'sending', verdict, comment });
    const sent =
      verdict === 'approve'
        ? api.approve(feature.name, subject)
        : api.requestChanges(feature.name, comment);
    sent.then(
      (answer) => {
        if (!answer.ok) {
          setStep({ step: 'refused', reason: answer.reason, comment });
          return;
        }
        setStep({
          step: 'recorded',
          message: `Recorded in ${answer.recordedIn}${answer.as === undefined ? '' : `, under the name ${answer.as}`}.`,
        });
        refreshNow();
      },
      (error: unknown) => setStep({ step: 'refused', reason: messageOf(error), comment }),
    );
  };

  const busy = step.step === 'sending';
  const confirmation =
    step.step === 'confirm' || step.step === 'sending'
      ? {
          title:
            step.verdict === 'approve' ? 'Confirm the approval' : 'Confirm the request for changes',
          question:
            step.verdict === 'approve'
              ? `Approve ${subject === 'spec' ? `version ${feature.spec?.version ?? ''} of the Spec` : 'the breakdown'} of ${feature.name}?`
              : `Send this request for changes on the Spec of ${feature.name}?`,
          verdict: step.verdict,
          comment: step.comment,
        }
      : undefined;

  return (
    <div role="group" aria-label={`Approve the ${name}`} className="approval-actions">
      {details}
      {step.step === 'refused' && (
        <p role="alert">The store refused, and nothing was recorded. {step.reason}</p>
      )}
      {(step.step === 'idle' || step.step === 'refused') && (
        <p>
          <button
            type="button"
            onClick={() => setStep({ step: 'confirm', verdict: 'approve', comment: '' })}
          >
            Approve
          </button>{' '}
          {subject === 'spec' && (
            <button
              type="button"
              onClick={() =>
                setStep({ step: 'comment', comment: step.step === 'refused' ? step.comment : '' })
              }
            >
              Request changes
            </button>
          )}
        </p>
      )}
      {step.step === 'comment' && (
        <div>
          <label>
            Comment
            <textarea
              value={step.comment}
              onChange={(event) => setStep({ step: 'comment', comment: event.target.value })}
            />
          </label>
          {step.comment.trim() === '' && <p>A request for changes needs a comment.</p>}
          <button
            type="button"
            disabled={step.comment.trim() === ''}
            onClick={() =>
              setStep({ step: 'confirm', verdict: 'request-changes', comment: step.comment })
            }
          >
            Review the request
          </button>{' '}
          <button type="button" onClick={() => setStep({ step: 'idle' })}>
            Cancel
          </button>
        </div>
      )}
      {confirmation !== undefined && (
        <div role="group" aria-label={confirmation.title}>
          <p>{confirmation.question}</p>
          {confirmation.verdict === 'request-changes' && (
            <blockquote>{confirmation.comment}</blockquote>
          )}
          <p>
            It will be recorded in {plan.recordedIn}, under the name {plan.as}.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => send(confirmation.verdict, confirmation.comment)}
          >
            {confirmation.title}
          </button>{' '}
          <button type="button" disabled={busy} onClick={() => setStep({ step: 'idle' })}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
