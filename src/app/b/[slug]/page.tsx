import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { CIRCLE_MIN, buildingBuzz, residentByInviteCode } from "@/lib/buzz";
import { getBuildingBySlug, openCircles } from "@/lib/data";
import { slotLabel } from "@/lib/options";

export default function BuildingPage({ params, searchParams }: PageProps<"/b/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your building…</p>}>
      <Building params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Building({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const { slug } = await params;
  const { ref } = await searchParams;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const code = typeof ref === "string" ? ref.slice(0, 20) : "";
  const [buzz, circles, inviter] = await Promise.all([
    buildingBuzz(db, building.id),
    openCircles(db, building.id),
    residentByInviteCode(db, building.id, code),
  ]);
  const joinHref = `/b/${building.slug}/join${inviter ? `?ref=${encodeURIComponent(code)}` : ""}`;

  return (
    <div className="space-y-8">
      {inviter && (
        <p className="rounded-2xl bg-accent/10 p-4 font-medium text-accent">
          {inviter.firstName} from your building invited you.
        </p>
      )}
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">{building.name}</p>
        <h1 className="text-4xl font-bold leading-tight">You pass them in the hallway every day. Meet them.</h1>
        <p className="text-lg text-muted">
          6 to 10 neighbors, one night a week, right downstairs in the {building.clubroom}. Same faces every week, so
          by night three you actually know people. Free.
        </p>
      </header>

      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <p className="text-5xl font-bold">{buzz.joined}</p>
        <p className="text-muted">
          {buzz.joined === 1 ? "neighbor has" : "neighbors have"} joined
          {building.units ? ` out of ${building.units} homes` : ""}
        </p>
      </div>

      {buzz.forming.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Forming now</h2>
          <ul className="space-y-3">
            {buzz.forming.map((c) => {
              const pct = Math.min(100, Math.round((c.count / CIRCLE_MIN) * 100));
              const left = Math.max(0, CIRCLE_MIN - c.count);
              return (
                <li key={c.label} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{c.label}</span>
                    <span className="text-muted">
                      {left === 0 ? (c.hasHost ? "Ready to start" : "Needs a host") : `${left} more to start`}
                    </span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full bg-black/5">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {circles.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Circles with open seats</h2>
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

      <section className="grid grid-cols-3 gap-3 text-center text-sm">
        <div className="rounded-xl bg-white p-3 ring-1 ring-black/5"><p className="text-2xl">1</p>Tap what you&apos;re into</div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-black/5"><p className="text-2xl">2</p>Get matched with neighbors</div>
        <div className="rounded-xl bg-white p-3 ring-1 ring-black/5"><p className="text-2xl">3</p>Show up downstairs</div>
      </section>

      <Link href={joinHref} className="block rounded-xl bg-accent px-6 py-4 text-center text-lg font-semibold text-white">
        Find my people
      </Link>
      <p className="text-center text-xs text-muted">
        No app to download. Your landlord only ever sees totals, never names or who came.
      </p>
    </div>
  );
}
