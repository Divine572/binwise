import { Suspense } from "react";
import { CalibrateView } from "@/components/calibrate-view";

export const metadata = { title: "Calibration report · Binwise" };

export default function CalibratePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-5 pt-8"><div className="skeleton h-10 w-72" /></div>}>
      <CalibrateView />
    </Suspense>
  );
}
