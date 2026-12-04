/** Janela de decaimento do peso temporal (ms). */
export const SCAN_TAU_MS = 120_000;

/** Escala da curva de confiança heurística. */
export const SCAN_LAMBDA = 5;

/** Last login a até esta distância da saída reforça o evento (ms). */
export const SCAN_LOGIN_MATCH_MS = 5 * 60 * 1000;

export const SCAN_LOGIN_WEIGHT_BOOST = 1.75;

export function ambiguityFactor(exitedCount: number, enteredCount: number): number {
  if (exitedCount <= 0 || enteredCount <= 0) return 0;
  return 1 / (exitedCount * enteredCount);
}

export function eventWeight(
  deltaMs: number,
  exitedCount: number,
  enteredCount: number,
  loginMatch?: boolean,
): number {
  const base =
    Math.exp(-Math.max(0, deltaMs) / SCAN_TAU_MS) *
    ambiguityFactor(exitedCount, enteredCount);
  if (loginMatch) return base * SCAN_LOGIN_WEIGHT_BOOST;
  return base;
}

export function confidenceFromTotalWeight(totalWeight: number): number {
  return Math.round(100 * (1 - Math.exp(-totalWeight / SCAN_LAMBDA)));
}