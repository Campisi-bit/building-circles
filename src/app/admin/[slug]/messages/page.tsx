import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { alerts, residents } from "@/db/schema";
import { getBuildingBySlug } from "@/lib/data";
import { recentMessages } from "@/lib/sms";
import { resolveAlert } from "./actions";

export default function MessagesPage({ params }: PageProps<"/admin/[slug]/messages">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Messages params={params} />
    </Suspense>
  );
}

async function Messages({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) notFound();
  const [msgs, open] = await Promise.all([
    recentMessages(db, building.id),
    db
      .select({ alert: alerts, name: residents.firstName })
      .from(alerts)
      .leftJoin(residents, eq(residents.id, alerts.residentId))
      .where(eq(alerts.buildingId, building.id))
      .orderBy(desc(alerts.createdAt)),
  ]);
  const unresolved = open.filter((a) => !a.alert.resolvedAt);

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={`/admin/${slug}`} className="text-sm text-muted underline">{building.name}</Link>
        <h1 className="text-2xl font-bold">Texts and alerts</h1>
        {!process.env.TWILIO_ACCOUNT_SID && (
          <p className="text-sm text-muted">Twilio isn&apos;t connected, so texts go to this test outbox instead of phones.</p>
        )}
      </div>

      {unresolved.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-accent">Needs a person</h2>
          {unresolved.map(({ alert, name }) => (
            <form key={alert.id} action={resolveAlert.bind(null, slug, alert.id)} className="flex items-center justify-between rounded-xl border border-accent/40 bg-white p-3">
              <span>
                <strong>{alert.kind}</strong> · {name ?? "unknown number"} · {alert.createdAt.toLocaleString("en-US", { timeZone: building.timezone })}
              </span>
              <button className="rounded-lg border border-black/15 px-3 py-1 text-sm">Mark handled</button>
            </form>
          ))}
        </section>
      )}

      <table className="w-full text-left text-sm">
        <thead className="text-muted">
          <tr><th className="py-2">When</th><th>Dir</th><th>Kind</th><th>To/from</th><th>Message</th><th>Status</th></tr>
        </thead>
        <tbody>
          {msgs.map((m) => (
            <tr key={m.id} className="border-t border-black/10 align-top">
              <td className="py-2 whitespace-nowrap">{m.createdAt.toLocaleString("en-US", { timeZone: building.timezone, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
              <td>{m.direction}</td>
              <td>{m.kind}</td>
              <td>{m.phone}</td>
              <td className="max-w-xs">{m.body}</td>
              <td>{m.status}{m.error ? ` (${m.error})` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
