import {
  ambiguityFactor,
  confidenceFromTotalWeight,
  eventWeight,
  SCAN_LAMBDA,
} from "./scoring.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(ambiguityFactor(2, 2) === 0.25, "ambiguity 2x2");
assert(eventWeight(0, 1, 1) > eventWeight(120_000, 1, 1), "delta menor pesa mais");

const one = confidenceFromTotalWeight(eventWeight(0, 1, 1));
const eight = confidenceFromTotalWeight(eventWeight(0, 1, 1) * 8);
assert(eight > one, "mais eventos aumenta confiança");
assert(eight >= 75, `8 swaps fortes devem ser alta confiança (got ${eight}%)`);

console.log("scoring.test ok");