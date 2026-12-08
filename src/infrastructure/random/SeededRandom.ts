import type { Random } from '../../domain/ports/Random';

/**
 * RNG determinista (mulberry32). La semilla se inyecta desde el composition root y
 * las pruebas fijan una semilla concreta para reproducir la misma música.
 */
export class SeededRandom implements Random {
  private state: number;

  constructor(seed: number) {
    this.state = Math.floor(seed) >>> 0 || 0x9e3779b9;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  }
}
