import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { getBuildingBySlug } from "@/lib/data";
import { joinBuilding } from "./actions";
import { JoinForm } from "./join-form";

export default function JoinPage({ params, searchParams }: PageProps<"/b/[slug]/join">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Join params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Join({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { slug } = await params;
  const { ref } = await searchParams;
  const building = await getBuildingBySlug(await getDb(), slug);
  if (!building) notFound();

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">
          {building.name}
        </p>
        <h1 className="text-3xl font-bold">A few taps, two minutes.</h1>
        <p className="text-muted">
          We&apos;ll use your answers to put you in a small circle of neighbors. A person, not
          a bot, will host it.
        </p>
      </header>
      <JoinForm action={joinBuilding.bind(null, building.slug)} invitedBy={typeof ref === "string" ? ref.slice(0, 20) : undefined} />
    </div>
  );
}
