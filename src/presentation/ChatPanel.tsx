import { useState } from 'react';
import type { ChatState } from '../application/CoachChat';
import { localizedSan } from '../application/turnContract';
import type { MoveRecord } from '../domain/chess';
import type { AiSettings } from '../domain/llm';
import type { Translator } from '../i18n';
import { issueText } from '../i18n';

interface ChatPanelProps {
  state: ChatState;
  legalMoves: MoveRecord[];
  settings: AiSettings;
  hasProvider: boolean;
  disabled: boolean;
  onAsk: (move: MoveRecord, question: string) => void;
  onCancel: () => void;
  t: Translator;
}

export function ChatPanel({
  state,
  legalMoves,
  settings,
  hasProvider,
  disabled,
  onAsk,
  onCancel,
  t,
}: ChatPanelProps) {
  const [selected, setSelected] = useState('');
  const [question, setQuestion] = useState('');
  const move = legalMoves.find((item) => item.uci === selected) ?? legalMoves[0];
  const san = move ? localizedSan(move, settings.notation) : '';
  const pending = state.messages.some((message) => message.streaming);

  return (
    <section className="panel-section chat-section" aria-label={t('chatTitle')}>
      <div className="section-heading compact">
        <h2>{t('chatTitle')}</h2>
        <span>{state.messages.length}</span>
      </div>
      <small>{t('chatIntro')}</small>
      {legalMoves.length === 0 ? (
        <p className="empty-state">{t('chatNoLegal')}</p>
      ) : (
        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (move) onAsk(move, question.trim() || t('chatPlaceholder', { san }));
          }}
        >
          <label htmlFor="chat-move">{t('chatSelectMove')}</label>
          <select
            id="chat-move"
            value={move?.uci ?? ''}
            onChange={(event) => setSelected(event.target.value)}
          >
            {legalMoves.map((item) => (
              <option key={item.uci} value={item.uci}>
                {localizedSan(item, settings.notation)}
              </option>
            ))}
          </select>
          <label htmlFor="chat-question">{t('chatQuestion')}</label>
          <input
            id="chat-question"
            value={question}
            placeholder={t('chatPlaceholder', { san })}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <div className="hint-actions">
            <button className="button-secondary" type="submit" disabled={disabled || pending}>
              {t('chatAsk')}
            </button>
            {pending && (
              <button className="button-secondary" type="button" onClick={onCancel}>
                {t('cancel')}
              </button>
            )}
          </div>
        </form>
      )}
      {!hasProvider && <small>{t('chatLocalOnly')}</small>}

      {state.messages.length === 0 ? (
        <p className="empty-state">{t('chatEmpty')}</p>
      ) : (
        <div className="comment-list" aria-live="polite">
          {state.messages.map((message) => (
            <article className="comment-turn" key={message.id}>
              <div className="move-caption">
                {localizedSan(message.move, settings.notation)} · {t('chatFacts')}
              </div>
              {message.assessment && (
                <small>
                  {t('chatLossMove', {
                    san: localizedSan(message.move, settings.notation),
                    loss: message.assessment.lossPercentage.toFixed(1),
                  })}
                </small>
              )}
              {message.bestMove && (
                <small>
                  {t('chatBestMove', { san: localizedSan(message.bestMove, settings.notation) })}
                </small>
              )}
              <div className="comment-bubble user-comment">{message.question}</div>
              <div className="comment-bubble opponent-comment">
                {message.answer || t('chatPending')}
              </div>
              {message.issue && (
                <p className="inline-warning" role="status">
                  {issueText(t, message.issue)}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
