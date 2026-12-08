import type { GameSnapshot, MoveInput, MoveRecord, Square } from '../chess';

export interface RulesPort {
  reset(fen?: string): GameSnapshot;
  getSnapshot(): GameSnapshot;
  getLegalMoves(from?: Square): MoveRecord[];
  playMove(move: MoveInput): MoveRecord;
  undo(): MoveRecord | null;
  /**
   * Snapshot de una posición reconstruida sin tocar el estado actual. Se usa para navegar la
   * revisión y para evaluar la jugada que consulta el usuario en el chat.
   */
  replay(startFen: string | null, moves: readonly MoveInput[]): GameSnapshot;
}
