import { and, asc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type { Db } from "@/db";
import {
  circleMembers,
  circles,
  meetings,
  residents,
  type Building,
  type Circle,
} from "@/db/schema";
import { matchCircles, type ProposedCircle } from "./matcher";
import { SLOT_SCHEDULE, weeklySchedule } from "./time";

export const SEASON_LENGTH = 8;
const LIVE = ["forming", "active"] as const;
/** Members of these circles aren't matched again (a graduated circle keeps meeting on its own). */
const PLACED = ["forming", "active", "graduated"] as const;

/** Residents who can be matched: still opted in and not in a live or graduated circle. */
export async function unplacedResidents(db: Db, buildingId: string) {
  const placed = db
    .select({ id: circleMembers.residentId })
    .from(circleMembers)
    .innerJoin(circles, eq(circles.id, circleMembers.circleId))
    .where(and(eq(circles.buildingId, buildingId), inArray(circles.status, [...PLACED])));
  return db
    .select()
    .from(residents)
    .where(
      and(
        eq(residents.buildingId, buildingId),
        isNull(residents.optedOutAt),
        notInArray(residents.id, placed),
      ),
    )
    .orderBy(asc(residents.createdAt));
}

export async function proposeCircles(db: Db, buildingId: string) {
  const pool = await unplacedResidents(db, buildingId);
  const result = matchCircles(pool);
  return { pool, ...result };
}

/** Save proposed circles as "forming". Re-checks that nobody was placed meanwhile. */
export async function createCircles(db: Db, building: Building, proposals: ProposedCircle[]) {
  return db.transaction(async (tx) => {
    const free = new Set((await unplacedResidents(tx as unknown as Db, building.id)).map((r) => r.id));
    const created: Circle[] = [];
    for (const p of proposals) {
      if (!p.memberIds.every((id) => free.has(id))) continue;
      const [c] = await tx
        .insert(circles)
        .values({
          buildingId: building.id,
          name: p.name,
          activity: p.activity,
          slot: p.slot,
          room: building.clubroom,
          startTime: SLOT_SCHEDULE[p.slot]?.time ?? "19:00",
          hostId: p.hostId,
        })
        .returning();
      await tx.insert(circleMembers).values(
        p.memberIds.map((id) => ({
          circleId: c.id,
          residentId: id,
          role: id === p.hostId ? ("host" as const) : ("member" as const),
        })),
      );
      p.memberIds.forEach((id) => free.delete(id));
      created.push(c);
    }
    return created;
  });
}

export async function listCircles(db: Db, buildingId: string) {
  const rows = await db
    .select({ circle: circles, member: residents, role: circleMembers.role })
    .from(circles)
    .leftJoin(circleMembers, eq(circleMembers.circleId, circles.id))
    .leftJoin(residents, eq(residents.id, circleMembers.residentId))
    .where(eq(circles.buildingId, buildingId))
    .orderBy(asc(circles.createdAt), asc(residents.firstName));
  const byId = new Map<string, { circle: Circle; members: { id: string; firstName: string; floor: number | null; role: string }[] }>();
  for (const r of rows) {
    const entry = byId.get(r.circle.id) ?? { circle: r.circle, members: [] };
    if (r.member) entry.members.push({ id: r.member.id, firstName: r.member.firstName, floor: r.member.floor, role: r.role ?? "member" });
    byId.set(r.circle.id, entry);
  }
  return [...byId.values()];
}

/**
 * Start a forming circle: schedule its season of weekly meetings from the
 * first matching weekday on or after `fromDate` (YYYY-MM-DD).
 */
export async function startCircle(db: Db, building: Building, circleId: string, fromDate: string) {
  return db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(circles)
      .where(and(eq(circles.id, circleId), eq(circles.buildingId, building.id)));
    if (!c) throw new Error("Circle not found");
    if (c.status !== "forming") throw new Error("Circle has already started");
    const dates = weeklySchedule(c.slot, c.startTime, fromDate, SEASON_LENGTH, building.timezone);
    const ms = await tx
      .insert(meetings)
      .values(dates.map((startsAt, i) => ({ circleId: c.id, number: i + 1, startsAt })))
      .returning();
    const [updated] = await tx
      .update(circles)
      .set({ status: "active" })
      .where(eq(circles.id, c.id))
      .returning();
    return { circle: updated, meetings: ms };
  });
}

export type CircleMember = {
  id: string;
  firstName: string;
  floor: number | null;
  phone: string;
  optedOutAt: Date | null;
  accessToken: string;
  canBring: string | null;
  interests: string[];
  promptId: string | null;
  promptAnswer: string | null;
  role: "member" | "host" | "cohost";
  shareContact: boolean;
  nudgedAfterMeeting: number | null;
};

export async function getCircle(db: Db, circleId: string) {
  const [circle] = await db.select().from(circles).where(eq(circles.id, circleId));
  if (!circle) return null;
  const rows = await db
    .select({ r: residents, m: circleMembers })
    .from(circleMembers)
    .innerJoin(residents, eq(residents.id, circleMembers.residentId))
    .where(eq(circleMembers.circleId, circleId))
    .orderBy(asc(residents.firstName));
  const members: CircleMember[] = rows.map(({ r, m }) => ({
    id: r.id,
    firstName: r.firstName,
    floor: r.floor,
    phone: r.phone,
    optedOutAt: r.optedOutAt,
    accessToken: r.accessToken,
    canBring: r.canBring,
    interests: r.interests,
    promptId: r.promptId,
    promptAnswer: r.promptAnswer,
    role: m.role,
    shareContact: m.shareContact,
    nudgedAfterMeeting: m.nudgedAfterMeeting,
  }));
  const ms = await db.select().from(meetings).where(eq(meetings.circleId, circleId)).orderBy(asc(meetings.number));
  return { circle, members, meetings: ms };
}

/** The live circle a resident belongs to (or their most recent one). */
export async function circleForResident(db: Db, residentId: string) {
  const rows = await db
    .select({ id: circles.id, status: circles.status })
    .from(circleMembers)
    .innerJoin(circles, eq(circles.id, circleMembers.circleId))
    .where(eq(circleMembers.residentId, residentId))
    .orderBy(asc(circles.createdAt));
  const live = rows.find((r) => (LIVE as readonly string[]).includes(r.status));
  return (live ?? rows.at(-1))?.id ?? null;
}
