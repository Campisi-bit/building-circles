import { and, eq, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { buildings, circleMembers, circles, meetings, residents } from "@/db/schema";
import { attendees } from "./attendance";

/** Counts smaller than this are hidden, so no one can be singled out. */
export const MIN_GROUP = 5;

/** A count the landlord may see, or null when it is too small to show. */
export function safeCount(n: number): number | null {
  return n >= MIN_GROUP ? n : null;
}

/**
 * The landlord's view: building-wide totals only. No names, no units, no
 * per-circle numbers, and every number based on fewer than five people is
 * hidden.
 */
export async function dashboardFor(db: Db, token: string, now = new Date()) {
  if (!token) return null;
  const [building] = await db.select().from(buildings).where(eq(buildings.dashboardToken, token));
  if (!building) return null;

  const people = await db
    .select({ id: residents.id })
    .from(residents)
    .where(and(eq(residents.buildingId, building.id), isNull(residents.optedOutAt)));
  const cs = await db.select().from(circles).where(eq(circles.buildingId, building.id));
  const running = cs.filter((c) => c.status === "active");
  const graduated = cs.filter((c) => c.status === "graduated");
  const started = cs.filter((c) => c.status !== "forming");
  const startedIds = started.map((c) => c.id);

  const members =
    startedIds.length > 0
      ? await db.select().from(circleMembers).where(inArray(circleMembers.circleId, startedIds))
      : [];
  const held =
    startedIds.length > 0
      ? await db
          .select()
          .from(meetings)
          .where(and(inArray(meetings.circleId, startedIds), lte(meetings.startsAt, now)))
      : [];
  const seen = await attendees(db, held.map((m) => m.id));
  const nights = held.filter((m) => (seen.get(m.id)?.size ?? 0) >= 3);
  const visits = nights.reduce((sum, m) => sum + seen.get(m.id)!.size, 0);
  const regulars = new Set<string>();
  const counts = new Map<string, number>();
  for (const m of nights) for (const id of seen.get(m.id)!) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, n] of counts) if (n >= 3) regulars.add(id);

  const signedUp = people.length;
  const inCircles = new Set(members.map((m) => m.residentId)).size;
  return {
    building: { name: building.name, units: building.units },
    signedUp: safeCount(signedUp),
    signupRate: building.units && signedUp >= MIN_GROUP ? Math.round((signedUp / building.units) * 100) : null,
    inCircles: safeCount(inCircles),
    circlesRunning: running.length,
    circlesGraduated: graduated.length,
    nightsHeld: nights.length,
    /** Neighbor-visits: one person at one night. */
    visits: safeCount(visits),
    averageTurnout: nights.length > 0 && visits >= MIN_GROUP ? Math.round((visits / nights.length) * 10) / 10 : null,
    /** People who came to 3 or more nights. */
    regulars: safeCount(regulars.size),
  };
}
