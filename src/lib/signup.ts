import { z } from "zod";
import { INTERESTS, PROMPTS, SLOTS } from "./options";

const slotIds = SLOTS.map((s) => s.id) as [string, ...string[]];
const interestIds = INTERESTS.map((i) => i.id) as [string, ...string[]];
const promptIds = PROMPTS.map((p) => p.id) as [string, ...string[]];

/** Normalize a US phone number to E.164 (+1XXXXXXXXXX), or return null. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

export const signupSchema = z.object({
  firstName: z.string().trim().min(1, "Tell us your first name").max(40),
  phone: z
    .string()
    .transform((v, ctx) => {
      const p = normalizePhone(v);
      if (!p) {
        ctx.addIssue({ code: "custom", message: "Enter a 10-digit US phone number" });
        return z.NEVER;
      }
      return p;
    }),
  floor: z.coerce.number().int().min(0).max(200).optional(),
  availability: z.array(z.enum(slotIds)).min(1, "Pick at least one time you're free"),
  interests: z
    .array(z.enum(interestIds))
    .min(1, "Pick at least one thing you'd enjoy")
    .max(3, "Pick up to three"),
  canBring: z.string().trim().max(120).optional(),
  promptId: z.enum(promptIds).optional(),
  promptAnswer: z.string().trim().max(100, "Keep it under 100 characters").optional(),
  /** Invite code from the link that brought this resident. */
  invitedBy: z.string().trim().max(20).optional(),
  willingToHost: z.boolean(),
  adultOnLease: z.literal(true, { message: "Circles are for adults on the lease" }),
  smsConsent: z.literal(true, { message: "We need your OK to text you about your circle" }),
}).refine((v) => !v.promptAnswer || v.promptId, { message: "Pick a prompt for your answer", path: ["promptId"] });

export type SignupInput = z.infer<typeof signupSchema>;

/** Pull the sign-up fields out of a submitted form. */
export function parseSignupForm(form: FormData) {
  const floorRaw = String(form.get("floor") ?? "").trim();
  const canBring = String(form.get("canBring") ?? "").trim();
  const opt = (k: string) => {
    const v = String(form.get(k) ?? "").trim();
    return v === "" ? undefined : v;
  };
  return signupSchema.safeParse({
    firstName: String(form.get("firstName") ?? ""),
    phone: String(form.get("phone") ?? ""),
    floor: floorRaw === "" ? undefined : floorRaw,
    availability: form.getAll("availability").map(String),
    interests: form.getAll("interests").map(String),
    canBring: canBring === "" ? undefined : canBring,
    promptId: opt("promptAnswer") ? opt("promptId") : undefined,
    promptAnswer: opt("promptAnswer"),
    invitedBy: opt("invitedBy"),
    willingToHost: form.get("willingToHost") === "on",
    adultOnLease: form.get("adultOnLease") === "on",
    smsConsent: form.get("smsConsent") === "on",
  });
}
