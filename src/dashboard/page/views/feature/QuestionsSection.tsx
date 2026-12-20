import type { Feature } from '../../../../core/index.js';

/** The Questions of the Feature: open or answered, the answer, the person asked, a link. */
export function QuestionsSection({ feature }: { feature: Feature }) {
  if (feature.questions.length === 0) return <p>No Questions.</p>;
  return (
    <ul aria-label="Questions">
      {feature.questions.map((question) => (
        <li key={question.id}>
          {question.id} {question.open ? 'open' : 'answered'}, asked of{' '}
          {question.assignee ?? 'nobody'}
          {!question.open && question.answer !== undefined && <p>Answer: {question.answer}</p>}
          <p>
            <a href={question.link}>Open {question.id}</a>
          </p>
        </li>
      ))}
    </ul>
  );
}
