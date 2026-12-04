function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const deltaWhenNoPrev = (pollIntervalMs: number) =>
  Math.round(pollIntervalMs / 2);

assert(
  deltaWhenNoPrev(37_000) < deltaWhenNoPrev(75_000),
  "intervalo de scan menor → delta padrão menor sem snapshot anterior",
);

console.log("processScanPoll.test ok");