import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { countResidents, getBuildingBySlug, openCircles } from "@/lib/data";
import { slotLabel } from "@/lib/options";

export default function BuildingPage({ params }: PageProps<"/b/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your building…</p>}>
      <Building params={params} />
    </Suspense>
  );
}

async function Building({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const [joined, circles] = await Promise.all([
    countResidents(db, building.id),
    openCircles(db, building.id),
  ]);

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">
          {building.name}
        </p>
        <h1 className="text-3xl font-bold leading-tight">
          Who lives here? Meet 6 to 10 neighbors, one night a week, downstairs.
        </h1>
        <p className="text-muted">
          Free. Two minutes to join. Same people every week in the {building.clubroom}, with a
          neighbor hosting.
        </p>
      </header>

      <p className="text-2xl font-semibold">
        {joined === 0
          ? "Be the first neighbor in."
          : `${joined} ${joined === 1 ? "neighbor has" : "neighbors have"} joined.`}
      </p>

      {circles.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Circles with seats</h2>
          <ul className="space-y-2">
            {circles.map((c) => (
              <li key={c.id} className="rounded-xl border border-black/10 bg-white p-4">
                <p className="font-semibold">{c.name}</p>
                <p className="text-sm text-muted">
                  {slotLabel(c.slot)} · {c.room ?? building.clubroom} · {c.seatsLeft}{" "}
                  {c.seatsLeft === 1 ? "seat" : "seats"} left
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link
        href={`/b/${building.slug}/join`}
        className="block rounded-xl bg-accent px-6 py-4 text-center text-lg font-semibold text-white"
      >
        Join in 2 minutes
      </Link>
      <p className="text-center text-xs text-muted">
        Your landlord only ever sees totals, never names or who came.
      </p>
    </div>
  );
}
