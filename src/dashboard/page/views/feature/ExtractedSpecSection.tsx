import type { Feature } from '../../../../core/index.js';
import { indexBy } from '../../helpers.js';

/** For an extracted Spec: what it was extracted from, and the User stories that wait for a Question. */
export function ExtractedSpecSection({ feature }: { feature: Feature }) {
  const source = feature.specSource;
  if (source?.origin !== 'extracted') return null;
  const questionOf = indexBy(feature.questions);
  const waiting = feature.userStories.flatMap((story) => {
    const open = (story.openQuestions ?? []).filter((id) => questionOf.get(id)?.open === true);
    return open.length === 0 ? [] : [{ story, open }];
  });
  return (
    <>
      <div role="group" aria-label="Extracted from" className="extracted-from">
        <p>Extracted from:</p>
        <ul>
          {source.repositories.map((repository) => (
            <li key={repository.name}>
              {repository.name}@{repository.commit}
              {repository.paths.length > 0 && ` (${repository.paths.join(', ')})`}
            </li>
          ))}
          {source.documents.map((document) => (
            <li key={document}>{document}</li>
          ))}
        </ul>
      </div>
      {waiting.length === 0 ? (
        <p>No User story waits for a Question.</p>
      ) : (
        <ul aria-label="User stories that wait for a Question">
          {waiting.map(({ story, open }) => (
            <li key={story.id}>
              {story.id} waits for{' '}
              {open.map((id, index) => (
                <span key={id}>
                  {index > 0 && ', '}
                  <a href={questionOf.get(id)?.link}>{id}</a>
                </span>
              ))}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
