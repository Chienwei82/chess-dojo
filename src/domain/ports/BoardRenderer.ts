import type { GameSnapshot, MoveRecord, Square } from '../chess';
import type { Mood } from '../llm';
import type { RenderQuality } from './StoragePort';

export interface BoardRenderState {
  game: GameSnapshot;
  selectedSquare: Square | null;
  legalMoves: MoveRecord[];
}

export interface RenderPreferences {
  studyMode: boolean;
  reducedMotion: boolean;
}

export interface BoardArrow {
  from: Square;
  to: Square;
}

export interface BoardRenderer {
  update(state: BoardRenderState): void;
  setQuality(quality: RenderQuality): void;
  setPreferences(preferences: RenderPreferences): void;
  setMood(mood: Mood): void;
  setView(view: 'orbit' | 'top'): void;
  /** Flecha de mejor jugada; `null` la oculta. */
  setArrow(arrow: BoardArrow | null): void;
  /**
   * `instant` desactiva las animaciones de transición: se usa al navegar la revisión, donde los
   * saltos de posición no son jugadas consecutivas.
   */
  setSyncMode(mode: 'animated' | 'instant'): void;
  skipAnimation(): void;
  dispose(): void;
}
