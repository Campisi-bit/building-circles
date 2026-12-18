import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/db/schema";
import type { Db } from "@/db";
import { saveSignup } from "../data";
import type { SignupInput } from "../signup";

export async function testDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../../drizzle") });
  return db;
}

let phone = 5550100;
export function signup(p: Partial<SignupInput> = {}): SignupInput {
  phone += 1;
  return {
    firstName: "Neighbor",
    phone: `+1805${phone}`,
    floor: 1,
    availability: ["thu_eve"],
    interests: ["supper"],
    canBring: undefined,
    willingToHost: false,
    adultOnLease: true,
    smsConsent: true,
    ...p,
  };
}

export async function seedResidents(db: Db, buildingId: string, count: number, hosts = 1) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(
      await saveSignup(db, buildingId, signup({ firstName: `N${i}`, floor: (i % 5) + 1, willingToHost: i < hosts })),
    );
  }
  return out;
}
