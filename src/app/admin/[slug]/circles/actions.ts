"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { assertAdmin } from "@/lib/admin-auth";
import { createCircles, proposeCircles, startCircle } from "@/lib/circles";
import { getBuildingBySlug } from "@/lib/data";
import { sendCircleReveal } from "@/lib/notify";

export async function formCircles(slug: string) {
  await assertAdmin();
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) throw new Error("Building not found");
  // Re-run the matcher on the server so the result can't be tampered with.
  const { circles } = await proposeCircles(db, building.id);
  await createCircles(db, building, circles);
  revalidatePath(`/admin/${slug}/circles`);
}

export async function launchCircle(slug: string, circleId: string, form: FormData) {
  await assertAdmin();
  const date = String(form.get("startDate") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Pick a start date");
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) throw new Error("Building not found");
  await startCircle(db, building, circleId, date);
  await sendCircleReveal(db, building, circleId);
  revalidatePath(`/admin/${slug}/circles`);
}
