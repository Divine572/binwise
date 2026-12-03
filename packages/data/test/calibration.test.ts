import { describe, expect, it } from "vitest";
import { extractEpisodes, impliedSpread, type MeteoraPositionEvent } from "../src/index";

const T0 = 1_795_000_000;
const pos = { positionAddress: "P", lowerBinId: -10, upperBinId: 10 };
const ev = (eventType: string, tSec: number, totalUsd = "0", amountX = "0", amountY = "0"): MeteoraPositionEvent => ({
  eventType,
  blockTime: (T0 + tSec) * 1000, // the API reports milliseconds
  signature: "s",
  amountX,
  amountY,
  amountXUsd: "0",
  amountYUsd: "0",
  totalUsd,
  poolAddress: "pool",
  positionAddress: "P",
});

describe("extractEpisodes", () => {
  const opts = { since: 0, minSeconds: 600 };
  it("splits a reused position into add-to-remove episodes with their claimed fees", () => {
    const r = extractEpisodes(pos, "pool", [
      ev("add", 1000, "100", "1", "50"),
      ev("remove", 5000, "101"),
      ev("claim_fee", 5000, "0.75"),
      ev("add", 9000, "200", "0", "200"),
      ev("remove", 20000, "199"),
      ev("claim_fee", 20000, "1.5"),
    ], opts);
    expect(r.episodes).toHaveLength(2);
    expect(r.episodes[0]).toMatchObject({ start: T0 + 1000, end: T0 + 5000, depositX: 1, depositY: 50, depositUsd: 100, feesUsd: 0.75 });
    expect(r.episodes[1]).toMatchObject({ start: T0 + 9000, end: T0 + 20000, feesUsd: 1.5, lowerBinId: -10, upperBinId: 10 });
  });
  it("skips top-ups, partial withdrawals, short and open episodes", () => {
    const r = extractEpisodes(pos, "pool", [
      ev("add", 0, "100"), ev("add", 100, "50"), ev("remove", 5000, "150"), // top-up
      ev("add", 6000, "100"), ev("remove", 7000, "50"), ev("remove", 9000, "50"), // partial
      ev("add", 10000, "100"), ev("remove", 10100, "100"), // too short
      ev("add", 20000, "100"), // still open
    ], opts);
    expect(r.episodes).toHaveLength(0);
    expect(r.skipped.sort()).toEqual(["partial-withdrawal", "still-open", "too-short", "top-up"]);
  });
});

describe("impliedSpread", () => {
  it("scales the assumed spread by the median actual/simulated ratio", () => {
    const rows = [1, 2, 4, 4, 4, 8].map((k) => ({ simFeesUsd: 1, feesUsd: k }));
    expect(impliedSpread(rows, 50)).toBe(200);
    expect(impliedSpread(rows.slice(0, 3), 50)).toBeNull();
  });
});
