import { and, eq, inArray, or } from "drizzle-orm";
import type { Db } from "@/db";
import { rsvps, sightings } from "@/db/schema";

/**
 * Who was at a meeting: anyone who checked in, plus anyone a neighbor said
 * they saw. Either one counts, so a person who forgets to tap still counts.
 */
export async function attendees(db: Db, meetingIds: string[]) {
  const out = new Map<string, Set<string>>();
  for (const id of meetingIds) out.set(id, new Set());
  if (meetingIds.length === 0) return out;
  const rows = await db.select().from(sightings).where(inArray(sightings.meetingId, meetingIds));
  for (const r of rows) {
    out.get(r.meetingId)!.add(r.residentId);
    out.get(r.meetingId)!.add(r.seenId);
  }
  return out;
}

/** Record "who did you see?" for one resident, replacing any earlier answer. */
export async function recordCheckin(db: Db, meetingId: string, residentId: string, seenIds: string[]) {
  await db.transaction(async (tx) => {
    await tx.delete(sightings).where(and(eq(sightings.meetingId, meetingId), eq(sightings.residentId, residentId)));
    const unique = [...new Set(seenIds.filter((id) => id !== residentId))];
    // A check-in with nobody named still records that this person came.
    const rows = unique.length > 0 ? unique : [residentId];
    await tx.insert(sightings).values(rows.map((seenId) => ({ meetingId, residentId, seenId })));
  });
}

export async function hasCheckedIn(db: Db, meetingId: string, residentId: string) {
  const [row] = await db
    .select({ id: sightings.seenId })
    .from(sightings)
    .where(and(eq(sightings.meetingId, meetingId), eq(sightings.residentId, residentId)))
    .limit(1);
  return Boolean(row);
}

/** Distinct neighbors a resident has seen or been seen by, across meetings. */
export async function neighborsMet(db: Db, residentId: string) {
  const rows = await db
    .select()
    .from(sightings)
    .where(or(eq(sightings.residentId, residentId), eq(sightings.seenId, residentId)));
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.residentId === residentId && r.seenId !== residentId) ids.add(r.seenId);
    if (r.seenId === residentId && r.residentId !== residentId) ids.add(r.residentId);
  }
  return ids.size;
}

export async function setRsvp(db: Db, meetingId: string, residentId: string, going: boolean, bringing?: string | null) {
  const values = { meetingId, residentId, going, bringing: bringing ?? null, updatedAt: new Date() };
  await db
    .insert(rsvps)
    .values(values)
    .onConflictDoUpdate({
      target: [rsvps.meetingId, rsvps.residentId],
      set: bringing === undefined ? { going, updatedAt: values.updatedAt } : { going, bringing: values.bringing, updatedAt: values.updatedAt },
    });
}

export async function rsvpsFor(db: Db, meetingId: string) {
  return db.select().from(rsvps).where(eq(rsvps.meetingId, meetingId));
}
