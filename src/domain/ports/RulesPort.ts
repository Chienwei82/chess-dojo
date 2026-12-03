import type { GameSnapshot, MoveInput, MoveRecord, Square } from '../chess';

export interface RulesPort {
  reset(fen?: string): GameSnapshot;
  getSnapshot(): GameSnapshot;
  getLegalMoves(from?: Square): MoveRecord[];
  playMove(move: MoveInput): MoveRecord;
  undo(): MoveRecord | null;
}
