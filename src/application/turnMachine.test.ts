import { describe, expect, it } from 'vitest';
import { initialTurnState, turnReducer } from './turnMachine';

describe('máquina de estados del turno', () => {
  it('recorre el turno completo hasta idle', () => {
    let state = turnReducer(initialTurnState, { type: 'SELECT', square: 'e2' });
    expect(state).toEqual({ phase: 'userMoving', selectedSquare: 'e2' });
    state = turnReducer(state, { type: 'USER_MOVE_COMMITTED' });
    expect(state.phase).toBe('analyzing');
    state = turnReducer(state, { type: 'ANALYSIS_READY' });
    expect(state.phase).toBe('opponentThinking');
    state = turnReducer(state, { type: 'OPPONENT_MOVE_READY' });
    expect(state.phase).toBe('animating');
    state = turnReducer(state, { type: 'ANIMATION_FINISHED', gameOver: false });
    expect(state).toEqual(initialTurnState);
  });

  it('termina en gameOver y permite reiniciar desde cualquier fase', () => {
    const analyzing = turnReducer(
      { phase: 'userMoving', selectedSquare: 'e2' },
      { type: 'USER_MOVE_COMMITTED' },
    );
    expect(turnReducer(analyzing, { type: 'GAME_OVER' }).phase).toBe('gameOver');
    expect(turnReducer(analyzing, { type: 'RESET' })).toEqual(initialTurnState);
  });

  it('ignora transiciones fuera de secuencia', () => {
    expect(turnReducer(initialTurnState, { type: 'ANALYSIS_READY' })).toBe(initialTurnState);
    expect(turnReducer(initialTurnState, { type: 'ANIMATION_FINISHED', gameOver: true })).toBe(
      initialTurnState,
    );
  });
});
