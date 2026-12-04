import { HUNTING_BADGE_MS } from "./schema.js";
import { isHuntingBadgeActive, resolveHuntingState } from "./enemyMembers.js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const t0 = Date.parse("2026-01-01T12:00:00.000Z");

function hunt(overrides: Partial<Parameters<typeof resolveHuntingState>[0]> = {}) {
  return resolveHuntingState({
    online: true,
    previousGainedToday: 1000,
    currentGainedToday: 5000,
    huntingSince: null,
    now: t0,
    ...overrides,
  });
}

assert(hunt({ online: false }).hunting === false, "offline sem badge");
assert(
  hunt({ online: false, currentGainedToday: 9000 }).gainedToday === 1000,
  "offline congela gained",
);
assert(
  hunt({ previousGainedToday: null }).hunting === false,
  "sem baseline anterior",
);
assert(
  hunt({ currentGainedToday: 1000 }).hunting === false,
  "gained igual não inicia",
);
assert(
  hunt({ previousGainedToday: 1000, currentGainedToday: 5000 }).hunting === true,
  "subida inicia janela",
);
const latched = hunt({
  previousGainedToday: 5000,
  currentGainedToday: 5000,
  huntingSince: new Date(t0 - 2 * 60 * 1000).toISOString(),
  now: t0,
});
assert(latched.hunting === true, "gained igual dentro de 10min mantém");

const expired = hunt({
  previousGainedToday: 5000,
  currentGainedToday: 5000,
  huntingSince: new Date(t0 - HUNTING_BADGE_MS - 1).toISOString(),
  now: t0,
});
assert(expired.hunting === false, "expira após 10min");

const renewed = hunt({
  previousGainedToday: 5000,
  currentGainedToday: 6000,
  huntingSince: new Date(t0 - 9 * 60 * 1000).toISOString(),
  now: t0,
});
assert(
  renewed.hunting === true &&
    Date.parse(renewed.huntingSince!) === t0,
  "nova subida renova janela",
);

assert(
  !isHuntingBadgeActive(
    new Date(t0 - HUNTING_BADGE_MS).toISOString(),
    t0,
  ),
  "isHuntingBadgeActive no limite",
);

console.log("enemyMembers.test ok");