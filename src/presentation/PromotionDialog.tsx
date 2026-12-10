import type { PromotionPiece } from '../domain/chess';
import type { Translator } from '../i18n';
import { ModalDialog } from './ModalDialog';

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
  return (
    <ModalDialog
      titleId="promotion-title"
      className="promotion-dialog"
      initialFocus="[data-autofocus='true']"
      onClose={onCancel}
    >
      <h2 id="promotion-title">{t('promotionTitle')}</h2>
      <div className="promotion-options">
        {PIECES.map((piece) => (
          <button
            key={piece.id}
            type="button"
            onClick={() => onSelect(piece.id)}
            data-autofocus={piece.id === 'q' ? 'true' : 'false'}
          >
            <span aria-hidden="true">{piece.symbol}</span>
            {t(piece.label)}
          </button>
        ))}
      </div>
      <button className="button-secondary" type="button" onClick={onCancel}>
        {t('cancel')}
      </button>
    </ModalDialog>
  );
}
