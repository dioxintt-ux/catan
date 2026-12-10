import crypto from 'node:crypto';
import type { RngProvider } from '@catan/engine';

/**
 * Prefetches quantum random uint16 values from ANU QRNG in the background
 * so dice rolls are 0ms with zero network latency. Falls back to Node crypto.randomInt immediately.
 */
export class QuantumRng implements RngProvider {
  private pool: number[] = [];
  private fetching = false;

  constructor() {
    this.refill();
  }

  private refill(): void {
    if (this.fetching || this.pool.length >= 64) return;
    this.fetching = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    fetch('https://qrng.anu.edu.au/API/jsonI.php?length=128&type=uint16', {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (
          data &&
          typeof data === 'object' &&
          'data' in data &&
          Array.isArray((data as { data: unknown }).data)
        ) {
          const nums = (data as { data: number[] }).data.filter((n) => typeof n === 'number');
          this.pool.push(...nums);
        }
      })
      .catch(() => {
        // Silent fallback to crypto.randomInt
      })
      .finally(() => {
        clearTimeout(timer);
        this.fetching = false;
      });
  }

  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    if (this.pool.length < 32) this.refill();

    if (this.pool.length > 0) {
      const limit = Math.floor(65536 / maxExclusive) * maxExclusive;
      while (this.pool.length > 0) {
        const val = this.pool.pop()!;
        if (val < limit) return val % maxExclusive;
      }
    }
    return crypto.randomInt(0, maxExclusive);
  }
}

export const nodeCryptoRng: RngProvider = {
  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return crypto.randomInt(0, maxExclusive);
  },
};
