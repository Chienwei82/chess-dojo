import { describe, expect, it } from 'vitest';
import { ChessJsRules } from '../infrastructure/rules/ChessJsRules';
import type { MoveInput } from './chess';
import { planMoveAnimation, threatenedSquares } from './animation';

function animatedMove(rules: ChessJsRules, input: MoveInput) {
  const before = rules.getSnapshot();
  rules.playMove(input);
  const after = rules.getSnapshot();
  const plan = planMoveAnimation(before, after);
  if (!plan) throw new Error('Se esperaba un plan de animación');
  return plan;
}

describe('planMoveAnimation', () => {
  it('conserva la identidad y deriva captura, amenaza y duración corta', () => {
    const rules = new ChessJsRules('4k3/8/2n5/3p4/4P3/8/8/4K3 w - - 0 1');
    const plan = animatedMove(rules, { from: 'e4', to: 'd5' });
    expect(plan).toMatchObject({
      id: '1:e4d5',
      capture: { square: 'd5', piece: { type: 'p', color: 'b' } },
      enPassant: false,
      castling: false,
    });
    expect(plan.durationMs).toBeLessThan(1_000);
    expect(plan.threatened).toContain('c6');
  });

  it('detecta la casilla real de una captura al paso', () => {
    const rules = new ChessJsRules();
    for (const [from, to] of [
      ['e2', 'e4'],
      ['a7', 'a6'],
      ['e4', 'e5'],
      ['d7', 'd5'],
    ] as const) {
      rules.playMove({ from, to });
    }
    const plan = animatedMove(rules, { from: 'e5', to: 'd6' });
    expect(plan.enPassant).toBe(true);
    expect(plan.capture?.square).toBe('d5');
  });

  it('planifica las dos piezas del enroque y la promoción', () => {
    const castle = new ChessJsRules('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(animatedMove(castle, { from: 'e1', to: 'g1' }).rook).toEqual({
      from: 'h1',
      to: 'f1',
    });

    const promotion = new ChessJsRules('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    const plan = animatedMove(promotion, { from: 'a7', to: 'a8', promotion: 'q' });
    expect(plan.promotion).toBe(true);
    expect(plan.durationMs).toBeLessThan(1_000);
  });

  it('distingue jaque y mate; el mate es largo pero saltable', () => {
    const rules = new ChessJsRules();
    for (const [from, to] of [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
    ] as const) {
      rules.playMove({ from, to });
    }
    const plan = animatedMove(rules, { from: 'd8', to: 'h4' });
    expect(plan).toMatchObject({ check: true, checkmate: true, checkedKing: 'e1' });
    expect(plan.durationMs).toBe(1_250);
  });

  it('no interpreta una actualización sin una única jugada como animación', () => {
    const rules = new ChessJsRules();
    const before = rules.getSnapshot();
    expect(planMoveAnimation(before, before)).toBeNull();
    expect(threatenedSquares(before.board, 'w')).toEqual([]);
  });
});
