import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { alerts, answers } from "@/db/schema";
import { classify } from "./inbound";
import { safetyContactPhone } from "./env";
import { sendText } from "./sms";

/**
 * Save a member's answer to the night's question. Anything that reads like a
 * crisis or safety concern is kept from the circle and raised to a person.
 */
export async function answerQuestion(
  db: Db,
  opts: { buildingId: string; meetingId: string; residentId: string; body: string },
) {
  const body = opts.body.trim().slice(0, 200);
  if (!body) throw new Error("Write an answer first");
  const risk = classify(body);
  const values = { meetingId: opts.meetingId, residentId: opts.residentId, body, hidden: risk !== null };
  await db
    .insert(answers)
    .values(values)
    .onConflictDoUpdate({ target: [answers.meetingId, answers.residentId], set: { body, hidden: values.hidden } });
  if (risk) {
    await db.insert(alerts).values({
      buildingId: opts.buildingId,
      residentId: opts.residentId,
      kind: risk,
      note: `Weekly question answer: ${body}`,
    });
    const contact = safetyContactPhone();
    if (contact)
      await sendText(db, {
        buildingId: opts.buildingId,
        phone: contact,
        kind: "alert",
        body: `Building Circles alert (${risk}) from a weekly question answer. Check the admin texts page.`,
      });
  }
  return { risk };
}

/** All answers for a meeting. Hidden answers are only returned to their author. */
export async function answersFor(db: Db, meetingId: string, viewerId: string) {
  const rows = await db.select().from(answers).where(eq(answers.meetingId, meetingId));
  return rows.filter((r) => !r.hidden || r.residentId === viewerId);
}

export async function myAnswer(db: Db, meetingId: string, residentId: string) {
  const [row] = await db
    .select()
    .from(answers)
    .where(and(eq(answers.meetingId, meetingId), eq(answers.residentId, residentId)));
  return row ?? null;
}
