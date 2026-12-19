import { and, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { answers, buildings, circleMembers, circles, meetings, type Building } from "@/db/schema";
import { attendees } from "./attendance";
import { getCircle, type CircleMember } from "./circles";
import { appUrl } from "./env";
import { sendText } from "./sms";
import { promptLabel } from "./options";
import { formatMeeting, zonedDate } from "./time";

const HOUR = 60 * 60 * 1000;

export const circleLink = (m: Pick<CircleMember, "accessToken">) => `${appUrl()}/c/${m.accessToken}`;

const floorText = (floor: number | null) => (floor == null ? "" : ` (floor ${floor})`);

export function revealText(opts: {
  /** A circle-mate's neighbor-card answer, to give people a reason to tap. */
  teaser?: string | null;
  circleName: string;
  firstMeeting: string;
  room: string;
  host: Pick<CircleMember, "firstName" | "floor">;
  isHost: boolean;
  count: number;
  floors: number;
  link: string;
}) {
  const who = opts.isHost
    ? `You're hosting: your circle page drafts a plan for night 1.`
    : `Host: ${opts.host.firstName}${floorText(opts.host.floor)}.`;
  const teaser = opts.teaser ? ` One of them: "${opts.teaser}"` : "";
  return (
    `Building Circles: your circle is ready. ${opts.count} neighbors from ${opts.floors} floors.${teaser} ` +
    `${opts.circleName}, first night ${opts.firstMeeting}, ${opts.room}. ${who} ` +
    `Meet them: ${opts.link} Reply STOP to opt out.`
  );
}

/** Text every member that their circle is ready. */
export async function sendCircleReveal(db: Db, building: Building, circleId: string) {
  const data = await getCircle(db, circleId);
  if (!data || data.meetings.length === 0) throw new Error("Circle has no meetings yet");
  const { circle, members, meetings: ms } = data;
  const host = members.find((m) => m.role === "host") ?? members[0];
  const floors = new Set(members.map((m) => m.floor)).size;
  const withCards = members.filter((m) => m.promptId && m.promptAnswer);
  for (const m of members) {
    // Tease someone else's card, never your own.
    const pick = withCards.filter((x) => x.id !== m.id);
    const t = pick.length > 0 ? pick[(m.id.charCodeAt(0) + pick.length) % pick.length] : null;
    const teaser = t ? `${promptLabel(t.promptId)}: ${t.promptAnswer}`.slice(0, 90) : null;
    await sendText(db, {
      buildingId: building.id,
      resident: m,
      kind: "reveal",
      body: revealText({
        teaser,
        circleName: circle.name,
        firstMeeting: formatMeeting(ms[0].startsAt, building.timezone),
        room: circle.room ?? building.clubroom,
        host,
        isHost: m.id === host.id,
        count: members.length,
        floors,
        link: circleLink(m),
      }),
    });
  }
}

/** Members who missed both of the two most recent meetings. */
export async function membersToNudge(db: Db, circleId: string, beforeNumber: number) {
  const data = await getCircle(db, circleId);
  if (!data || beforeNumber < 3) return [];
  const prior = data.meetings.filter((m) => m.number === beforeNumber - 1 || m.number === beforeNumber - 2);
  if (prior.length < 2) return [];
  const seen = await attendees(db, prior.map((m) => m.id));
  // Skip if nobody checked in at all: that means the check-ins didn't happen, not that everyone missed.
  if ([...seen.values()].some((s) => s.size === 0)) return [];
  return data.members.filter(
    (m) =>
      m.role !== "host" &&
      !m.optedOutAt &&
      prior.every((p) => !seen.get(p.id)!.has(m.id)) &&
      (m.nudgedAfterMeeting ?? 0) < beforeNumber - 1,
  );
}

/**
 * Hourly job, part 1: the day before each meeting, remind members and tell the
 * host about anyone who has missed two in a row, so the host can reach out.
 */
export async function sendDueReminders(db: Db, now = new Date()) {
  const due = await db
    .select({ meeting: meetings, circle: circles, building: buildings })
    .from(meetings)
    .innerJoin(circles, eq(circles.id, meetings.circleId))
    .innerJoin(buildings, eq(buildings.id, circles.buildingId))
    .where(
      and(
        eq(circles.status, "active"),
        isNull(meetings.reminderSentAt),
        gt(meetings.startsAt, now),
        lte(meetings.startsAt, new Date(now.getTime() + 24 * HOUR)),
      ),
    );
  let sent = 0;
  for (const { meeting, circle, building } of due) {
    // Claim the meeting first so two overlapping runs can't double-send.
    const claimed = await db
      .update(meetings)
      .set({ reminderSentAt: now })
      .where(and(eq(meetings.id, meeting.id), isNull(meetings.reminderSentAt)))
      .returning();
    if (claimed.length === 0) continue;
    const data = await getCircle(db, circle.id);
    if (!data) continue;
    const day = zonedDate(meeting.startsAt, building.timezone) === zonedDate(now, building.timezone) ? "Tonight" : "Tomorrow";
    const answered = (await db.select({ id: answers.residentId }).from(answers).where(and(eq(answers.meetingId, meeting.id), eq(answers.hidden, false)))).length;
    const hook =
      answered > 0
        ? `${answered} ${answered === 1 ? "neighbor has" : "neighbors have"} answered this week's question. Answer to see theirs: `
        : `This week's question is up. Plan and who's coming: `;
    const time = new Intl.DateTimeFormat("en-US", { timeZone: building.timezone, hour: "numeric", minute: "2-digit" }).format(meeting.startsAt);
    for (const m of data.members) {
      await sendText(db, {
        buildingId: building.id,
        resident: m,
        kind: "reminder",
        body: `${day} ${time}: ${circle.name}, night ${meeting.number} of 8, ${circle.room ?? building.clubroom}. Reply Y if you're coming or N if you can't. ${hook}${circleLink(m)}`,
      });
      sent++;
    }
    const host = data.members.find((m) => m.role === "host");
    const missing = await membersToNudge(db, circle.id, meeting.number);
    if (host && missing.length > 0) {
      const names = missing.map((m) => m.firstName).join(" and ");
      await sendText(db, {
        buildingId: building.id,
        resident: host,
        kind: "nudge",
        body: `${names} missed the last two nights. A quick note from you is what usually brings people back. You can send one from your host page: ${circleLink(host)}`,
      });
      await db
        .update(circleMembers)
        .set({ nudgedAfterMeeting: meeting.number - 1 })
        .where(and(eq(circleMembers.circleId, circle.id), inArray(circleMembers.residentId, missing.map((m) => m.id))));
      sent++;
    }
  }
  return sent;
}

/** Hourly job, part 2: about two hours after each meeting starts, ask "who did you see?" */
export async function sendDueCheckins(db: Db, now = new Date()) {
  const due = await db
    .select({ meeting: meetings, circle: circles })
    .from(meetings)
    .innerJoin(circles, eq(circles.id, meetings.circleId))
    .where(
      and(
        eq(circles.status, "active"),
        isNull(meetings.checkinSentAt),
        lte(meetings.startsAt, new Date(now.getTime() - 2 * HOUR)),
        gt(meetings.startsAt, new Date(now.getTime() - 26 * HOUR)),
      ),
    );
  let sent = 0;
  for (const { meeting, circle } of due) {
    const claimed = await db
      .update(meetings)
      .set({ checkinSentAt: now })
      .where(and(eq(meetings.id, meeting.id), isNull(meetings.checkinSentAt)))
      .returning();
    if (claimed.length === 0) continue;
    const data = await getCircle(db, circle.id);
    if (!data) continue;
    for (const m of data.members) {
      await sendText(db, {
        buildingId: circle.buildingId,
        resident: m,
        kind: "checkin",
        body: `Thanks for tonight's ${circle.name}! Who did you see? One tap each, 10 seconds: ${circleLink(m)}`,
      });
      sent++;
    }
  }
  return sent;
}
