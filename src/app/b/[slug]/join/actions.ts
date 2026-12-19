"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getBuildingBySlug, saveSignup } from "@/lib/data";
import { classify } from "@/lib/inbound";
import { parseSignupForm } from "@/lib/signup";

export type JoinValues = {
  firstName: string;
  phone: string;
  floor: string;
  canBring: string;
  promptId: string;
  promptAnswer: string;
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
    promptId: str("promptId"),
    promptAnswer: str("promptAnswer"),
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

  // Neighbor cards are seen by strangers: keep anything worrying off them.
  const risk = parsed.data.promptAnswer ? classify(parsed.data.promptAnswer) : null;
  if (risk) {
    return {
      errors: { promptAnswer: "Please pick a different answer for your card." },
      message:
        risk === "crisis"
          ? "If you're going through something hard, you can call or text 988 any time, or 911 in an emergency."
          : "A couple of things need a look.",
      values: echo(form),
    };
  }

  const r = await saveSignup(db, building.id, parsed.data);
  // Lets the next page show this person their matches without putting anything personal in the URL.
  (await cookies()).set("bc_me", r.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: `/b/${slug}`,
    maxAge: 60 * 60 * 24,
  });
  redirect(`/b/${slug}/joined?host=${parsed.data.willingToHost ? 1 : 0}`);
}
