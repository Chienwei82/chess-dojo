import type { GameSnapshot, MoveRecord, Square } from '../chess';
import type { RenderQuality } from './StoragePort';

export interface BoardRenderState {
  game: GameSnapshot;
  selectedSquare: Square | null;
  legalMoves: MoveRecord[];
}

export interface BoardRenderer {
  update(state: BoardRenderState): void;
  setQuality(quality: RenderQuality): void;
  setView(view: 'orbit' | 'top'): void;
  dispose(): void;
}
