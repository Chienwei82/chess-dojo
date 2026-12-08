import { localizedSan } from '../application/turnContract';
import type { MoveRecord } from '../domain/chess';
import type { EvaluationBar } from '../domain/evaluation';
import type { Hint, HintStage, HintTheme } from '../domain/hints';
import type { AiSettings } from '../domain/llm';
import type { MessageKey, Translator } from '../i18n';

const ideaKeys: Record<HintTheme, MessageKey> = {
  mate: 'ideaMate',
  check: 'ideaCheck',
  promotion: 'ideaPromotion',
  capture: 'ideaCapture',
  castle: 'ideaCastle',
  defense: 'ideaDefense',
  quiet: 'ideaQuiet',
};

interface HintPanelProps {
  bar: EvaluationBar | null;
  hint: Hint | null;
  stages: HintStage[];
  bestMove: MoveRecord | null;
  showBar: boolean;
  showArrow: boolean;
  disabled: boolean;
  settings: AiSettings;
  onRequestHint: () => void;
  onClearHint: () => void;
  t: Translator;
}

function hintText(hint: Hint, settings: AiSettings, t: Translator): string {
  const idea = t(ideaKeys[hint.theme]);
  if (hint.stage === 'idea') return t('hintIdea', { idea });
  if (hint.stage === 'piece') return t('hintPiece', { square: hint.from, idea });
  return t('hintMove', { san: localizedSan(hint.move, settings.notation), idea });
}

export function HintPanel({
  bar,
  hint,
  stages,
  bestMove,
  showBar,
  showArrow,
  disabled,
  settings,
  onRequestHint,
  onClearHint,
  t,
}: HintPanelProps) {
  const stageIndex = hint ? stages.indexOf(hint.stage) + 1 : 0;
  const exhausted = stages.length > 0 && stageIndex >= stages.length && hint !== null;

  return (
    <section className="panel-section hint-section" aria-label={t('hint')}>
      <div className="section-heading compact">
        <h2>{t('hint')}</h2>
        {stages.length > 0 && (
          <span>{t('hintStage', { current: Math.max(stageIndex, 0), total: stages.length })}</span>
        )}
      </div>

      {showBar && (
        <div
          className="evaluation-bar"
          role="img"
          aria-label={bar ? t('evaluationLabel', { label: bar.label }) : t('evaluation')}
        >
          <div
            className="evaluation-fill"
            style={{ width: bar ? `${Math.round(bar.whiteShare * 100)}%` : '50%' }}
          />
          <span className="evaluation-label">{bar ? bar.label : '–'}</span>
        </div>
      )}

      {stages.length === 0 ? (
        <small>{t('hintDisabled')}</small>
      ) : (
        <div className="hint-actions">
          <button
            className="button-secondary"
            type="button"
            disabled={disabled}
            onClick={hint && exhausted ? onClearHint : onRequestHint}
          >
            {hint && exhausted ? t('hintClear') : t('hint')}
          </button>
        </div>
      )}

      {hint && <p className="hint-text">{hintText(hint, settings, t)}</p>}
      {showArrow && bestMove && !hint && (
        <small>
          {t('arrowLabel')}: {localizedSan(bestMove, settings.notation)}
        </small>
      )}
    </section>
  );
}
