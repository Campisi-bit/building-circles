import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listCircles, proposeCircles } from "@/lib/circles";
import { getBuildingBySlug } from "@/lib/data";
import { slotLabel } from "@/lib/options";
import { zonedDate } from "@/lib/time";
import { formCircles, launchCircle } from "./actions";

export default function CirclesPage({ params }: PageProps<"/admin/[slug]/circles">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Circles params={params} />
    </Suspense>
  );
}

const card = "rounded-xl border border-black/10 bg-white p-4";

async function Circles({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const [existing, proposal] = await Promise.all([listCircles(db, building.id), proposeCircles(db, building.id)]);
  const names = new Map(proposal.pool.map((r) => [r.id, r]));
  const today = zonedDate(new Date(), building.timezone);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={`/admin/${slug}`} className="text-sm text-muted underline">{building.name}</Link>
        <h1 className="text-2xl font-bold">Circles</h1>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Ready to form</h2>
        <p className="text-sm text-muted">
          {proposal.pool.length} residents not in a circle yet. The matcher groups people who share a night and an
          interest, with a willing host in every circle, mixing floors.
        </p>
        {proposal.circles.length === 0 ? (
          <p className={card}>
            No circle can be formed yet. Each needs at least 6 people who share a night and an interest, including one
            willing host.
          </p>
        ) : (
          <>
            {proposal.circles.map((c) => (
              <div key={`${c.slot}-${c.activity}-${c.hostId}`} className={card}>
                <p className="font-semibold">{c.name} · {c.memberIds.length} people</p>
                <p className="text-sm text-muted">
                  Host: {names.get(c.hostId)?.firstName} · {c.memberIds.filter((id) => id !== c.hostId).map((id) => names.get(id)?.firstName).join(", ")}
                </p>
              </div>
            ))}
            <form action={formCircles.bind(null, slug)}>
              <button className="rounded-lg bg-accent px-4 py-2 font-semibold text-white">
                Create {proposal.circles.length} {proposal.circles.length === 1 ? "circle" : "circles"}
              </button>
            </form>
          </>
        )}
        {proposal.unmatchedIds.length > 0 && proposal.circles.length > 0 && (
          <p className="text-sm text-muted">{proposal.unmatchedIds.length} people will wait for the next round.</p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Circles</h2>
        {existing.length === 0 && <p className="text-muted">None yet.</p>}
        {existing.map(({ circle, members }) => (
          <div key={circle.id} className={card + " space-y-2"}>
            <p className="font-semibold">
              {circle.name} <span className="text-sm font-normal text-muted">· {circle.status} · {slotLabel(circle.slot)} {circle.startTime}</span>
            </p>
            <p className="text-sm">
              {members.map((m) => (m.role === "host" ? `${m.firstName} (host)` : m.firstName)).join(", ")}
            </p>
            {circle.status === "forming" && (
              <form action={launchCircle.bind(null, slug, circle.id)} className="flex items-center gap-2">
                <label className="text-sm text-muted" htmlFor={`d-${circle.id}`}>First night on or after</label>
                <input id={`d-${circle.id}`} type="date" name="startDate" defaultValue={today} required className="rounded-lg border border-black/15 px-2 py-1" />
                <button className="rounded-lg bg-accent px-3 py-1 font-semibold text-white">Start and text everyone</button>
              </form>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
