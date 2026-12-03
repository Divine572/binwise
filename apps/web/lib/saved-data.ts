import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CalibrationReport } from "@binwise/data";

/** Results saved by `pnpm calibrate` and `pnpm pool-fee-check` (real wallets, real runs), committed in apps/web/data. */
const DATA_DIR = join(process.cwd(), "data");

export type PoolFeeCheck = {
  generatedAt: string;
  from: number;
  to: number;
  pools: {
    address: string;
    name: string;
    binStep: number;
    baseFeePct: number;
    simFeesUsd: number;
    meteoraFeesUsd: number;
    simRatePct: number;
    meteoraRatePct: number;
    days: { day: number; simFeesUsd: number; meteoraFeesUsd: number }[];
  }[];
};

export async function savedCalibrations(): Promise<CalibrationReport[]> {
  "use cache";
  try {
    const dir = join(DATA_DIR, "calibration");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
    return Promise.all(files.map(async (f) => JSON.parse(await readFile(join(dir, f), "utf8")) as CalibrationReport));
  } catch {
    return [];
  }
}

export async function savedPoolFeeCheck(): Promise<PoolFeeCheck | null> {
  "use cache";
  try {
    return JSON.parse(await readFile(join(DATA_DIR, "pool-fee-check.json"), "utf8")) as PoolFeeCheck;
  } catch {
    return null;
  }
}
