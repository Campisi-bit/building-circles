import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { messages, type Resident } from "@/db/schema";
import { twilioConfig } from "./env";

export type Outgoing = {
  buildingId: string | null;
  resident?: Pick<Resident, "id" | "phone" | "optedOutAt"> | null;
  /** Used when texting a number that isn't a resident (e.g. the safety contact). */
  phone?: string;
  kind: string;
  body: string;
};

type Transport = (to: string, body: string) => Promise<{ providerId: string }>;

async function twilioSend(to: string, body: string) {
  const cfg = twilioConfig();
  if (!cfg) throw new Error("Twilio is not configured");
  const params = new URLSearchParams({ To: to, Body: body });
  if (cfg.messagingServiceSid) params.set("MessagingServiceSid", cfg.messagingServiceSid);
  else params.set("From", cfg.from!);
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.accountSid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });
  const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
  if (!res.ok || !json.sid) throw new Error(json.message ?? `Twilio error ${res.status}`);
  return { providerId: json.sid };
}

let transportOverride: Transport | null = null;
/** Tests can swap the transport to see what would be sent. */
export function setTransportForTests(t: Transport | null) {
  transportOverride = t;
}

/**
 * Send one text and record it. Without Twilio settings the message goes to
 * the test outbox (status "test") so the whole flow can be tried safely.
 * Residents who texted STOP are never texted again.
 */
export async function sendText(db: Db, msg: Outgoing) {
  const to = msg.resident?.phone ?? msg.phone;
  if (!to) throw new Error("No phone number");
  const base = {
    buildingId: msg.buildingId,
    residentId: msg.resident?.id ?? null,
    direction: "out" as const,
    kind: msg.kind,
    phone: to,
    body: msg.body,
  };
  if (msg.resident?.optedOutAt) {
    const [row] = await db.insert(messages).values({ ...base, status: "skipped", error: "opted out" }).returning();
    return row;
  }
  const transport = transportOverride ?? (twilioConfig() ? twilioSend : null);
  if (!transport) {
    const [row] = await db.insert(messages).values({ ...base, status: "test" }).returning();
    return row;
  }
  try {
    const { providerId } = await transport(to, msg.body);
    const [row] = await db.insert(messages).values({ ...base, status: "sent", providerId }).returning();
    return row;
  } catch (err) {
    const [row] = await db
      .insert(messages)
      .values({ ...base, status: "failed", error: err instanceof Error ? err.message : String(err) })
      .returning();
    return row;
  }
}

export async function recentMessages(db: Db, buildingId: string, limit = 100) {
  return db
    .select()
    .from(messages)
    .where(eq(messages.buildingId, buildingId))
    .orderBy(desc(messages.createdAt))
    .limit(limit);
}
