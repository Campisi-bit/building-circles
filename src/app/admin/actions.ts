"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { assertAdmin } from "@/lib/admin-auth";
import { createBuilding } from "@/lib/data";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  city: z.string().trim().max(60).optional(),
  clubroom: z.string().trim().max(60).optional(),
  units: z.coerce.number().int().positive().max(5000).optional(),
  timezone: z.enum(["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles"]),
});

const blankToUndefined = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return s === "" ? undefined : s;
};

// The proxy guards /admin pages, but server actions can be POSTed directly,
// so this re-checks that the request came through an authenticated page.
export async function addBuilding(form: FormData) {
  await assertAdmin();
  const parsed = schema.safeParse({
    name: blankToUndefined(form.get("name")),
    city: blankToUndefined(form.get("city")),
    clubroom: blankToUndefined(form.get("clubroom")),
    units: blankToUndefined(form.get("units")),
    timezone: blankToUndefined(form.get("timezone")) ?? "America/Denver",
  });
  if (!parsed.success) throw new Error("Building name is required");
  const b = await createBuilding(await getDb(), parsed.data);
  redirect(`/admin/${b.slug}`);
}
