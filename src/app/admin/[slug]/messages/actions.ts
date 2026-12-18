"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { alerts } from "@/db/schema";
import { assertAdmin } from "@/lib/admin-auth";
import { getBuildingBySlug } from "@/lib/data";

export async function resolveAlert(slug: string, alertId: string) {
  await assertAdmin();
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) throw new Error("Building not found");
  await db
    .update(alerts)
    .set({ resolvedAt: new Date() })
    .where(and(eq(alerts.id, alertId), eq(alerts.buildingId, building.id)));
  revalidatePath(`/admin/${slug}/messages`);
}
