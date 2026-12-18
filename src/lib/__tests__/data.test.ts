import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import {
  countResidents,
  createBuilding,
  listBuildings,
  listResidents,
  openCircles,
  saveSignup,
  slugify,
} from "../data";

let db: Db;

beforeEach(async () => {
  db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../../drizzle") });
});

const signup = {
  firstName: "Maria",
  phone: "+18055550142",
  floor: 4,
  availability: ["tue_eve"],
  interests: ["supper"],
  canBring: "Tacos",
  willingToHost: true,
  adultOnLease: true as const,
  smsConsent: true as const,
};

describe("buildings", () => {
  it("makes unique, readable slugs", async () => {
    expect(slugify("The Mariposa Apartments!")).toBe("the-mariposa-apartments");
    const a = await createBuilding(db, { name: "The Mariposa" });
    const b = await createBuilding(db, { name: "The Mariposa" });
    expect(a.slug).toBe("the-mariposa");
    expect(b.slug).toBe("the-mariposa-2");
    expect(a.clubroom).toBe("Clubroom");
  });
});

describe("sign-ups", () => {
  it("saves a resident and updates instead of duplicating on the same phone", async () => {
    const b = await createBuilding(db, { name: "Elm Court" });
    await saveSignup(db, b.id, signup);
    await saveSignup(db, b.id, { ...signup, firstName: "María", willingToHost: false });
    expect(await countResidents(db, b.id)).toBe(1);
    const [r] = await listResidents(db, b.id);
    expect(r.firstName).toBe("María");
    expect(r.willingToHost).toBe(false);
  });

  it("keeps the same phone separate across buildings", async () => {
    const a = await createBuilding(db, { name: "A" });
    const b = await createBuilding(db, { name: "B" });
    await saveSignup(db, a.id, signup);
    await saveSignup(db, b.id, signup);
    expect(await countResidents(db, a.id)).toBe(1);
    expect(await countResidents(db, b.id)).toBe(1);
  });

  it("counts residents and hosts per building", async () => {
    const b = await createBuilding(db, { name: "Elm Court" });
    await saveSignup(db, b.id, signup);
    await saveSignup(db, b.id, { ...signup, phone: "+18055550143", willingToHost: false });
    const [row] = await listBuildings(db);
    expect(row.residents).toBe(2);
    expect(row.hosts).toBe(1);
  });
});

describe("open circles", () => {
  it("shows seats left and hides full or ended circles", async () => {
    const b = await createBuilding(db, { name: "Elm Court" });
    const [open] = await db
      .insert(schema.circles)
      .values({ buildingId: b.id, name: "Thursday supper", activity: "supper", slot: "thu_eve" })
      .returning();
    await db
      .insert(schema.circles)
      .values({ buildingId: b.id, name: "Old", activity: "games", slot: "mon_eve", status: "ended" });
    const r = await saveSignup(db, b.id, signup);
    await db.insert(schema.circleMembers).values({ circleId: open.id, residentId: r.id });

    const list = await openCircles(db, b.id);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Thursday supper", members: 1, seatsLeft: 9 });
  });
});
