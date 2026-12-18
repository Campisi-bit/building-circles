import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { recordCheckin, setRsvp } from "../attendance";
import { createCircles, getCircle, proposeCircles, startCircle, unplacedResidents } from "../circles";
import { createBuilding } from "../data";
import { graduateCircle } from "../graduation";
import { memberView } from "../member-view";
import { draftPlan, templatePlan } from "../plans";
import { setTransportForTests } from "../sms";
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
});
afterEach(() => setTransportForTests(null));

async function activeCircle() {
  const b = await createBuilding(db, { name: "Elm", clubroom: "Lounge" });
  const [building] = await db.select().from(schema.buildings).where(eq(schema.buildings.id, b.id));
  await seedResidents(db, b.id, 8);
  const { circles } = await proposeCircles(db, b.id);
  const [c] = await createCircles(db, building, circles);
  const { meetings } = await startCircle(db, building, c.id, "2027-01-04");
  const data = (await getCircle(db, c.id))!;
  const host = data.members.find((m) => m.role === "host")!;
  const others = data.members.filter((m) => m.role !== "host");
  return { building, circle: c, meetings, members: data.members, host, others };
}

const hour = 60 * 60 * 1000;

describe("plans", () => {
  const input = { activity: "supper", circleName: "Thursday Supper", night: 1, groupSize: 8, contributions: [], room: "Lounge" };

  it("has a built-in plan for every night", () => {
    for (let night = 1; night <= 8; night++) {
      const plan = templatePlan({ ...input, night });
      expect(plan.length).toBeGreaterThan(50);
    }
    expect(templatePlan({ ...input, night: 6 })).toMatch(/co-host/i);
    expect(templatePlan({ ...input, night: 8 })).toMatch(/continue|keep/i);
  });

  it("falls back to the built-in plan without an API key", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    expect(await draftPlan(input)).toBe(templatePlan(input));
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
  });
});

describe("member view", () => {
  it("returns nothing for an unknown link", async () => {
    expect(await memberView(db, "nope")).toBeNull();
  });

  it("shows a waiting state before a circle exists", async () => {
    const b = await createBuilding(db, { name: "Oak", clubroom: "Lounge" });
    const [r] = await seedResidents(db, b.id, 1);
    const v = await memberView(db, r.accessToken);
    expect(v?.circle).toBeNull();
  });

  it("tracks the next night, RSVPs, check-ins and the streak", async () => {
    const { meetings, host, others } = await activeCircle();
    const before = new Date(meetings[0].startsAt.getTime() - hour);
    let v = (await memberView(db, others[0].accessToken, before))!;
    if (!("next" in v)) throw new Error("expected a circle");
    expect(v.next?.number).toBe(1);
    expect(v.isHost).toBe(false);

    await setRsvp(db, meetings[0].id, others[0].id, true, "bread");
    v = (await memberView(db, others[0].accessToken, before)) as typeof v;
    expect(v.myRsvp?.going).toBe(true);
    expect(v.bringing).toEqual([{ name: others[0].firstName, item: "bread" }]);

    const after = new Date(meetings[0].startsAt.getTime() + 2 * hour);
    v = (await memberView(db, others[0].accessToken, after)) as typeof v;
    expect(v.checkinOpen?.number).toBe(1);
    expect(v.checkedIn).toBe(false);

    await recordCheckin(db, meetings[0].id, others[0].id, [host.id, others[1].id]);
    v = (await memberView(db, others[0].accessToken, after)) as typeof v;
    expect(v.checkedIn).toBe(true);
    expect(v.streak).toBe(1);
    expect(v.myAttendance).toBe(1);
  });

  it("shows hosts who missed two nights in a row", async () => {
    const { meetings, host, others } = await activeCircle();
    const present = others.slice(0, 3).map((m) => m.id);
    for (const m of meetings.slice(0, 2)) await recordCheckin(db, m.id, host.id, present);
    const now = new Date(meetings[1].startsAt.getTime() + 2 * hour);
    const hv = (await memberView(db, host.accessToken, now))!;
    if (!("missingTwice" in hv)) throw new Error("expected a circle");
    expect((hv.missingTwice ?? []).map((m) => m.id).sort()).toEqual(others.slice(3).map((m) => m.id).sort());
    const mv = (await memberView(db, others[0].accessToken, now)) as typeof hv;
    expect(mv.missingTwice).toEqual([]);
  });
});

describe("graduation", () => {
  it("is offered to the host after the last night", async () => {
    const { meetings, host } = await activeCircle();
    const v = (await memberView(db, host.accessToken, new Date(meetings[7].startsAt.getTime() + hour)))!;
    if (!("graduationReady" in v)) throw new Error("expected a circle");
    expect(v.graduationReady).toBe(true);
    const early = (await memberView(db, host.accessToken, new Date(meetings[6].startsAt.getTime() + hour))) as typeof v;
    expect(early.graduationReady).toBe(false);
  });

  it("keeps a continuing circle's members out of new matches and texts a recap", async () => {
    const { building, circle, meetings, host, others, members } = await activeCircle();
    for (const m of meetings.slice(0, 5)) await recordCheckin(db, m.id, host.id, others.slice(0, 3).map((o) => o.id));
    const { nightsMet } = await graduateCircle(db, circle.id, "continue", new Date(meetings[7].startsAt.getTime() + hour));
    expect(nightsMet).toBe(5);
    expect(outbox).toHaveLength(members.length);
    expect(outbox[0].body).toMatch(/met 5 times/);
    expect(await unplacedResidents(db, building.id)).toHaveLength(0);
    await expect(graduateCircle(db, circle.id, "end")).rejects.toThrow();
  });

  it("frees an ended circle's members for a new circle", async () => {
    const { building, circle, members } = await activeCircle();
    await graduateCircle(db, circle.id, "end");
    expect(await unplacedResidents(db, building.id)).toHaveLength(members.length);
  });
});
