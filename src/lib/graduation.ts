import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { buildings, circles } from "@/db/schema";
import { attendees } from "./attendance";
import { getCircle } from "./circles";
import { circleLink } from "./notify";
import { sendText } from "./sms";

/**
 * End a circle's season. "continue" means the group keeps meeting on its own
 * (the product steps back to nothing); "end" means the group stops and its
 * members can be matched into new circles.
 */
export async function graduateCircle(db: Db, circleId: string, choice: "continue" | "end", now = new Date()) {
  const data = await getCircle(db, circleId);
  if (!data) throw new Error("Circle not found");
  if (data.circle.status !== "active") throw new Error("Circle isn't active");
  const [building] = await db.select().from(buildings).where(eq(buildings.id, data.circle.buildingId));

  await db
    .update(circles)
    .set({ status: choice === "continue" ? "graduated" : "ended", graduatedAt: now })
    .where(eq(circles.id, circleId));

  const past = data.meetings.filter((m) => m.startsAt <= now);
  const seen = await attendees(db, past.map((m) => m.id));
  const nightsMet = past.filter((m) => (seen.get(m.id)?.size ?? 0) >= 3).length;

  for (const m of data.members) {
    const body =
      choice === "continue"
        ? `Your ${data.circle.name} circle met ${nightsMet} times this season and is keeping going on its own. ` +
          `Neighbors who chose to share their numbers are on your circle page: ${circleLink(m)}`
        : `Your ${data.circle.name} circle's season is over: ${nightsMet} nights together. Thank you! ` +
          `Want a new circle? Sign up again anytime from the lobby QR code.`;
    await sendText(db, { buildingId: building.id, resident: m, kind: "graduation", body });
  }
  return { nightsMet };
}
