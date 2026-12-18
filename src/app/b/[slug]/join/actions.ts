"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getBuildingBySlug, saveSignup } from "@/lib/data";
import { parseSignupForm } from "@/lib/signup";

export type JoinValues = {
  firstName: string;
  phone: string;
  floor: string;
  canBring: string;
  availability: string[];
  interests: string[];
  willingToHost: boolean;
  adultOnLease: boolean;
  smsConsent: boolean;
};

export type JoinState = {
  errors?: Record<string, string>;
  message?: string;
  /** What the resident typed, so a validation error doesn't wipe the form. */
  values?: JoinValues;
};

function echo(form: FormData): JoinValues {
  const str = (k: string) => String(form.get(k) ?? "");
  return {
    firstName: str("firstName"),
    phone: str("phone"),
    floor: str("floor"),
    canBring: str("canBring"),
    availability: form.getAll("availability").map(String),
    interests: form.getAll("interests").map(String),
    willingToHost: form.get("willingToHost") === "on",
    adultOnLease: form.get("adultOnLease") === "on",
    smsConsent: form.get("smsConsent") === "on",
  };
}

export async function joinBuilding(
  slug: string,
  _prev: JoinState,
  form: FormData,
): Promise<JoinState> {
  const db = await getDb();
  const building = await getBuildingBySlug(db, slug);
  if (!building) return { message: "We couldn't find this building. Try scanning the QR code again." };

  const parsed = parseSignupForm(form);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      errors[key] ??= issue.message;
    }
    return { errors, message: "A couple of things need a look.", values: echo(form) };
  }

  await saveSignup(db, building.id, parsed.data);
  redirect(`/b/${slug}/joined?host=${parsed.data.willingToHost ? 1 : 0}`);
}
