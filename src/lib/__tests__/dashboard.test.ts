import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { recordCheckin } from "../attendance";
import { createCircles, getCircle, proposeCircles, startCircle } from "../circles";
import { dashboardFor, safeCount } from "../dashboard";
import { createBuilding } from "../data";
import { seedResidents, testDb } from "./helpers";

let db: Db;
beforeEach(async () => {
  db = await testDb();
});

async function building(n: number) {
  const b = await createBuilding(db, { name: "Elm", clubroom: "Lounge" });
  const [row] = await db.select().from(schema.buildings).where(eq(schema.buildings.id, b.id));
  await seedResidents(db, b.id, n);
  return row;
}

describe("landlord dashboard", () => {
  it("hides counts under five", () => {
    expect(safeCount(4)).toBeNull();
    expect(safeCount(5)).toBe(5);
  });

  it("needs the right token", async () => {
    await building(3);
    expect(await dashboardFor(db, "wrong")).toBeNull();
    expect(await dashboardFor(db, "")).toBeNull();
  });

  it("hides small numbers and shows totals without names", async () => {
    const b = await building(3);
    const d = (await dashboardFor(db, b.dashboardToken))!;
    expect(d.signedUp).toBeNull();
    expect(JSON.stringify(d)).not.toMatch(/N0|\+1805/);
  });

  it("counts nights, turnout and regulars", async () => {
    const b = await building(8);
    const { circles } = await proposeCircles(db, b.id);
    const [c] = await createCircles(db, b, circles);
    const { meetings } = await startCircle(db, b, c.id, "2027-01-04");
    const { members } = (await getCircle(db, c.id))!;
    const ids = members.map((m) => m.id);
    for (const m of meetings.slice(0, 3)) await recordCheckin(db, m.id, ids[0], ids.slice(1, 6));
    const d = (await dashboardFor(db, b.dashboardToken, new Date(meetings[2].startsAt.getTime() + 3600_000)))!;
    expect(d.signedUp).toBe(8);
    expect(d.inCircles).toBe(8);
    expect(d.circlesRunning).toBe(1);
    expect(d.nightsHeld).toBe(3);
    expect(d.visits).toBe(18);
    expect(d.averageTurnout).toBe(6);
    expect(d.regulars).toBe(6);
  });
});
