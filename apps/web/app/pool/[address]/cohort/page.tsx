import { Suspense } from "react";
import { CohortView } from "@/components/cohort-view";

export default function CohortPage({ params }: PageProps<"/pool/[address]/cohort">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-5 pt-6"><div className="skeleton h-12 w-80" /></div>}>
      <CohortView params={params} />
    </Suspense>
  );
}
