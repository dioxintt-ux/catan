import { DiceMode, DiceState } from './types.js';

export interface RngProvider {
  /** Returns an integer in [0, maxExclusive - 1] */
  nextInt(maxExclusive: number): number;
}

export const defaultCryptoRng: RngProvider = {
  nextInt(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      let val = 0;
      do {
        globalThis.crypto.getRandomValues(buf);
        val = buf[0];
      } while (val >= limit);
      return val % maxExclusive;
    }
    return Math.floor(Math.random() * maxExclusive);
  },
};

export function shuffleArray<T>(items: T[], rng: RngProvider = defaultCryptoRng): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createBalancedDeck(rng: RngProvider = defaultCryptoRng): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      pairs.push([d1, d2]);
    }
  }
  return shuffleArray(pairs, rng);
}

export function createInitialDiceState(mode: DiceMode, rng: RngProvider = defaultCryptoRng): DiceState {
  const histogram: Record<number, number> = {};
  for (let s = 2; s <= 12; s++) histogram[s] = 0;
  return {
    mode,
    lastRoll: null,
    deck: mode === 'balanced' ? createBalancedDeck(rng) : [],
    histogram,
    totalRolls: 0,
  };
}

export function rollDice(
  dice: DiceState,
  rng: RngProvider = defaultCryptoRng,
): { roll: [number, number]; nextDice: DiceState } {
  let roll: [number, number];
  let nextDeck = dice.deck;

  if (dice.mode === 'balanced') {
    // Reshuffle when 5 or fewer cards remain so players cannot card-count the end of deck
    const deck = nextDeck.length <= 5 ? createBalancedDeck(rng) : [...nextDeck];
    roll = deck.pop()!;
    nextDeck = deck;
  } else {
    const d1 = rng.nextInt(6) + 1;
    const d2 = rng.nextInt(6) + 1;
    roll = [d1, d2];
  }

  const sum = roll[0] + roll[1];
  const histogram = { ...dice.histogram, [sum]: (dice.histogram[sum] ?? 0) + 1 };

  return {
    roll,
    nextDice: {
      ...dice,
      lastRoll: roll,
      deck: nextDeck,
      histogram,
      totalRolls: dice.totalRolls + 1,
    },
  };
}
