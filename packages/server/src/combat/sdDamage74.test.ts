import {
  computeSdDamage74OnPlayer,
  computeSdDamage74Pve,
  magicPower74,
  qualifiesForDamageTab,
} from "./sdDamage74.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const riftPve = computeSdDamage74Pve(50, 30);
assert(riftPve.min === 247 && riftPve.max === 323, "Rift74 L50 ML30 SD PvE");

const riftPvp = computeSdDamage74OnPlayer(50, 30);
assert(riftPvp.min === 123 && riftPvp.max === 161, "Rift74 L50 ML30 SD PvP");

assert(magicPower74(30, 50) === 190, "magic power 190");

const lowMpPve = computeSdDamage74Pve(10, 5);
assert(lowMpPve.min === 130 && lowMpPve.max === 170, "MP under 100 PvE uses base");

const lowMpPvp = computeSdDamage74OnPlayer(10, 5);
assert(lowMpPvp.min === 65 && lowMpPvp.max === 85, "MP under 100 PvP half base");

const pratPve = computeSdDamage74Pve(71, 49);
assert(pratPve.min === 375 && pratPve.max === 491, "Prat L71 ML49 PvE");

const pratPvp = computeSdDamage74OnPlayer(71, 49);
assert(pratPvp.min === 187 && pratPvp.max === 245, "Prat L71 ML49 PvP");

assert(
  qualifiesForDamageTab({
    vocation: "Master Sorcerer",
    magicLevel: null,
  }),
  "mage without ML still listed",
);
assert(
  !qualifiesForDamageTab({
    vocation: "Royal Paladin",
    magicLevel: 14,
  }),
  "paladin ML14 excluded",
);
assert(
  qualifiesForDamageTab({
    vocation: "Royal Paladin",
    magicLevel: 15,
  }),
  "paladin ML15 included",
);
assert(
  !qualifiesForDamageTab({
    vocation: "Royal Paladin",
    magicLevel: null,
  }),
  "paladin without ML excluded",
);

console.log("sdDamage74.test ok");