import type { ViewProps } from '../address.js';
import { WithFeatureList } from '../FeatureList.js';
import { CoverageSection } from './feature/CoverageSection.js';
import { BreakdownApproval } from './feature/BreakdownApproval.js';
import { DriftSection } from './feature/DriftSection.js';
import { ExtractedSpecSection } from './feature/ExtractedSpecSection.js';
import { FeatureHead } from './feature/FeatureHead.js';
import { QuestionsSection } from './feature/QuestionsSection.js';
import { SpecApproval } from './feature/SpecApproval.js';
import { SpecDocument } from './feature/SpecDocument.js';
import { SpecSection } from './feature/SpecSection.js';
import { TicketsSection } from './feature/TicketsSection.js';
import { UserStoriesSection } from './feature/UserStoriesSection.js';

/**
 * The page of one Feature, made of sections. A later Ticket adds a section here (reading the Spec,
 * approving, coverage, drift, extracted Spec) and keeps the others as they are. Each section takes
 * the `Feature` of the snapshot and draws one `<section>` of its own.
 */
export function FeaturePage({ answer, params, addressOf, api, refreshNow }: ViewProps) {
  const { snapshot } = answer;
  const feature = [...snapshot.features, ...snapshot.droppedFeatures].find(
    ({ name }) => name === params.name,
  );
  return (
    <WithFeatureList answer={answer} addressOf={addressOf} current={params.name}>
      {feature === undefined ? (
        <section aria-label="Feature">
          <p role="alert">
            The project has no Feature named {params.name}.{' '}
            <a href={addressOf('board')}>Open the Features.</a>
          </p>
        </section>
      ) : (
        <section aria-label={`Feature ${feature.name}`}>
          <h2>{feature.name}</h2>
          <p>{feature.title}</p>
          <FeatureHead feature={feature} addressOf={addressOf} />
          <h3>Spec</h3>
          <SpecSection feature={feature} />
          <SpecApproval feature={feature} answer={answer} api={api} refreshNow={refreshNow} />
          <BreakdownApproval feature={feature} answer={answer} api={api} refreshNow={refreshNow} />
          <SpecDocument name={feature.name} api={api} />
          <ExtractedSpecSection feature={feature} />
          <h3>User stories</h3>
          <UserStoriesSection feature={feature} />
          <h3>Questions</h3>
          <QuestionsSection feature={feature} />
          <h3>Tickets</h3>
          <TicketsSection feature={feature} />
          <CoverageSection feature={feature} />
          <DriftSection feature={feature} driftSetUp={answer.driftSetUp} />
        </section>
      )}
    </WithFeatureList>
  );
}
