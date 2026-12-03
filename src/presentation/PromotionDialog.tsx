import type { PromotionPiece } from '../domain/chess';

interface PromotionDialogProps {
  onSelect: (piece: PromotionPiece) => void;
  onCancel: () => void;
}

const PIECES: { id: PromotionPiece; label: string; symbol: string }[] = [
  { id: 'q', label: 'Dama', symbol: '♕' },
  { id: 'r', label: 'Torre', symbol: '♖' },
  { id: 'b', label: 'Alfil', symbol: '♗' },
  { id: 'n', label: 'Caballo', symbol: '♘' },
];

export function PromotionDialog({ onSelect, onCancel }: PromotionDialogProps) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <section
        className="promotion-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-title"
      >
        <h2 id="promotion-title">Elige la promoción</h2>
        <div className="promotion-options">
          {PIECES.map((piece) => (
            <button
              key={piece.id}
              type="button"
              onClick={() => onSelect(piece.id)}
              autoFocus={piece.id === 'q'}
            >
              <span aria-hidden="true">{piece.symbol}</span>
              {piece.label}
            </button>
          ))}
        </div>
        <button className="button-secondary" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </section>
    </div>
  );
}
