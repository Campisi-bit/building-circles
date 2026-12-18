import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import type { Db } from "@/db";
import { alerts, buildings, meetings, messages, residents } from "@/db/schema";
import { setRsvp } from "./attendance";
import { circleForResident, getCircle } from "./circles";
import { safetyContactPhone } from "./env";
import { circleLink } from "./notify";
import { sendText } from "./sms";
import { formatMeeting } from "./time";

const STOP_WORDS = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "REVOKE", "OPTOUT"]);
const START_WORDS = new Set(["START", "UNSTOP", "YES"]);
const YES_WORDS = new Set(["Y", "YES", "YEP", "YEAH", "IN", "COMING"]);
const NO_WORDS = new Set(["N", "NO", "NOPE", "OUT", "CANT", "CAN'T"]);

// Possible crisis language. Kept deliberately broad: a false alarm costs a
// kind check-in from a person; a miss can cost far more.
const CRISIS_PATTERNS = [
  /\bsuicid/i,
  /\bkill (myself|me)\b/i,
  /\bend (my|it all|my life)\b/i,
  /\bwant(ing)? to die\b/i,
  /\b(hurt|harm|cut)(ing)? myself\b/i,
  /\bself[- ]?harm/i,
  /\boverdos/i,
  /\bno reason to live\b/i,
  /\bcan'?t go on\b/i,
  /\bbetter off (dead|without me)\b/i,
];
const SAFETY_PATTERNS = [/\bharass/i, /\bthreat(en)?/i, /\bassault/i, /\bunsafe\b/i, /\bstalk/i, /\babus(e|ive)\b/i];

export const CRISIS_REPLY =
  "If you're thinking about suicide or are in crisis, please call or text 988 (Suicide & Crisis Lifeline), any time. " +
  "If you're in danger right now, call 911. A person on our team has been told so they can check in with you.";

export const SAFETY_REPLY =
  "Thank you for telling us. A person on our team has been told and will follow up. If you're in danger right now, call 911.";

export function classify(body: string): "crisis" | "safety" | null {
  if (CRISIS_PATTERNS.some((p) => p.test(body))) return "crisis";
  if (SAFETY_PATTERNS.some((p) => p.test(body))) return "safety";
  return null;
}

/** Check Twilio's X-Twilio-Signature for a form-encoded webhook. */
export function validTwilioSignature(authToken: string, url: string, params: Record<string, string>, signature: string) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Handle one incoming text. Returns the reply to send back, or null for none.
 * The system never chats: it handles RSVPs, opt-outs and safety, and points
 * everything else to the resident's circle page and host.
 */
export async function handleInbound(db: Db, from: string, rawBody: string, now = new Date()): Promise<string | null> {
  const body = rawBody.trim();
  const word = body.toUpperCase().replace(/[^A-Z']/g, "");

  const [resident] = await db.select().from(residents).where(eq(residents.phone, from)).orderBy(desc(residents.createdAt)).limit(1);
  const [logged] = await db
    .insert(messages)
    .values({
      buildingId: resident?.buildingId ?? null,
      residentId: resident?.id ?? null,
      direction: "in",
      kind: "inbound",
      phone: from,
      body: rawBody,
      status: "received",
    })
    .returning();

  // Safety comes first, before anything else in the message is acted on.
  const risk = classify(body);
  if (risk) {
    await db.insert(alerts).values({
      buildingId: resident?.buildingId ?? null,
      residentId: resident?.id ?? null,
      messageId: logged.id,
      kind: risk,
    });
    const contact = safetyContactPhone();
    if (contact) {
      await sendText(db, {
        buildingId: resident?.buildingId ?? null,
        phone: contact,
        kind: "alert",
        body: `Building Circles ${risk} alert from ${resident?.firstName ?? "an unknown number"} (${from}): "${body.slice(0, 200)}". Please follow up personally.`,
      });
    }
    return risk === "crisis" ? CRISIS_REPLY : SAFETY_REPLY;
  }

  if (STOP_WORDS.has(word)) {
    if (resident) await db.update(residents).set({ optedOutAt: now }).where(eq(residents.phone, from));
    return null; // The carrier/Twilio sends the standard opt-out confirmation.
  }

  if (!resident) return "This number is for Building Circles members. To join, scan the QR code in your building's lobby.";

  if (resident.optedOutAt) {
    if (START_WORDS.has(word)) {
      await db.update(residents).set({ optedOutAt: null }).where(eq(residents.phone, from));
      return "You're back on Building Circles texts. Reply STOP anytime to opt out.";
    }
    return null;
  }

  const circleId = await circleForResident(db, resident.id);
  const data = circleId ? await getCircle(db, circleId) : null;
  const me = data?.members.find((m) => m.id === resident.id);

  if (YES_WORDS.has(word) || NO_WORDS.has(word)) {
    if (!data || !me || data.circle.status !== "active") {
      return "Your circle hasn't started yet. We'll text you when it's ready.";
    }
    const [next] = await db
      .select()
      .from(meetings)
      .where(and(eq(meetings.circleId, data.circle.id), gt(meetings.startsAt, new Date(now.getTime() - 3 * 60 * 60 * 1000))))
      .orderBy(asc(meetings.startsAt))
      .limit(1);
    if (!next) return `Your circle's season is done. See what's next: ${circleLink(me)}`;
    const going = YES_WORDS.has(word);
    await setRsvp(db, next.id, resident.id, going);
    return going
      ? `Great, see you at ${data.circle.name}! Want to bring something? Sign up here: ${circleLink(me)}`
      : `Thanks for letting us know. We'll tell ${data.members.find((m) => m.role === "host")?.firstName ?? "your host"}. See you next time!`;
  }

  if (me) {
    const host = data!.members.find((m) => m.role === "host");
    const next = data!.meetings.find((m) => m.startsAt > now);
    const [building] = await db.select().from(buildings).where(eq(buildings.id, resident.buildingId));
    const when = next && building ? ` Next night: ${formatMeeting(next.startsAt, building.timezone)}.` : "";
    return `This number only handles circle logistics: reply Y or N to RSVP.${when} For anything else, your circle page is ${circleLink(me)}${host && host.id !== me.id ? ` and your host is ${host.firstName}.` : "."}`;
  }
  return "Thanks! We'll text you when your circle is ready. Reply STOP to opt out.";
}
