import { shouldShowHuntingBadge } from "./enemyMembers.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

assert(
  !shouldShowHuntingBadge(false, 1000, 5000),
  "offline nunca caçando",
);
assert(
  !shouldShowHuntingBadge(true, null, 5000),
  "sem gained anterior",
);
assert(
  !shouldShowHuntingBadge(true, 5000, 5000),
  "gained igual não caçando",
);
assert(
  !shouldShowHuntingBadge(true, 6000, 5000),
  "gained caiu não caçando",
);
assert(
  shouldShowHuntingBadge(true, 1000, 5000),
  "online e gained subiu",
);
assert(!shouldShowHuntingBadge(true, 1000, null), "sumiu do ranking");

console.log("enemyMembers.test ok");