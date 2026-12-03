import type { Random } from '../../domain/ports/Random';

export class MathRandom implements Random {
  next(): number {
    return Math.random();
  }
}
