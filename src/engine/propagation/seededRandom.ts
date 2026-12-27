/**
 * Creates a local, deterministic 32-bit pseudorandom number generator (Mulberry32)
 * producing values in `[0, 1)`.
 *
 * State is completely encapsulated inside the returned closure so separate
 * simulation runs never interfere with each other and global `Math.random()` is
 * never used.
 */
export function createSeededRandom(seed: number): () => number {
  if (!Number.isFinite(seed) || !Number.isInteger(seed)) {
    throw new Error(`Invalid random seed (${String(seed)}): expected a finite integer.`)
  }

  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
