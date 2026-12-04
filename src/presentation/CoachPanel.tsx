import type { CoachComment } from '../application/GameSession';
import { localizedSan } from '../application/turnContract';
import type { AiSettings, UsageTotals } from '../domain/llm';
import type { Translator } from '../i18n';
import { issueText } from '../i18n';

interface CoachPanelProps {
  comments: CoachComment[];
  usage: UsageTotals;
  settings: AiSettings;
  onRequestComment: (turnId: number) => void;
  t: Translator;
}

const classificationKeys = {
  best: 'classBest',
  good: 'classGood',
  inaccuracy: 'classInaccuracy',
  mistake: 'classMistake',
  blunder: 'classBlunder',
} as const;

export function CoachPanel({ comments, usage, settings, onRequestComment, t }: CoachPanelProps) {
  const latestId = comments.at(-1)?.id;
  return (
    <section className="panel-section coach-section" aria-label={t('coach')}>
      <div className="section-heading compact">
        <h2>{t('coach')}</h2>
        <span>{comments.length}</span>
      </div>
      <div className="usage-meter" aria-live="polite">
        <span>
          {t('tokenSummary', {
            total: usage.inputTokens + usage.outputTokens,
            input: usage.inputTokens,
            output: usage.outputTokens,
          })}
        </span>
        <strong>{t('estimatedCost', { cost: usage.estimatedCost.toFixed(6) })}</strong>
      </div>
      {comments.length === 0 ? (
        <p className="empty-state">{t('noComments')}</p>
      ) : (
        <div className="comment-list">
          {comments.map((comment) => (
            <article className="comment-turn" key={comment.id} data-mood={comment.mood}>
              <div className="move-caption">
                {Math.ceil(comment.ply / 2)}. {localizedSan(comment.userMove, settings.notation)}
                {comment.assessment && (
                  <span className={`classification ${comment.assessment.category}`}>
                    {t(classificationKeys[comment.assessment.category])}
                    {' · '}
                    {comment.assessment.lossPercentage.toFixed(1)}%
                  </span>
                )}
              </div>
              {comment.userMoveComment && (
                <div className="comment-bubble user-comment">{comment.userMoveComment}</div>
              )}
              {settings.coachFrequency === 'onDemand' &&
                comment.id === latestId &&
                !comment.userMoveComment && (
                  <button
                    className="button-secondary demand-button"
                    type="button"
                    onClick={() => onRequestComment(comment.id)}
                  >
                    {t('onDemand')}
                  </button>
                )}
              <div className="move-caption opponent-caption">
                {Math.ceil(comment.ply / 2)}…{' '}
                {localizedSan(comment.opponentMove, settings.notation)}
              </div>
              <div className="comment-bubble opponent-comment">
                {comment.explanation || t('localExplanation')}
              </div>
              {comment.issue && comment.source === 'fallback' && (
                <p className="inline-warning" role="status">
                  {t('fallbackWarning', { error: issueText(t, comment.issue) })}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
