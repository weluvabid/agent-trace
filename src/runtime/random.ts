export interface RandomSource {
  next(): number;
}

export class SeededRandom implements RandomSource {
  private state: number;

  constructor(seed: number) {
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
      throw new RangeError('Seed must be an unsigned 32-bit integer.');
    }

    this.state = seed >>> 0 || 0x6d2b79f5;
  }

  next(): number {
    let value = (this.state += 0x6d2b79f5);

    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    this.state = value >>> 0;

    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  }

  bernoulli(probability: number): boolean {
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
      throw new RangeError('Probability must be between 0 and 1.');
    }

    return this.next() < probability;
  }

  normal(): number {
    const first = Math.max(Number.EPSILON, this.next());
    const second = this.next();

    return Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second);
  }

  logNormal(median: number, sigma: number): number {
    if (!Number.isFinite(median) || median <= 0 || !Number.isFinite(sigma) || sigma < 0) {
      throw new RangeError('Log-normal parameters are invalid.');
    }

    return Math.max(1, Math.round(median * Math.exp(sigma * this.normal())));
  }

  integer(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
      throw new RangeError('Integer range is invalid.');
    }

    return min + Math.floor(this.next() * (max - min + 1));
  }
}
