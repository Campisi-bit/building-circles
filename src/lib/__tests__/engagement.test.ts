import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { buildingBuzz, matchFor } from "../buzz";
import { createCircles, getCircle, proposeCircles, startCircle } from "../circles";
import { createBuilding, saveSignup } from "../data";
import { memberView } from "../member-view";
import { revealText, sendCircleReveal, sendDueReminders } from "../notify";
import { answerQuestion } from "../questions";
import { parseSignupForm } from "../signup";
import { setTransportForTests } from "../sms";
import { seedResidents, signup, testDb } from "./helpers";

let db: Db;
let outbox: { to: string; body: string }[];
beforeEach(async () => {
  db = await testDb();
  outbox = [];
  setTransportForTests(async (to, body) => {
    outbox.push({ to, body });
    return { providerId: `SM${outbox.length}` };
  });
});
afterEach(() => setTransportForTests(null));

async function building() {
  const b = await createBuilding(db, { name: "Elm", clubroom: "Lounge" });
  const [row] = await db.select().from(schema.buildings).where(eq(schema.buildings.id, b.id));
  return row;
}

describe("neighbor card and invites", () => {
  it("ignores a prompt choice when there's no answer", () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ firstName: "Ana", phone: "8055550100", adultOnLease: "on", smsConsent: "on", promptId: "dish" })) f.set(k, v);
    f.append("availability", "thu_eve");
    f.append("interests", "supper");
    const parsed = parseSignupForm(f);
    expect(parsed.success && parsed.data.promptId).toBeFalsy();
  });

  it("saves the card and who invited you", async () => {
    const b = await building();
    const ana = await saveSignup(db, b.id, signup({ firstName: "Ana", promptId: "teach", promptAnswer: "Dumplings" }));
    expect(ana.promptAnswer).toBe("Dumplings");
    const ben = await saveSignup(db, b.id, signup({ firstName: "Ben", invitedBy: ana.inviteCode }));
    expect(ben.invitedById).toBe(ana.id);
    const cal = await saveSignup(db, b.id, signup({ invitedBy: "not-a-code" }));
    expect(cal.invitedById).toBeNull();
  });
});

describe("forming meter", () => {
  it("shows the pairs closest to a circle and how many more each needs", async () => {
    const b = await building();
    await seedResidents(db, b.id, 4, 1); // thu_eve + supper
    await saveSignup(db, b.id, signup({ availability: ["sat_morn"], interests: ["run"] }));
    const buzz = await buildingBuzz(db, b.id);
    expect(buzz.joined).toBe(5);
    expect(buzz.forming[0]).toMatchObject({ slot: "thu_eve", interest: "supper", count: 4, hasHost: true });
    const me = await saveSignup(db, b.id, signup({ availability: ["thu_eve", "sat_morn"], interests: ["supper"] }));
    expect(await matchFor(db, b.id, me.id)).toMatchObject({ slot: "thu_eve", others: 4, needed: 1 });
  });
});

async function active() {
  const b = await building();
  const people = await seedResidents(db, b.id, 7, 1);
  await db.update(schema.residents).set({ promptId: "dish", promptAnswer: "Tamales" }).where(eq(schema.residents.id, people[1].id));
  const { circles } = await proposeCircles(db, b.id);
  const [c] = await createCircles(db, b, circles);
  const { meetings } = await startCircle(db, b, c.id, "2027-01-04");
  const data = (await getCircle(db, c.id))!;
  return { b, c, meetings, members: data.members, carded: people[1] };
}

describe("reveal", () => {
  it("teases a circle-mate's card, never your own", async () => {
    const { b, c, members, carded } = await active();
    await sendCircleReveal(db, b, c.id);
    const mine = outbox.find((m) => m.to === carded.phone)!;
    expect(mine.body).not.toMatch(/Tamales/);
    const other = outbox.find((m) => m.to !== carded.phone)!;
    expect(other.body).toMatch(/One of them: "The dish I'd bring to a potluck: Tamales"/);
    expect(outbox).toHaveLength(members.length);
  });

  it("reads fine without a teaser", () => {
    const t = revealText({
      circleName: "Thu supper",
      firstMeeting: "Thu, Jan 7 at 7:00 PM",
      room: "Lounge",
      host: { firstName: "Ana", floor: 2 },
      isHost: false,
      count: 8,
      floors: 5,
      link: "https://x/c/abc",
    });
    expect(t).toMatch(/^Building Circles: your circle is ready\. 8 neighbors from 5 floors\. Thu supper/);
  });
});

describe("weekly question", () => {
  it("shows others' answers only after you answer", async () => {
    const { b, meetings, members } = await active();
    const [a, z] = members;
    const before = new Date(meetings[0].startsAt.getTime() - 3600_000);
    await answerQuestion(db, { buildingId: b.id, meetingId: meetings[0].id, residentId: a.id, body: "The taco truck" });
    let v = (await memberView(db, z.accessToken, before))!;
    if (!("question" in v)) throw new Error("expected a circle");
    expect(v.question).toMatchObject({ night: 1, mine: null, answeredCount: 1, answers: [] });
    await answerQuestion(db, { buildingId: b.id, meetingId: meetings[0].id, residentId: z.id, body: "Pho on 5th" });
    v = (await memberView(db, z.accessToken, before)) as typeof v;
    expect(v.question?.answers).toEqual([{ name: a.firstName, body: "The taco truck" }]);
  });

  it("holds back a worrying answer and alerts a person", async () => {
    const { b, meetings, members } = await active();
    const [a, z] = members;
    const before = new Date(meetings[0].startsAt.getTime() - 3600_000);
    const { risk } = await answerQuestion(db, { buildingId: b.id, meetingId: meetings[0].id, residentId: a.id, body: "honestly I want to die" });
    expect(risk).toBe("crisis");
    expect(await db.select().from(schema.alerts)).toHaveLength(1);
    await answerQuestion(db, { buildingId: b.id, meetingId: meetings[0].id, residentId: z.id, body: "Pizza" });
    const v = (await memberView(db, z.accessToken, before))!;
    if (!("question" in v)) throw new Error("expected a circle");
    expect(v.question?.answers).toEqual([]);
  });

  it("puts the answer count in the reminder", async () => {
    const { b, meetings, members } = await active();
    await answerQuestion(db, { buildingId: b.id, meetingId: meetings[0].id, residentId: members[0].id, body: "Tacos" });
    await sendDueReminders(db, new Date(meetings[0].startsAt.getTime() - 20 * 3600_000));
    expect(outbox[0].body).toMatch(/1 neighbor has answered this week's question/);
  });
});
