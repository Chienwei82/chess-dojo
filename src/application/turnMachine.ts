import type { Square } from '../domain/chess';

export type TurnPhase =
  'idle' | 'userMoving' | 'analyzing' | 'opponentThinking' | 'animating' | 'gameOver';

export interface TurnState {
  phase: TurnPhase;
  selectedSquare: Square | null;
}

export type TurnEvent =
  | { type: 'SELECT'; square: Square }
  | { type: 'CANCEL_SELECTION' }
  | { type: 'USER_MOVE_COMMITTED' }
  | { type: 'ANALYSIS_READY' }
  | { type: 'OPPONENT_MOVE_READY' }
  | { type: 'ANIMATION_FINISHED'; gameOver: boolean }
  | { type: 'GAME_OVER' }
  | { type: 'RESET' };

export const initialTurnState: TurnState = { phase: 'idle', selectedSquare: null };

export function turnReducer(state: TurnState, event: TurnEvent): TurnState {
  if (event.type === 'RESET') return initialTurnState;
  if (event.type === 'GAME_OVER') return { phase: 'gameOver', selectedSquare: null };

  switch (event.type) {
    case 'SELECT':
      if (state.phase !== 'idle' && state.phase !== 'userMoving') return state;
      return { phase: 'userMoving', selectedSquare: event.square };
    case 'CANCEL_SELECTION':
      return state.phase === 'userMoving' ? initialTurnState : state;
    case 'USER_MOVE_COMMITTED':
      return state.phase === 'userMoving' ? { phase: 'analyzing', selectedSquare: null } : state;
    case 'ANALYSIS_READY':
      return state.phase === 'analyzing'
        ? { phase: 'opponentThinking', selectedSquare: null }
        : state;
    case 'OPPONENT_MOVE_READY':
      return state.phase === 'opponentThinking'
        ? { phase: 'animating', selectedSquare: null }
        : state;
    case 'ANIMATION_FINISHED':
      return state.phase === 'animating'
        ? { phase: event.gameOver ? 'gameOver' : 'idle', selectedSquare: null }
        : state;
  }
}
