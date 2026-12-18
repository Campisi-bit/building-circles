import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { createBuilding } from "../data";
import { createCircles, listCircles, proposeCircles, startCircle, unplacedResidents } from "../circles";
import { formatMeeting } from "../time";
import { seedResidents, testDb } from "./helpers";

let db: Db;
beforeEach(async () => {
  db = await testDb();
});

describe("circles", () => {
  it("proposes, creates and starts a circle with a full season", async () => {
    const b = await createBuilding(db, { name: "Elm", clubroom: "Lounge" });
    const [building] = await db.select().from(schema.buildings).where(eq(schema.buildings.id, b.id));
    await db.update(schema.buildings).set({ timezone: "America/Denver" }).where(eq(schema.buildings.id, b.id));
    building.timezone = "America/Denver";
    await seedResidents(db, b.id, 8);

    const proposal = await proposeCircles(db, b.id);
    expect(proposal.circles).toHaveLength(1);
    const [created] = await createCircles(db, building, proposal.circles);
    expect(created.status).toBe("forming");
    expect(created.room).toBe("Lounge");
    expect(await unplacedResidents(db, b.id)).toHaveLength(0);

    // Creating the same proposal twice doesn't double-book anyone.
    expect(await createCircles(db, building, proposal.circles)).toHaveLength(0);

    const { circle, meetings } = await startCircle(db, building, created.id, "2027-01-04");
    expect(circle.status).toBe("active");
    expect(meetings).toHaveLength(8);
    expect(formatMeeting(meetings[0].startsAt, "America/Denver")).toBe("Thu, Jan 7 at 7:00 PM");
    expect(meetings[7].number).toBe(8);
    await expect(startCircle(db, building, created.id, "2027-01-04")).rejects.toThrow("already started");

    const [listed] = await listCircles(db, b.id);
    expect(listed.members).toHaveLength(8);
    expect(listed.members.filter((m) => m.role === "host")).toHaveLength(1);
  });

  it("leaves out residents who opted out", async () => {
    const b = await createBuilding(db, { name: "Elm" });
    const rs = await seedResidents(db, b.id, 3);
    await db.update(schema.residents).set({ optedOutAt: new Date() }).where(eq(schema.residents.id, rs[0].id));
    expect(await unplacedResidents(db, b.id)).toHaveLength(2);
  });
});
