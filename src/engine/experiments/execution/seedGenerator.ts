
const UINT32_RANGE = 0x1_0000_0000

/**
 * Generates a deterministic 32-bit seed for an experiment run.
 *
 * The same base seed and run index always produce the same result.
 * Different run indices are mixed to produce different seed values
 * in typical experiment configurations.
 */
export function generateExperimentSeed(
  baseSeed: number,
  runIndex: number,
): number {
  if (!Number.isFinite(baseSeed) || !Number.isInteger(baseSeed)) {
    throw new Error(
      `Invalid base seed (${String(baseSeed)}): expected a finite integer.`,
    )
  }

  if (!Number.isInteger(runIndex) || runIndex < 0) {
    throw new Error(
      `Invalid run index (${String(runIndex)}): expected a non-negative integer.`,
    )
  }

  let value = (baseSeed >>> 0) ^ Math.imul(runIndex + 1, 0x9e3779b9)

  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b)
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35)
  value ^= value >>> 16

  return (value >>> 0) % UINT32_RANGE
}
