import type { UciMove } from '../../domain/chess';
import type { EngineCandidate, Score } from '../../domain/ports/EnginePort';

function parseScore(tokens: string[]): Score | null {
  const scoreIndex = tokens.indexOf('score');
  const kind = tokens[scoreIndex + 1];
  const rawValue = tokens[scoreIndex + 2];
  if ((kind !== 'cp' && kind !== 'mate') || rawValue === undefined) return null;
  const value = Number.parseInt(rawValue, 10);
  return Number.isFinite(value) ? { type: kind, value } : null;
}

export function parseInfoLine(line: string): EngineCandidate | null {
  if (!line.startsWith('info ')) return null;
  const tokens = line.trim().split(/\s+/);
  const pvIndex = tokens.indexOf('pv');
  const firstMove = tokens[pvIndex + 1];
  const score = parseScore(tokens);
  if (pvIndex === -1 || !firstMove || !score) return null;

  const multiPv = Number.parseInt(tokens[tokens.indexOf('multipv') + 1] ?? '1', 10);
  const pv = tokens
    .slice(pvIndex + 1)
    .filter((token) => /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(token));

  if (pv.length === 0 || !/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(firstMove)) return null;
  return {
    move: firstMove as UciMove,
    multiPv: Number.isFinite(multiPv) && multiPv > 0 ? multiPv : 1,
    score,
    pv: pv as UciMove[],
  };
}

export function parseBestMove(line: string): UciMove | null {
  const match = /^bestmove\s+([a-h][1-8][a-h][1-8][nbrq]?)(?:\s|$)/.exec(line);
  return match?.[1] ? (match[1] as UciMove) : null;
}
