import { describe, expect, it } from "vitest";
import { summarizeCohort, type CohortRow } from "../src/cohort";

const row = (netPct: number, alive: boolean, error?: string): CohortRow => ({
  address: `${netPct}-${alive}-${error ?? ""}`,
  name: "X-SOL",
  createdAt: 0,
  binStep: 80,
  tvlNowUsd: alive ? 50_000 : 0,
  volume24hNowUsd: alive ? 5_000 : 0,
  alive,
  from: 0,
  to: 1,
  netPct,
  feesPct: 0,
  ilPct: 0,
  hodlPct: 0,
  timeInRangePct: 0,
  maxDrawdownPct: 0,
  rebalances: 0,
  ...(error ? { error } : {}),
});

describe("summarizeCohort", () => {
  it("splits medians by survival and leaves failed replays out", () => {
    const s = summarizeCohort([row(10, true), row(20, true), row(-50, false), row(-70, false), row(-90, false), row(NaN, false, "no candles")]);
    expect(s).toMatchObject({ n: 5, survivors: 2, died: 3, failed: 1 });
    expect(s.medianNetPctAll).toBe(-50);
    expect(s.medianNetPctSurvivors).toBe(15);
    expect(s.medianNetPctDied).toBe(-70);
    expect(s.shareProfitableAll).toBeCloseTo(0.4);
    expect(s.shareProfitableSurvivors).toBe(1);
  });

  it("returns NaN rather than zero for empty groups", () => {
    const s = summarizeCohort([row(-10, false)]);
    expect(s.survivors).toBe(0);
    expect(Number.isNaN(s.medianNetPctSurvivors)).toBe(true);
    expect(Number.isNaN(s.shareProfitableSurvivors)).toBe(true);
  });
});
