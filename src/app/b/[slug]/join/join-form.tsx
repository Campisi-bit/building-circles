"use client";

import { useActionState } from "react";
import { INTERESTS, PROMPTS, SLOTS } from "@/lib/options";
import type { JoinState } from "./actions";

type Props = {
  action: (prev: JoinState, form: FormData) => Promise<JoinState>;
  /** Invite code from the link that brought this person, if any. */
  invitedBy?: string;
};

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-sm text-accent">{msg}</p> : null;
}

const chip =
  "cursor-pointer rounded-full border border-black/15 bg-white px-4 py-2 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white";

export function JoinForm({ action, invitedBy }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const e = state.errors ?? {};
  const v = state.values;

  return (
    <form action={formAction} className="space-y-8">
      {invitedBy && <input type="hidden" name="invitedBy" value={invitedBy} />}
      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">1. When are you usually free?</legend>
        <div className="flex flex-wrap gap-2">
          {SLOTS.map((s) => (
            <label key={s.id} className={chip}>
              <input
                type="checkbox"
                name="availability"
                value={s.id}
                defaultChecked={v?.availability.includes(s.id)}
                className="sr-only"
              />
              {s.label}
            </label>
          ))}
        </div>
        <FieldError msg={e.availability} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">2. What would you enjoy? (up to 3)</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESTS.map((i) => (
            <label key={i.id} className={chip}>
              <input
                type="checkbox"
                name="interests"
                value={i.id}
                defaultChecked={v?.interests.includes(i.id)}
                className="sr-only"
              />
              {i.label}
            </label>
          ))}
        </div>
        <FieldError msg={e.interests} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">3. What can you bring?</legend>
        <input
          name="canBring"
          defaultValue={v?.canBring}
          maxLength={120}
          placeholder="I can cook, fix bikes, teach chess…"
          className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
        />
        <label className="flex items-start gap-3">
          <input type="checkbox" name="willingToHost" defaultChecked={v?.willingToHost} className="mt-1 size-5 accent-accent" />
          <span>
            I&apos;d be up for hosting a circle. <span className="text-muted">We give you a plan
            for each night, a small budget and a rent credit.</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">4. Your neighbor card <span className="font-normal text-muted">(optional)</span></legend>
        <p className="text-sm text-muted">Your circle sees this when they meet you. One line gives people something to ask you about.</p>
        <select
          name="promptId"
          defaultValue={v?.promptId || PROMPTS[0].id}
          className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
        >
          {PROMPTS.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <input
          name="promptAnswer"
          defaultValue={v?.promptAnswer}
          maxLength={100}
          placeholder="How to fold a perfect dumpling"
          className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
        />
        <FieldError msg={e.promptAnswer ?? e.promptId} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">About you</legend>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label htmlFor="firstName" className="text-sm text-muted">First name</label>
            <input
              id="firstName"
              name="firstName"
              defaultValue={v?.firstName}
              autoComplete="given-name"
              className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
            />
            <FieldError msg={e.firstName} />
          </div>
          <div>
            <label htmlFor="floor" className="text-sm text-muted">Floor</label>
            <input
              id="floor"
              name="floor"
              defaultValue={v?.floor}
              inputMode="numeric"
              className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
            />
            <FieldError msg={e.floor} />
          </div>
        </div>
        <div>
          <label htmlFor="phone" className="text-sm text-muted">Mobile number (for texts about your circle)</label>
          <input
            id="phone"
            name="phone"
            defaultValue={v?.phone}
            type="tel"
            autoComplete="tel"
            className="w-full rounded-xl border border-black/15 bg-white px-4 py-3"
          />
          <FieldError msg={e.phone} />
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="adultOnLease" defaultChecked={v?.adultOnLease} className="mt-0.5 size-5 accent-accent" />
          <span>I&apos;m 18 or older and live in this building.</span>
        </label>
        <FieldError msg={e.adultOnLease} />
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="smsConsent" defaultChecked={v?.smsConsent} className="mt-0.5 size-5 accent-accent" />
          <span>
            Building Circles can text me about my circle (about 2 texts a week). Reply STOP
            anytime. Message and data rates may apply.
          </span>
        </label>
        <FieldError msg={e.smsConsent} />
      </fieldset>

      {state.message && <p className="font-medium text-accent">{state.message}</p>}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-accent px-6 py-4 text-lg font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : "I'm in"}
      </button>
    </form>
  );
}
