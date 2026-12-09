import { useEffect } from 'react';
import type { PromotionPiece } from '../domain/chess';
import type { Translator } from '../i18n';

interface PromotionDialogProps {
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
  t: Translator;
}

const PIECES: {
  id: PromotionPiece;
  label: 'queen' | 'rook' | 'bishop' | 'knight';
  symbol: string;
}[] = [
  { id: 'q', label: 'queen', symbol: '♕' },
  { id: 'r', label: 'rook', symbol: '♖' },
  { id: 'b', label: 'bishop', symbol: '♗' },
  { id: 'n', label: 'knight', symbol: '♘' },
];

export function PromotionDialog({ onSelect, onCancel, t }: PromotionDialogProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="promotion-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-title"
      >
        <h2 id="promotion-title">{t('promotionTitle')}</h2>
        <div className="promotion-options">
          {PIECES.map((piece) => (
            <button
              key={piece.id}
              type="button"
              onClick={() => onSelect(piece.id)}
              autoFocus={piece.id === 'q'}
            >
              <span aria-hidden="true">{piece.symbol}</span>
              {t(piece.label)}
            </button>
          ))}
        </div>
        <button className="button-secondary" type="button" onClick={onCancel}>
          {t('cancel')}
        </button>
      </section>
    </div>
  );
}
