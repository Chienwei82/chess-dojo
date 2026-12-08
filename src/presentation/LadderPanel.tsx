import type { LadderSummary } from '../application/GameSession';
import type { LadderProgress, TrainingMode } from '../domain/ladder';
import { winRate } from '../domain/ladder';
import type { Translator } from '../i18n';

interface LadderPanelProps {
  mode: TrainingMode;
  progress: LadderProgress;
  lastResult: LadderSummary | null;
  onMode: (mode: TrainingMode) => void;
  t: Translator;
}

export function LadderPanel({ mode, progress, lastResult, onMode, t }: LadderPanelProps) {
  const played = progress.records.filter((record) => record.played > 0);
  return (
    <section className="panel-section ladder-section" aria-label={t('ladderTitle')}>
      <div className="section-heading compact">
        <h2>{t('ladderTitle')}</h2>
        <span>{t('ladderCurrent', { level: progress.currentLevel })}</span>
      </div>
      <div className="segmented" role="group" aria-label={t('mode')}>
        <button
          type="button"
          className={mode === 'manual' ? 'active' : ''}
          aria-pressed={mode === 'manual'}
          onClick={() => onMode('manual')}
        >
          {t('modeManual')}
        </button>
        <button
          type="button"
          className={mode === 'ladder' ? 'active' : ''}
          aria-pressed={mode === 'ladder'}
          onClick={() => onMode('ladder')}
        >
          {t('modeLadder')}
        </button>
      </div>
      <small>{t('ladderHint')}</small>

      {lastResult && (
        <p className="notice" role="status">
          {lastResult.outcome === 'win'
            ? t('ladderPromoted', { level: lastResult.nextLevel })
            : lastResult.outcome === 'loss'
              ? t('ladderDemoted', { level: lastResult.nextLevel })
              : t('ladderKept', { level: lastResult.nextLevel })}
        </p>
      )}

      {played.length === 0 ? (
        <p className="empty-state">{t('ladderEmpty')}</p>
      ) : (
        <>
          <h3>{t('ladderStats')}</h3>
          <table className="ladder-table">
            <thead>
              <tr>
                <th scope="col">{t('opponent')}</th>
                <th scope="col">{t('ladderStats')}</th>
                <th scope="col">%</th>
              </tr>
            </thead>
            <tbody>
              {played.map((record) => (
                <tr key={record.levelId}>
                  <th scope="row">{record.levelId}</th>
                  <td>
                    {t('ladderRecord', {
                      played: record.played,
                      wins: record.wins,
                      losses: record.losses,
                      draws: record.draws,
                    })}
                  </td>
                  <td>{t('ladderWinRate', { rate: winRate(record).toFixed(0) })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
