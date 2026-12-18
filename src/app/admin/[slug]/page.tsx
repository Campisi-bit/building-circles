import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { getBuildingBySlug, listResidents } from "@/lib/data";
import { interestLabel, slotLabel } from "@/lib/options";

export default function AdminBuildingPage({ params }: PageProps<"/admin/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <AdminBuilding params={params} />
    </Suspense>
  );
}

async function AdminBuilding({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const people = await listResidents(db, building.id);
  const hosts = people.filter((p) => p.willingToHost);

  // How many people are free at each time, to spot the night to start circles.
  const slotCounts = new Map<string, number>();
  for (const p of people) for (const s of p.availability) slotCounts.set(s, (slotCounts.get(s) ?? 0) + 1);
  const topSlots = [...slotCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href="/admin" className="text-sm text-muted underline">All buildings</Link>
        <h1 className="text-2xl font-bold">{building.name}</h1>
        <p className="text-muted">
          {people.length} signed up · {hosts.length} willing to host
          {building.units ? ` · ${Math.round((people.length / building.units) * 100)}% of units` : ""}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href={`/admin/${building.slug}/poster`} className="rounded-lg bg-accent px-4 py-2 font-semibold text-white">
          Print QR poster
        </Link>
        <Link href={`/admin/${building.slug}/circles`} className="rounded-lg border border-black/15 px-4 py-2">
          Circles
        </Link>
        <Link href={`/admin/${building.slug}/messages`} className="rounded-lg border border-black/15 px-4 py-2">
          Texts and alerts
        </Link>
        <Link href={`/b/${building.slug}`} className="rounded-lg border border-black/15 px-4 py-2">
          Resident page
        </Link>
        <Link href={`/d/${building.dashboardToken}`} className="rounded-lg border border-black/15 px-4 py-2">
          Landlord dashboard
        </Link>
      </div>

      {topSlots.length > 0 && (
        <p>
          <span className="font-semibold">Most popular times:</span>{" "}
          {topSlots.map(([s, n]) => `${slotLabel(s)} (${n})`).join(", ")}
        </p>
      )}

      <table className="w-full text-left text-sm">
        <thead className="text-muted">
          <tr>
            <th className="py-2">Name</th>
            <th>Floor</th>
            <th>Free</th>
            <th>Into</th>
            <th>Brings</th>
            <th>Host</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="border-t border-black/10 align-top">
              <td className="py-2 font-medium">{p.firstName}</td>
              <td>{p.floor ?? "–"}</td>
              <td>{p.availability.map(slotLabel).join(", ")}</td>
              <td>{p.interests.map(interestLabel).join(", ")}</td>
              <td>{p.canBring ?? ""}</td>
              <td>{p.willingToHost ? "Yes" : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted">
        Founder view only. Phone numbers are stored for texting and never shown to the landlord.
      </p>
    </div>
  );
}
