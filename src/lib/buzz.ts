import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { residents, type Resident } from "@/db/schema";
import { unplacedResidents } from "./circles";
import { interestLabel, slotLabel } from "./options";

/** Neighbors needed (with a host among them) before a circle can form. */
export const CIRCLE_MIN = 6;

export type Combo = { slot: string; interest: string; label: string; count: number; hasHost: boolean };

type Waiting = Pick<Resident, "id" | "availability" | "interests" | "willingToHost">;

function combos(people: Waiting[]): Combo[] {
  const map = new Map<string, Combo>();
  for (const p of people)
    for (const slot of p.availability)
      for (const interest of p.interests) {
        const key = `${slot}|${interest}`;
        const c = map.get(key) ?? {
          slot,
          interest,
          label: `${slotLabel(slot)} · ${interestLabel(interest)}`,
          count: 0,
          hasHost: false,
        };
        c.count++;
        c.hasHost ||= p.willingToHost;
        map.set(key, c);
      }
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/**
 * The lobby page's "what's forming" meter: the night-and-interest pairs
 * closest to having enough neighbors for a circle. Counts only, no names.
 */
export async function buildingBuzz(db: Db, buildingId: string) {
  const waiting = await unplacedResidents(db, buildingId);
  const all = await db
    .select({ id: residents.id })
    .from(residents)
    .where(and(eq(residents.buildingId, buildingId), isNull(residents.optedOutAt)));
  return { joined: all.length, waiting: waiting.length, forming: combos(waiting).slice(0, 3) };
}

/** For a resident who just joined: their best match and how close it is to forming. */
export async function matchFor(db: Db, buildingId: string, residentId: string) {
  const waiting = await unplacedResidents(db, buildingId);
  const me = waiting.find((p) => p.id === residentId);
  if (!me) return null;
  const mine = combos(waiting).filter((c) => me.availability.includes(c.slot) && me.interests.includes(c.interest));
  const best = mine[0];
  if (!best) return null;
  return { ...best, others: best.count - 1, needed: Math.max(0, CIRCLE_MIN - best.count) };
}

export async function residentByInviteCode(db: Db, buildingId: string, code: string) {
  if (!code) return null;
  const [r] = await db
    .select()
    .from(residents)
    .where(and(eq(residents.buildingId, buildingId), eq(residents.inviteCode, code)));
  return r ?? null;
}
