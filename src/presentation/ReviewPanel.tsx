import type { ReviewState } from '../application/GameReviewer';
import { localizedSan } from '../application/turnContract';
import type { AiSettings } from '../domain/llm';
import type { Translator, MessageKey } from '../i18n';
import { issueText } from '../i18n';

const classificationKeys = {
  best: 'classBest',
  good: 'classGood',
  inaccuracy: 'classInaccuracy',
  mistake: 'classMistake',
  blunder: 'classBlunder',
} as const satisfies Record<string, MessageKey>;

interface ReviewPanelProps {
  state: ReviewState;
  hasFinishedGame: boolean;
  totalPlies: number;
  cursor: number | null;
  settings: AiSettings;
  onStart: () => void;
  onCancel: () => void;
  onNavigate: (ply: number) => void;
  onExit: () => void;
  t: Translator;
}

export function ReviewPanel({
  state,
  hasFinishedGame,
  totalPlies,
  cursor,
  settings,
  onStart,
  onCancel,
  onNavigate,
  onExit,
  t,
}: ReviewPanelProps) {
  const review = state.review;
  const reviewing = state.status === 'running';
  const position = cursor ?? totalPlies;

  return (
    <section className="panel-section review-section" aria-label={t('reviewTitle')}>
      <div className="section-heading compact">
        <h2>{t('reviewTitle')}</h2>
        {review && <span>{t('reviewAccuracy', { accuracy: review.accuracy.toFixed(1) })}</span>}
      </div>

      {!review && (
        <div className="hint-actions">
          <button
            className="button-secondary"
            type="button"
            disabled={!hasFinishedGame || reviewing}
            onClick={reviewing ? onCancel : onStart}
          >
            {reviewing
              ? t('reviewRunning', { analysed: state.analysed, total: state.total })
              : t('reviewStart')}
          </button>
        </div>
      )}
      {!hasFinishedGame && !review && <small>{t('reviewNoMoves')}</small>}

      {review && (
        <div className="review-body">
          <div
            className="review-navigation"
            role="group"
            aria-label={t('reviewPosition', { ply: position, total: totalPlies })}
          >
            <button
              type="button"
              className="button-secondary"
              onClick={() => onNavigate(0)}
              aria-label={t('reviewPrevious')}
            >
              ⏮
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => onNavigate(Math.max(0, position - 1))}
            >
              {t('reviewPrevious')}
            </button>
            <span className="review-position">
              {t('reviewPosition', { ply: position, total: totalPlies })}
            </span>
            <button
              type="button"
              className="button-secondary"
              onClick={() => onNavigate(Math.min(totalPlies, position + 1))}
            >
              {t('reviewNext')}
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => onNavigate(totalPlies)}
              aria-label={t('reviewNext')}
            >
              ⏭
            </button>
          </div>

          <h3>{t('reviewCritical')}</h3>
          {review.critical.length === 0 ? (
            <p className="empty-state">{t('reviewNoCritical')}</p>
          ) : (
            <ul className="critical-list">
              {review.critical.map((moment) => (
                <li key={`${moment.ply}-${moment.move.uci}`}>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => onNavigate(moment.ply)}
                  >
                    <strong>
                      {Math.ceil(moment.ply / 2)}. {localizedSan(moment.move, settings.notation)}
                    </strong>
                    <span className={`classification ${moment.category}`}>
                      {t(classificationKeys[moment.category])} · {moment.lossPercentage.toFixed(1)}%
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3>{t('reviewSummary')}</h3>
          {review.summary ? (
            <p className="comment-bubble opponent-comment">{review.summary}</p>
          ) : (
            <p className="empty-state">{t('reviewNoSummary')}</p>
          )}

          <div className="hint-actions">
            <button type="button" className="button-secondary" onClick={onExit}>
              {t('reviewBackToGame')}
            </button>
          </div>
        </div>
      )}

      {state.issue && (
        <p className="inline-warning" role="status">
          {issueText(t, state.issue)}
        </p>
      )}
      {reviewing && (
        <button type="button" className="button-secondary" onClick={onCancel}>
          {t('cancel')}
        </button>
      )}
    </section>
  );
}
