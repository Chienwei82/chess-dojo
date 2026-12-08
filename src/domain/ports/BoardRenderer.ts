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

export interface BoardRenderer {
  update(state: BoardRenderState): void;
  setQuality(quality: RenderQuality): void;
  setPreferences(preferences: RenderPreferences): void;
  setMood(mood: Mood): void;
  setView(view: 'orbit' | 'top'): void;
  skipAnimation(): void;
  dispose(): void;
}
