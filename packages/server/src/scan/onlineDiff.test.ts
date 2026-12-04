import { computeOnlineDiff } from "./onlineDiff.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const diff = computeOnlineDiff({
  previousNames: ["Emed", "Harryzin", "Random"],
  currentNames: ["Harryzin", "NewAlt", "Random"],
  enemyNames: ["Emed", "Harryzin"],
});

assert(diff.exited.length === 1 && diff.exited[0] === "Emed", "exited emed");
assert(diff.entered.length === 1 && diff.entered[0] === "NewAlt", "entered alt");
assert(diff.enemyExited[0] === "Emed", "enemy exited");

console.log("onlineDiff.test ok");