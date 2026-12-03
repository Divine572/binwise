import { Suspense } from "react";
import { GridView } from "@/components/grid-view";

export default function GridPage({ params }: PageProps<"/pool/[address]/grid">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-5 pt-6"><div className="skeleton h-12 w-80" /></div>}>
      <GridView params={params} />
    </Suspense>
  );
}
