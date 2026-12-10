import { Suspense } from "react";
import { connection } from "next/server";
import { IssuePage } from "./IssuePage";

async function IssueRoute({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;

  return <IssuePage issueId={id} />;
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-sm text-neutral-500">Loading issue…</div>
      }
    >
      <IssueRoute params={params} />
    </Suspense>
  );
}
