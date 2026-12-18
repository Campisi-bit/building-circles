import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { MIN_GROUP, dashboardFor } from "@/lib/dashboard";

export const metadata = { robots: { index: false } };

export default function DashboardPage({ params }: PageProps<"/d/[token]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Dashboard params={params} />
    </Suspense>
  );
}

function Stat({ label, value, note }: { label: string; value: number | string | null; note?: string }) {
  return (
    <div className="rounded-2xl border border-black/10 bg-white p-5">
      <p className="text-3xl font-bold">{value ?? <span className="text-muted">&lt; {MIN_GROUP}</span>}</p>
      <p className="font-medium">{label}</p>
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  );
}

async function Dashboard({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const d = await dashboardFor(await getDb(), token);
  if (!d) notFound();
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">Building Circles</p>
        <h1 className="text-3xl font-bold">{d.building.name}</h1>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Residents signed up" value={d.signedUp} note={d.signupRate != null ? `${d.signupRate}% of units` : undefined} />
        <Stat label="In a circle" value={d.inCircles} />
        <Stat label="Circles running" value={d.circlesRunning} />
        <Stat label="Circles that graduated" value={d.circlesGraduated} note="Kept meeting on their own" />
        <Stat label="Nights held" value={d.nightsHeld} note="3 or more neighbors came" />
        <Stat label="Average turnout" value={d.averageTurnout} note="Neighbors per night" />
        <Stat label="Neighbor visits" value={d.visits} />
        <Stat label="Regulars" value={d.regulars} note="Came 3 or more nights" />
      </div>
      <p className="text-sm text-muted">
        Totals only. Residents&apos; names, units and who came are never shown here, and any number based on fewer than{" "}
        {MIN_GROUP} people is hidden.
      </p>
    </div>
  );
}
