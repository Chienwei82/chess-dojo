import { useEffect, useRef } from 'react';
import type { MoveRecord } from '../domain/chess';
import type { Translator } from '../i18n';

export interface HistoryRow {
  number: number;
  white: MoveRecord | null;
  black: MoveRecord | null;
}

interface HistoryPanelProps {
  rows: HistoryRow[];
  historyLength: number;
  displaySan: (move: MoveRecord) => string;
  t: Translator;
}

export function HistoryPanel({ rows, historyLength, displaySan, t }: HistoryPanelProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const previousLength = useRef(historyLength);
  const lastRow = rows.at(-1);
  const lastMove = lastRow?.black ?? lastRow?.white ?? null;

  useEffect(() => {
    if (
      historyLength > previousLength.current &&
      detailsRef.current?.open &&
      detailsRef.current.offsetParent !== null
    ) {
      endRef.current?.scrollIntoView({ block: 'nearest' });
    }
    previousLength.current = historyLength;
  }, [historyLength]);

  return (
    <details className="panel-disclosure history-section" ref={detailsRef}>
      <summary>
        <span className="disclosure-title">{t('moves')}</span>
        <span className="disclosure-meta">
          {t('plies', { count: historyLength })}
          {lastMove ? ` · ${displaySan(lastMove)}` : ''}
        </span>
      </summary>
      {rows.length === 0 ? (
        <p className="empty-state">{t('emptyGame')}</p>
      ) : (
        <ol className="move-list">
          {rows.map((row) => (
            <li key={row.number}>
              <span className="move-number">{row.number}.</span>
              <span>{row.white ? displaySan(row.white) : ''}</span>
              <span>{row.black ? displaySan(row.black) : ''}</span>
            </li>
          ))}
        </ol>
      )}
      <div ref={endRef} />
    </details>
  );
}
