"use client";

import { useState, useTransition } from "react";
import { draftPlanAction, savePlan } from "./actions";

/** The host's plan box. A draft only fills the box; nobody sees it until the host saves. */
export function PlanEditor({ token, meetingId, saved }: { token: string; meetingId: string; saved: string }) {
  const [text, setText] = useState(saved);
  const [drafting, startDraft] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const dirty = text !== saved;

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={drafting}
        onClick={() =>
          startDraft(async () => {
            setError(null);
            try {
              setText(await draftPlanAction(token, meetingId));
            } catch {
              setError("Couldn't draft a plan just now. Try again in a minute.");
            }
          })
        }
        className="rounded-xl border border-black/15 px-4 py-3 font-semibold disabled:opacity-60"
      >
        {drafting ? "Drafting…" : saved ? "Draft a new plan" : "Draft a plan for me"}
      </button>
      {error && <p className="text-sm text-accent">{error}</p>}
      <form action={savePlan.bind(null, token, meetingId)} className="space-y-2">
        <textarea
          name="plan"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-xl border border-black/15 p-3 text-sm"
          placeholder="Write or edit the plan your circle will see."
        />
        <div className="flex items-center gap-3">
          <button disabled={!dirty} className="rounded-xl bg-accent px-4 py-3 font-semibold text-white disabled:opacity-50">
            Save plan
          </button>
          {dirty && <span className="text-sm text-muted">Only you can see this until you save.</span>}
        </div>
      </form>
    </div>
  );
}
