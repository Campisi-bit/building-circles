import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { buildings, circleMembers, circles, residents } from "@/db/schema";
import type { SignupInput } from "./signup";

export const MAX_CIRCLE_SIZE = 10;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48);
}

export async function getBuildingBySlug(db: Db, slug: string) {
  const [b] = await db.select().from(buildings).where(eq(buildings.slug, slug)).limit(1);
  return b ?? null;
}

export async function listBuildings(db: Db) {
  return db
    .select({
      id: buildings.id,
      slug: buildings.slug,
      name: buildings.name,
      city: buildings.city,
      units: buildings.units,
      residents: count(residents.id),
      hosts: sql<number>`count(*) filter (where ${residents.willingToHost})`.mapWith(Number),
    })
    .from(buildings)
    .leftJoin(residents, eq(residents.buildingId, buildings.id))
    .groupBy(buildings.id)
    .orderBy(desc(buildings.createdAt));
}

export async function createBuilding(
  db: Db,
  input: { name: string; city?: string; clubroom?: string; units?: number; timezone?: string },
) {
  const base = slugify(input.name) || "building";
  let slug = base;
  for (let i = 2; await getBuildingBySlug(db, slug); i++) slug = `${base}-${i}`;
  const [b] = await db
    .insert(buildings)
    .values({
      slug,
      name: input.name,
      city: input.city,
      clubroom: input.clubroom || "Clubroom",
      units: input.units,
      ...(input.timezone ? { timezone: input.timezone } : {}),
    })
    .returning();
  return b;
}

export async function countResidents(db: Db, buildingId: string) {
  const [row] = await db
    .select({ n: count() })
    .from(residents)
    .where(eq(residents.buildingId, buildingId));
  return row?.n ?? 0;
}

/** Circles still taking people, with how many seats are left. */
export async function openCircles(db: Db, buildingId: string) {
  const rows = await db
    .select({
      id: circles.id,
      name: circles.name,
      activity: circles.activity,
      slot: circles.slot,
      room: circles.room,
      members: count(circleMembers.residentId),
    })
    .from(circles)
    .leftJoin(circleMembers, eq(circleMembers.circleId, circles.id))
    .where(and(eq(circles.buildingId, buildingId), inArray(circles.status, ["forming", "active"])))
    .groupBy(circles.id)
    .orderBy(circles.createdAt);
  return rows
    .map((r) => ({ ...r, seatsLeft: Math.max(0, MAX_CIRCLE_SIZE - r.members) }))
    .filter((r) => r.seatsLeft > 0);
}

/**
 * Save a sign-up. Signing up again with the same phone in the same building
 * updates the earlier answers instead of creating a duplicate.
 */
export async function saveSignup(db: Db, buildingId: string, input: SignupInput) {
  const inviter = input.invitedBy
    ? (
        await db
          .select({ id: residents.id })
          .from(residents)
          .where(and(eq(residents.buildingId, buildingId), eq(residents.inviteCode, input.invitedBy)))
      )[0]
    : undefined;
  const values = {
    buildingId,
    firstName: input.firstName,
    phone: input.phone,
    floor: input.floor ?? null,
    availability: input.availability,
    interests: input.interests,
    canBring: input.canBring ?? null,
    promptId: input.promptAnswer ? (input.promptId ?? null) : null,
    promptAnswer: input.promptAnswer ?? null,
    invitedById: inviter?.id ?? null,
    willingToHost: input.willingToHost,
    smsConsentAt: new Date(),
  };
  const [r] = await db
    .insert(residents)
    .values(values)
    .onConflictDoUpdate({
      target: [residents.buildingId, residents.phone],
      set: {
        firstName: values.firstName,
        floor: values.floor,
        availability: values.availability,
        interests: values.interests,
        canBring: values.canBring,
        promptId: values.promptId,
        promptAnswer: values.promptAnswer,
        willingToHost: values.willingToHost,
        smsConsentAt: values.smsConsentAt,
      },
    })
    .returning();
  return r;
}

export async function listResidents(db: Db, buildingId: string) {
  return db
    .select()
    .from(residents)
    .where(eq(residents.buildingId, buildingId))
    .orderBy(desc(residents.createdAt));
}

/** A resident looked up by their secret link token. */
export async function residentByToken(db: Db, token: string) {
  const [r] = await db.select().from(residents).where(eq(residents.accessToken, token));
  return r ?? null;
}
