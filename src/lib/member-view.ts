import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { buildings, residents } from "@/db/schema";
import { attendees, hasCheckedIn, neighborsMet, rsvpsFor } from "./attendance";
import { circleForResident, getCircle } from "./circles";
import { questionFor } from "./options";
import { answersFor } from "./questions";

const DAY = 24 * 60 * 60 * 1000;

/** Everything the resident's circle page needs, looked up from their link token. */
export async function memberView(db: Db, token: string, now = new Date()) {
  const [me] = await db.select().from(residents).where(eq(residents.accessToken, token));
  if (!me) return null;
  const [building] = await db.select().from(buildings).where(eq(buildings.id, me.buildingId));
  const circleId = await circleForResident(db, me.id);
  const data = circleId ? await getCircle(db, circleId) : null;
  if (!data) return { me, building, circle: null } as const;

  const { circle, members, meetings } = data;
  const myRole = members.find((m) => m.id === me.id)?.role ?? "member";
  const isHost = myRole === "host" || myRole === "cohost";
  const past = meetings.filter((m) => m.startsAt <= now);
  const next = meetings.find((m) => m.startsAt.getTime() > now.getTime() - 3 * 60 * 60 * 1000) ?? null;
  const seen = await attendees(db, past.map((m) => m.id));

  // A check-in is open for the latest past meeting for a week afterwards.
  const last = past.at(-1) ?? null;
  const checkinOpen =
    last && now.getTime() - last.startsAt.getTime() < 7 * DAY && now.getTime() - last.startsAt.getTime() > 30 * 60 * 1000
      ? last
      : null;
  const checkedIn = checkinOpen ? await hasCheckedIn(db, checkinOpen.id, me.id) : false;

  // The circle's streak: weeks in a row (most recent first) that at least 3 people met.
  let streak = 0;
  for (const m of [...past].reverse()) {
    const n = seen.get(m.id)?.size ?? 0;
    if (n >= 3) streak++;
    else if (now.getTime() - m.startsAt.getTime() > DAY) break; // a fresh meeting may still be collecting check-ins
  }

  const nextRsvps = next ? await rsvpsFor(db, next.id) : [];
  const myRsvp = nextRsvps.find((r) => r.residentId === me.id) ?? null;
  const going = members.filter((m) => nextRsvps.some((r) => r.residentId === m.id && r.going));
  const bringing = nextRsvps
    .filter((r) => r.going && r.bringing)
    .map((r) => ({ name: members.find((m) => m.id === r.residentId)?.firstName ?? "", item: r.bringing! }));

  // Members who missed both of the two most recent nights that have check-ins.
  const recent = past.filter((m) => (seen.get(m.id)?.size ?? 0) > 0).slice(-2);
  const missingTwice =
    recent.length === 2
      ? members.filter((m) => m.id !== me.id && m.role !== "host" && !m.optedOutAt && recent.every((r) => !seen.get(r.id)!.has(m.id)))
      : [];

  // The night's question: answer it to see everyone else's.
  let question = null;
  if (next && circle.status === "active") {
    const all = await answersFor(db, next.id, me.id);
    const mine = all.find((a) => a.residentId === me.id) ?? null;
    const others = all.filter((a) => a.residentId !== me.id);
    question = {
      meetingId: next.id,
      night: next.number,
      text: questionFor(next.number),
      mine: mine?.body ?? null,
      answeredCount: others.length,
      answers: mine
        ? others.map((a) => ({ name: members.find((m) => m.id === a.residentId)?.firstName ?? "A neighbor", body: a.body }))
        : [],
    };
  }

  const myAttendance = past.filter((m) => seen.get(m.id)?.has(me.id)).length;
  const graduationReady = circle.status === "active" && meetings.length > 0 && meetings.at(-1)!.startsAt <= now;

  return {
    me,
    building,
    circle,
    myRole,
    isHost,
    members,
    meetings,
    past,
    next,
    myRsvp,
    going,
    bringing,
    checkinOpen,
    checkedIn,
    streak,
    neighbors: await neighborsMet(db, me.id),
    myAttendance,
    missingTwice: isHost ? missingTwice : [],
    graduationReady,
    question,
  } as const;
}

export type MemberView = NonNullable<Awaited<ReturnType<typeof memberView>>>;
