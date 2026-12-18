import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { attendees, recordCheckin, rsvpsFor } from "../attendance";
import { createCircles, getCircle, proposeCircles, startCircle } from "../circles";
import { createBuilding } from "../data";
import { CRISIS_REPLY, classify, handleInbound, validTwilioSignature } from "../inbound";
import { membersToNudge, sendCircleReveal, sendDueCheckins, sendDueReminders } from "../notify";
import { sendText, setTransportForTests } from "../sms";
import { seedResidents, testDb } from "./helpers";

let db: Db;
let outbox: { to: string; body: string }[];

beforeEach(async () => {
  db = await testDb();
  outbox = [];
  setTransportForTests(async (to, body) => {
    outbox.push({ to, body });
    return { providerId: `SM${outbox.length}` };
  });
  process.env.SAFETY_ALERT_PHONE = "+18005550000";
});
afterEach(() => setTransportForTests(null));

async function activeCircle(size = 8) {
  const b = await createBuilding(db, { name: "Elm", clubroom: "Lounge" });
  await db.update(schema.buildings).set({ timezone: "America/Denver" }).where(eq(schema.buildings.id, b.id));
  const [building] = await db.select().from(schema.buildings).where(eq(schema.buildings.id, b.id));
  await seedResidents(db, b.id, size);
  const { circles } = await proposeCircles(db, b.id);
  const [c] = await createCircles(db, building, circles);
  const { meetings } = await startCircle(db, building, c.id, "2027-01-04");
  const data = (await getCircle(db, c.id))!;
  return { building, circle: c, meetings, members: data.members };
}

describe("sending", () => {
  it("never texts someone who opted out", async () => {
    const { building, members } = await activeCircle();
    const row = await sendText(db, {
      buildingId: building.id,
      resident: { ...members[0], optedOutAt: new Date() },
      kind: "test",
      body: "hi",
    });
    expect(row.status).toBe("skipped");
    expect(outbox).toHaveLength(0);
  });

  it("uses the test outbox when no transport is configured", async () => {
    setTransportForTests(null);
    const { building, members } = await activeCircle();
    const row = await sendText(db, { buildingId: building.id, resident: members[0], kind: "test", body: "hi" });
    expect(row.status).toBe("test");
  });
});

describe("circle reveal", () => {
  it("texts every member with their own link, host and first night", async () => {
    const { building, circle, members } = await activeCircle();
    await sendCircleReveal(db, building, circle.id);
    expect(outbox).toHaveLength(8);
    const host = members.find((m) => m.role === "host")!;
    const hostText = outbox.find((o) => o.to === host.phone)!.body;
    expect(hostText).toContain("You're hosting");
    const other = members.find((m) => m.role !== "host")!;
    const otherText = outbox.find((o) => o.to === other.phone)!.body;
    expect(otherText).toContain(`Host: ${host.firstName}`);
    expect(otherText).toContain("Thu, Jan 7 at 7:00 PM");
    expect(otherText).toContain(`/c/${other.accessToken}`);
    expect(otherText).toContain("Reply STOP");
  });
});

describe("hourly jobs", () => {
  it("sends each reminder once, the day before", async () => {
    const { meetings } = await activeCircle();
    const dayBefore = new Date(meetings[0].startsAt.getTime() - 20 * 3600_000);
    expect(await sendDueReminders(db, new Date(meetings[0].startsAt.getTime() - 30 * 3600_000))).toBe(0);
    expect(await sendDueReminders(db, dayBefore)).toBe(8);
    expect(await sendDueReminders(db, dayBefore)).toBe(0);
    expect(outbox[0].body).toMatch(/^Tomorrow 7:00 PM: Thu supper, night 1 of 8, Lounge/);
  });

  it("sends check-ins after the meeting, once", async () => {
    const { meetings } = await activeCircle();
    const after = new Date(meetings[0].startsAt.getTime() + 3 * 3600_000);
    expect(await sendDueCheckins(db, after)).toBe(8);
    expect(await sendDueCheckins(db, after)).toBe(0);
    expect(outbox[0].body).toContain("Who did you see?");
  });

  it("nudges the host about someone who missed two nights in a row, once", async () => {
    const { meetings, members } = await activeCircle();
    const host = members.find((m) => m.role === "host")!;
    const absent = members.find((m) => m.role !== "host")!;
    const present = members.filter((m) => m.id !== absent.id);
    for (const m of meetings.slice(0, 2)) {
      await recordCheckin(db, m.id, present[0].id, present.slice(1).map((p) => p.id));
    }
    expect((await membersToNudge(db, meetings[0].circleId, 3)).map((m) => m.id)).toEqual([absent.id]);

    const beforeThird = new Date(meetings[2].startsAt.getTime() - 10 * 3600_000);
    await sendDueReminders(db, beforeThird);
    const nudges = outbox.filter((o) => o.to === host.phone && o.body.includes("missed the last two"));
    expect(nudges).toHaveLength(1);
    expect(nudges[0].body).toContain(absent.firstName);
    // Not nudged again for the same absence.
    expect(await membersToNudge(db, meetings[0].circleId, 3)).toHaveLength(0);
  });

  it("doesn't nudge when nobody checked in at all", async () => {
    const { meetings } = await activeCircle();
    expect(await membersToNudge(db, meetings[0].circleId, 3)).toHaveLength(0);
  });
});

describe("check-ins", () => {
  it("counts both the person checking in and the people they saw", async () => {
    const { meetings, members } = await activeCircle();
    await recordCheckin(db, meetings[0].id, members[0].id, [members[1].id, members[0].id]);
    await recordCheckin(db, meetings[0].id, members[2].id, []);
    const seen = (await attendees(db, [meetings[0].id])).get(meetings[0].id)!;
    expect([...seen].sort()).toEqual([members[0].id, members[1].id, members[2].id].sort());
    // Re-checking in replaces the earlier answer.
    await recordCheckin(db, meetings[0].id, members[0].id, []);
    const again = (await attendees(db, [meetings[0].id])).get(meetings[0].id)!;
    expect(again.has(members[1].id)).toBe(false);
  });
});

describe("incoming texts", () => {
  it("classifies crisis and safety language", () => {
    expect(classify("honestly I want to die")).toBe("crisis");
    expect(classify("I've been thinking about suicide")).toBe("crisis");
    expect(classify("someone keeps harassing me in the hallway")).toBe("safety");
    expect(classify("Y")).toBeNull();
    expect(classify("I'll bring the dying succulents lol")).toBeNull();
  });

  it("answers crisis messages with 988, logs an alert and texts the safety contact", async () => {
    const { members } = await activeCircle();
    const reply = await handleInbound(db, members[1].phone, "I can't go on like this");
    expect(reply).toBe(CRISIS_REPLY);
    const alerts = await db.select().from(schema.alerts);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].kind).toBe("crisis");
    expect(outbox.some((o) => o.to === "+18005550000" && o.body.includes("crisis alert"))).toBe(true);
  });

  it("records RSVPs for the next meeting", async () => {
    const { meetings, members } = await activeCircle();
    const now = new Date(meetings[0].startsAt.getTime() - 3600_000);
    expect(await handleInbound(db, members[1].phone, "y", now)).toContain("see you");
    expect(await handleInbound(db, members[2].phone, "No", now)).toContain("Thanks for letting us know");
    const r = await rsvpsFor(db, meetings[0].id);
    expect(r.map((x) => x.going).sort()).toEqual([false, true]);
  });

  it("opts out on STOP and back in on START", async () => {
    const { members } = await activeCircle();
    expect(await handleInbound(db, members[1].phone, "STOP")).toBeNull();
    const [r] = await db.select().from(schema.residents).where(eq(schema.residents.id, members[1].id));
    expect(r.optedOutAt).not.toBeNull();
    expect(await handleInbound(db, members[1].phone, "hello?")).toBeNull();
    expect(await handleInbound(db, members[1].phone, "START")).toContain("back on");
  });

  it("never chats: other messages get pointed to the circle page", async () => {
    const { members } = await activeCircle();
    const reply = await handleInbound(db, members[1].phone, "hey how are you doing today?");
    expect(reply).toContain("only handles circle logistics");
    expect(reply).toContain(`/c/${members[1].accessToken}`);
  });

  it("validates Twilio signatures", () => {
    // Signature produced by Twilio's official library (twilio.validateRequest) for these inputs.
    const params = { From: "+18055550142", To: "+18005551212", Body: "Y please & thanks", MessageSid: "SM123" };
    const url = "https://example.com/api/sms/inbound";
    const sig = "SlUuQ26AJXimN0rnmOiZrwLLtL0=";
    expect(validTwilioSignature("12345", url, params, sig)).toBe(true);
    expect(validTwilioSignature("12345", url, { ...params, Body: "N" }, sig)).toBe(false);
    expect(validTwilioSignature("wrong", url, params, sig)).toBe(false);
  });
});
