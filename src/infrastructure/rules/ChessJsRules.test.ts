import { describe, expect, it } from 'vitest';
import { ChessJsRules, localizeSan } from './ChessJsRules';

const play = (rules: ChessJsRules, from: string, to: string) => {
  rules.playMove({ from: from as never, to: to as never });
};

describe('ChessJsRules', () => {
  it('expone las 20 jugadas legales iniciales y actualiza FEN e historial', () => {
    const rules = new ChessJsRules();
    expect(rules.getLegalMoves()).toHaveLength(20);
    const move = rules.playMove({ from: 'e2', to: 'e4' });
    expect(move.uci).toBe('e2e4');
    expect(rules.getSnapshot().fen).toContain(' b ');
    expect(rules.getSnapshot().history).toHaveLength(1);
    expect(rules.undo()?.uci).toBe('e2e4');
    expect(rules.getSnapshot().history).toHaveLength(0);
  });

  it('rechaza jugadas ilegales sin alterar la posición', () => {
    const rules = new ChessJsRules();
    const fen = rules.getSnapshot().fen;
    expect(() => rules.playMove({ from: 'e2', to: 'e5' })).toThrow();
    expect(rules.getSnapshot().fen).toBe(fen);
  });

  it('detecta mate, jaque y final de partida', () => {
    const rules = new ChessJsRules();
    play(rules, 'f2', 'f3');
    play(rules, 'e7', 'e5');
    play(rules, 'g2', 'g4');
    const mate = rules.playMove({ from: 'd8', to: 'h4' });
    expect(mate.san).toBe('Qh4#');
    expect(mate.localizedSan).toBe('Dh4#');
    expect(rules.getSnapshot().status).toBe('checkmate');
    expect(rules.getSnapshot().isGameOver).toBe(true);
    expect(rules.getSnapshot().pgn).toContain('Qh4#');
  });

  it('detecta repetición triple y conserva la capacidad de deshacer', () => {
    const rules = new ChessJsRules();
    for (let index = 0; index < 2; index += 1) {
      play(rules, 'g1', 'f3');
      play(rules, 'g8', 'f6');
      play(rules, 'f3', 'g1');
      play(rules, 'f6', 'g8');
    }
    expect(rules.getSnapshot().status).toBe('draw-repetition');
    expect(rules.undo()).not.toBeNull();
    expect(rules.getSnapshot().isGameOver).toBe(false);
  });

  it('soporta promoción y localiza la notación española', () => {
    const rules = new ChessJsRules('8/P7/8/8/8/8/7p/4K2k w - - 0 1');
    const move = rules.playMove({ from: 'a7', to: 'a8', promotion: 'q' });
    expect(move.uci).toBe('a7a8q');
    expect(localizeSan('Nbd2 Rae1 Bxc6+ Kf2')).toBe('Cbd2 Tae1 Axc6+ Rf2');
  });
});
