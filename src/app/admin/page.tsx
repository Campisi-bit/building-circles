import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { listBuildings } from "@/lib/data";
import { addBuilding } from "./actions";

const input = "w-full rounded-lg border border-black/15 bg-white px-3 py-2";

export default function AdminPage() {
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold">Buildings</h1>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <BuildingList />
      </Suspense>
      <form action={addBuilding} className="space-y-3 rounded-xl border border-black/10 bg-white p-5">
        <h2 className="font-semibold">Add a building</h2>
        <input name="name" required placeholder="Building name" className={input} />
        <div className="grid grid-cols-3 gap-3">
          <input name="city" placeholder="City" className={input} />
          <input name="clubroom" placeholder="Clubroom name" className={input} />
          <input name="units" inputMode="numeric" placeholder="Units" className={input} />
        </div>
        <select name="timezone" defaultValue="America/Denver" className={input}>
          <option value="America/New_York">Eastern time</option>
          <option value="America/Chicago">Central time</option>
          <option value="America/Denver">Mountain time</option>
          <option value="America/Phoenix">Arizona</option>
          <option value="America/Los_Angeles">Pacific time</option>
        </select>
        <button className="rounded-lg bg-accent px-4 py-2 font-semibold text-white">Add</button>
      </form>
    </div>
  );
}

async function BuildingList() {
  await connection();
  const rows = await listBuildings(await getDb());
  if (rows.length === 0) return <p className="text-muted">No buildings yet.</p>;
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-muted">
        <tr>
          <th className="py-2">Building</th>
          <th>Signed up</th>
          <th>Hosts</th>
          <th>Reach</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => (
          <tr key={b.id} className="border-t border-black/10">
            <td className="py-2">
              <Link href={`/admin/${b.slug}`} className="font-medium text-accent underline">
                {b.name}
              </Link>
              {b.city && <span className="text-muted"> · {b.city}</span>}
            </td>
            <td>{b.residents}</td>
            <td>{b.hosts}</td>
            <td>{b.units ? `${Math.round((b.residents / b.units) * 100)}%` : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
