import { Suspense } from "react";
import { PoolView } from "@/components/pool-view";

export default function PoolPage({ params }: PageProps<"/pool/[address]">) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1440px] px-5 pt-6"><div className="skeleton h-12 w-80" /></div>}>
      <PoolView params={params} />
    </Suspense>
  );
}
