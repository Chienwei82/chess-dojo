import type { CandidatePolicy, LevelDefinition } from './levels';
import type { EngineCandidate, Score } from './ports/EnginePort';
import type { Random } from './ports/Random';

export function scoreInCentipawns(score: Score): number {
  if (score.type === 'cp') return score.value;
  const sign = score.value >= 0 ? 1 : -1;
  return sign * (100_000 - Math.min(10_000, Math.abs(score.value) * 100));
}

export function filterCandidates(
  candidates: EngineCandidate[],
  policy: CandidatePolicy,
): EngineCandidate[] {
  const ordered = [...candidates].sort((a, b) => a.multiPv - b.multiPv);
  const best = ordered[0];
  if (!best) return [];

  const bestScore = scoreInCentipawns(best.score);
  return ordered
    .filter((candidate) => bestScore - scoreInCentipawns(candidate.score) <= policy.evalWindowCp)
    .slice(0, policy.count);
}

function randomIndex(length: number, random: Random): number {
  return Math.min(length - 1, Math.floor(random.next() * length));
}

export function buildOpponentCandidates(
  candidates: EngineCandidate[],
  level: LevelDefinition,
  random: Random,
): EngineCandidate[] {
  const filtered = filterCandidates(candidates, level.candidates);
  const best = filtered[0];
  if (!best) return [];
  const pool = [...filtered];
  if (random.next() < level.blunderProbability) {
    const bestScore = scoreInCentipawns(best.score);
    const maximumLoss = level.candidates.evalWindowCp * 2 + 100;
    const intentionalErrors = candidates.filter((candidate) => {
      const loss = bestScore - scoreInCentipawns(candidate.score);
      return (
        loss > level.candidates.evalWindowCp &&
        loss <= maximumLoss &&
        !pool.some((item) => item.move === candidate.move)
      );
    });
    const intentionalError = intentionalErrors[randomIndex(intentionalErrors.length, random)];
    if (intentionalError) pool.push(intentionalError);
  }
  return pool;
}

export function chooseOpponentCandidate(
  candidates: EngineCandidate[],
  level: LevelDefinition,
  random: Random,
): EngineCandidate | null {
  const filtered = filterCandidates(candidates, level.candidates);
  const best = filtered[0];
  if (!best) return null;

  if (random.next() < level.blunderProbability) {
    const bestScore = scoreInCentipawns(best.score);
    const maximumLoss = level.candidates.evalWindowCp * 2 + 100;
    const intentionalErrors = candidates.filter((candidate) => {
      const loss = bestScore - scoreInCentipawns(candidate.score);
      return loss > level.candidates.evalWindowCp && loss <= maximumLoss;
    });

    if (intentionalErrors.length > 0) {
      return intentionalErrors[randomIndex(intentionalErrors.length, random)] ?? best;
    }
  }

  return filtered[randomIndex(filtered.length, random)] ?? best;
}
