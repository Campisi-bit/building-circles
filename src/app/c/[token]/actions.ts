"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { circleMembers, meetings } from "@/db/schema";
import { recordCheckin, setRsvp } from "@/lib/attendance";
import { draftPlan } from "@/lib/plans";
import { graduateCircle } from "@/lib/graduation";
import { answerQuestion } from "@/lib/questions";
import { memberView } from "@/lib/member-view";
import { sendText } from "@/lib/sms";
import { formatMeeting } from "@/lib/time";

/** Load the caller's view from their link token, or refuse. */
async function load(token: string) {
  const db = await getDb();
  const view = await memberView(db, token);
  if (!view || !view.circle) throw new Error("Not found");
  return { db, view };
}

function meetingOf(view: Awaited<ReturnType<typeof load>>["view"], meetingId: string) {
  if (!("meetings" in view)) throw new Error("Not found");
  const m = view.meetings.find((x) => x.id === meetingId);
  if (!m) throw new Error("Not found");
  return m;
}

export async function rsvp(token: string, meetingId: string, form: FormData) {
  const { db, view } = await load(token);
  const m = meetingOf(view, meetingId);
  const going = form.get("going") === "yes";
  const bringing = String(form.get("bringing") ?? "").trim().slice(0, 80);
  await setRsvp(db, m.id, view.me.id, going, going ? bringing || null : null);
  revalidatePath(`/c/${token}`);
}

export async function checkin(token: string, meetingId: string, form: FormData) {
  const { db, view } = await load(token);
  if (!("checkinOpen" in view) || view.checkinOpen?.id !== meetingId) throw new Error("Check-in closed");
  const memberIds = new Set(view.members.map((m) => m.id));
  const seen = form.getAll("seen").map(String).filter((id) => memberIds.has(id));
  await recordCheckin(db, meetingId, view.me.id, seen);
  revalidatePath(`/c/${token}`);
}

export async function sendMissYou(token: string, memberId: string) {
  const { db, view } = await load(token);
  if (!("isHost" in view) || !view.isHost) throw new Error("Hosts only");
  const target = view.missingTwice.find((m) => m.id === memberId);
  if (!target) throw new Error("Not found");
  const when = view.next ? ` Hope to see you ${formatMeeting(view.next.startsAt, view.building.timezone)}.` : "";
  await sendText(db, {
    buildingId: view.building.id,
    resident: target,
    kind: "miss-you",
    body: `${view.me.firstName} from your ${view.circle.name} circle says: we've missed you the last couple of weeks!${when} Reply Y to say you're coming.`,
  });
  revalidatePath(`/c/${token}`);
}

export async function setCohost(form: FormData) {
  const token = String(form.get("token") ?? "");
  const { db, view } = await load(token);
  if (!("myRole" in view) || view.myRole !== "host") throw new Error("Hosts only");
  const memberId = String(form.get("cohost") ?? "");
  if (!view.members.some((m) => m.id === memberId && m.role !== "host")) throw new Error("Not found");
  await db.transaction(async (tx) => {
    await tx
      .update(circleMembers)
      .set({ role: "member" })
      .where(and(eq(circleMembers.circleId, view.circle.id), eq(circleMembers.role, "cohost")));
    await tx
      .update(circleMembers)
      .set({ role: "cohost" })
      .where(and(eq(circleMembers.circleId, view.circle.id), eq(circleMembers.residentId, memberId)));
  });
  revalidatePath(`/c/${token}`);
}

export async function setShareContact(token: string, share: boolean) {
  const { db, view } = await load(token);
  await db
    .update(circleMembers)
    .set({ shareContact: share })
    .where(and(eq(circleMembers.circleId, view.circle.id), eq(circleMembers.residentId, view.me.id)));
  revalidatePath(`/c/${token}`);
}

export async function savePlan(token: string, meetingId: string, form: FormData) {
  const { db, view } = await load(token);
  if (!("isHost" in view) || !view.isHost) throw new Error("Hosts only");
  const m = meetingOf(view, meetingId);
  const plan = String(form.get("plan") ?? "").trim().slice(0, 2000);
  await db.update(meetings).set({ plan: plan || null }).where(eq(meetings.id, m.id));
  revalidatePath(`/c/${token}`);
}

export async function draftPlanAction(token: string, meetingId: string) {
  const { view } = await load(token);
  if (!("isHost" in view) || !view.isHost) throw new Error("Hosts only");
  const m = meetingOf(view, meetingId);
  const plan = await draftPlan({
    activity: view.circle.activity,
    circleName: view.circle.name,
    night: m.number,
    groupSize: view.members.length,
    contributions: view.members.map((x) => x.canBring).filter((x): x is string => Boolean(x)),
    room: view.circle.room ?? view.building.clubroom,
  });
  // Not saved: the host reviews and edits the draft, and only "Save plan" shares it.
  return plan;
}

export async function graduate(token: string, form: FormData) {
  const { db, view } = await load(token);
  if (!("isHost" in view) || !view.isHost || !view.graduationReady) throw new Error("Not available");
  const choice = String(form.get("choice"));
  if (choice !== "continue" && choice !== "end") throw new Error("Pick an option");
  await graduateCircle(db, view.circle.id, choice);
  revalidatePath(`/c/${token}`);
}

export async function answer(token: string, meetingId: string, form: FormData) {
  const { db, view } = await load(token);
  if (!("question" in view) || view.question?.meetingId !== meetingId) throw new Error("Question closed");
  await answerQuestion(db, {
    buildingId: view.building.id,
    meetingId,
    residentId: view.me.id,
    body: String(form.get("answer") ?? ""),
  });
  revalidatePath(`/c/${token}`);
}
