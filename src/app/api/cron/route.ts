import { getDb } from "@/db";
import { sendDueCheckins, sendDueReminders } from "@/lib/notify";

/**
 * Run hourly (vercel.json schedules it). Sends meeting reminders, host
 * nudges and post-meeting check-ins. Each send is claimed first, so a
 * retried or overlapping run never double-texts anyone.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const db = await getDb();
  const now = new Date();
  const reminders = await sendDueReminders(db, now);
  const checkins = await sendDueCheckins(db, now);
  return Response.json({ ok: true, reminders, checkins });
}
