import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getDb } from "@/db";
import { memberView, type MemberView } from "@/lib/member-view";
import { interestLabel, promptLabel } from "@/lib/options";
import { formatMeeting } from "@/lib/time";
import { PlanEditor } from "./plan-editor";
import {
  answer,
  checkin,
  graduate,
  rsvp,
  sendMissYou,
  setCohost,
  setShareContact,
} from "./actions";

export const metadata = { robots: { index: false } };

export default function CirclePage({ params }: PageProps<"/c/[token]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading your circle…</p>}>
      <Circle params={params} />
    </Suspense>
  );
}

const card = "rounded-2xl border border-black/10 bg-white p-5 space-y-3";
const primary = "rounded-xl bg-accent px-4 py-3 font-semibold text-white";
const secondary = "rounded-xl border border-black/15 px-4 py-3 font-semibold";

async function Circle({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const view = await memberView(await getDb(), token);
  if (!view) notFound();
  if (!view.circle) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">{view.building.name}</p>
        <h1 className="text-3xl font-bold">Hi {view.me.firstName}, you&apos;re on the list.</h1>
        <p className="text-muted">We&apos;ll text you as soon as your circle is ready.</p>
      </div>
    );
  }
  return <CircleView v={view as Extract<MemberView, { members: unknown }>} token={token} />;
}

function CircleView({ v, token }: { v: Extract<MemberView, { members: unknown }>; token: string }) {
  const tz = v.building.timezone;
  const host = v.members.find((m) => m.role === "host");
  const nightsDone = v.past.length;
  const done = v.circle.status === "graduated" || v.circle.status === "ended";

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold uppercase tracking-wide text-accent">{v.building.name}</p>
        <h1 className="text-3xl font-bold">{v.circle.name}</h1>
        <p className="text-muted">
          {v.circle.room ?? v.building.clubroom}
          {host ? ` · hosted by ${host.id === v.me.id ? "you" : host.firstName}` : ""}
          {v.circle.status === "active" ? ` · night ${Math.min(nightsDone + 1, v.meetings.length)} of ${v.meetings.length}` : ""}
        </p>
        {v.meetings.length > 0 && (
          <div className="flex gap-1.5 pt-1" aria-label={`${nightsDone} of ${v.meetings.length} nights so far`}>
            {v.meetings.map((m) => (
              <div
                key={m.id}
                title={`Night ${m.number}`}
                className={`h-2.5 flex-1 rounded-full ${m.startsAt <= new Date() ? "bg-accent" : m.id === v.next?.id ? "bg-accent/40" : "bg-black/10"}`}
              />
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2 text-sm">
          {v.streak > 0 && <span className="rounded-full bg-accent/10 px-3 py-1 text-accent">{v.streak} {v.streak === 1 ? "week" : "weeks"} in a row together</span>}
          {v.neighbors > 0 && <span className="rounded-full bg-black/5 px-3 py-1">You know {v.neighbors} {v.neighbors === 1 ? "neighbor" : "neighbors"} here</span>}
        </div>
      </header>

      {v.circle.status === "forming" && (
        <section className={card}>
          <p className="font-semibold">Your circle is forming.</p>
          <p className="text-muted">We&apos;ll text you the first night soon.</p>
        </section>
      )}

      {v.checkinOpen && !v.checkedIn && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Who did you see on night {v.checkinOpen.number}?</h2>
          <form action={checkin.bind(null, token, v.checkinOpen.id)} className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {v.members.filter((m) => m.id !== v.me.id).map((m) => (
                <label key={m.id} className="cursor-pointer rounded-full border border-black/15 px-4 py-2 has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white">
                  <input type="checkbox" name="seen" value={m.id} className="sr-only" />
                  {m.firstName}
                </label>
              ))}
            </div>
            <button className={primary}>I was there</button>
          </form>
          <p className="text-xs text-muted">This is how your circle keeps its streak. It stays inside your circle.</p>
        </section>
      )}
      {v.checkinOpen && v.checkedIn && (
        <p className="rounded-2xl bg-accent/10 p-4 text-accent">Thanks for checking in for night {v.checkinOpen.number}.</p>
      )}

      {v.next && v.circle.status === "active" && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Night {v.next.number}: {formatMeeting(v.next.startsAt, tz)}</h2>
          {v.next.plan ? (
            <pre className="whitespace-pre-wrap font-sans text-sm">{v.next.plan}</pre>
          ) : (
            <p className="text-sm text-muted">{v.isHost ? "No plan yet. Draft one below." : "The host will share the plan."}</p>
          )}
          <p className="text-sm">
            {v.going.length > 0
              ? `${v.going.slice(0, 3).map((m) => m.firstName).join(", ")}${v.going.length > 3 ? ` and ${v.going.length - 3} others` : ""} ${v.going.length === 1 ? "is" : "are"} in.`
              : "Be the first to say you're coming."}
          </p>
          {v.bringing.length > 0 && (
            <p className="text-sm text-muted">Bringing: {v.bringing.map((b) => `${b.name} (${b.item})`).join(", ")}</p>
          )}
          <form action={rsvp.bind(null, token, v.next.id)} className="space-y-2">
            <input name="bringing" maxLength={80} defaultValue={v.myRsvp?.bringing ?? ""} placeholder="I'll bring… (optional)" className="w-full rounded-xl border border-black/15 px-4 py-3" />
            <div className="flex gap-2">
              <button name="going" value="yes" className={v.myRsvp?.going ? primary : secondary}>I&apos;m coming</button>
              <button name="going" value="no" className={v.myRsvp && !v.myRsvp.going ? primary : secondary}>Can&apos;t make it</button>
            </div>
          </form>
        </section>
      )}

      {v.question && (
        <section className={card + " bg-accent/5"}>
          <p className="text-sm font-semibold uppercase tracking-wide text-accent">Night {v.question.night} question</p>
          <h2 className="text-xl font-semibold">{v.question.text}</h2>
          {v.question.mine ? (
            <>
              <p className="text-sm"><span className="font-medium">You:</span> {v.question.mine}</p>
              {v.question.answers.length > 0 ? (
                <ul className="space-y-2">
                  {v.question.answers.map((a, i) => (
                    <li key={i} className="rounded-xl bg-white p-3 text-sm">
                      <span className="font-medium">{a.name}:</span> {a.body}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">You&apos;re first. Your circle will see your answer when they answer.</p>
              )}
            </>
          ) : (
            <form action={answer.bind(null, token, v.question.meetingId)} className="space-y-2">
              <p className="text-sm text-muted">
                {v.question.answeredCount > 0
                  ? `${v.question.answeredCount} ${v.question.answeredCount === 1 ? "neighbor has" : "neighbors have"} answered. Answer to see what they said.`
                  : "Answer first, then see what everyone else says. Great thing to talk about on the night."}
              </p>
              <input name="answer" required maxLength={200} className="w-full rounded-xl border border-black/15 bg-white px-4 py-3" placeholder="Your answer" />
              <button className={primary}>Answer and see theirs</button>
            </form>
          )}
        </section>
      )}

      {v.isHost && v.circle.status === "active" && <HostTools v={v} token={token} />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Meet your circle</h2>
        <ul className="grid grid-cols-2 gap-3">
          {v.members.map((m) => (
            <li key={m.id} className="space-y-1 rounded-2xl bg-white p-4 ring-1 ring-black/10">
              <div className="flex items-center gap-2">
                <span className="flex size-9 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent">
                  {m.firstName.slice(0, 1).toUpperCase()}
                </span>
                <span className="font-semibold leading-tight">
                  {m.firstName}
                  {m.id === v.me.id && <span className="font-normal text-muted"> (you)</span>}
                  <span className="block text-xs font-normal text-muted">
                    {m.role === "host" ? "Host" : m.role === "cohost" ? "Co-host" : "Neighbor"}
                    {m.floor != null && ` · floor ${m.floor}`}
                  </span>
                </span>
              </div>
              {m.promptId && m.promptAnswer ? (
                <p className="text-sm">
                  <span className="block text-xs text-muted">{promptLabel(m.promptId)}</span>
                  {m.promptAnswer}
                </p>
              ) : (
                <p className="text-xs text-muted">Into {m.interests.slice(0, 2).map((i) => interestLabel(i).toLowerCase()).join(" and ")}</p>
              )}
              {m.canBring && <p className="text-xs text-muted">Can bring: {m.canBring}</p>}
              {done && m.shareContact && m.id !== v.me.id && (
                <a className="text-sm text-accent underline" href={`sms:${m.phone}`}>{m.phone}</a>
              )}
            </li>
          ))}
        </ul>
        {(nightsDone >= 5 || done) && (
          <form action={setShareContact.bind(null, token, !v.members.find((m) => m.id === v.me.id)?.shareContact)}>
            <button className="text-sm text-accent underline">
              {v.members.find((m) => m.id === v.me.id)?.shareContact
                ? "Stop sharing my number with my circle"
                : "Share my number with my circle when the season ends"}
            </button>
          </form>
        )}
      </section>

      {done && (
        <section className={card}>
          <h2 className="text-lg font-semibold">Your circle made it</h2>
          <p>
            {v.circle.status === "graduated"
              ? "You're running on your own now. Keep the night, keep the room, rotate who hosts."
              : "This season is over. Thank you for showing up for your neighbors."}
          </p>
        </section>
      )}

      <p className="text-center text-xs text-muted">Your landlord only sees totals, never names or who came. Reply STOP to any text to opt out.</p>
    </div>
  );
}

function HostTools({ v, token }: { v: Extract<MemberView, { members: unknown }>; token: string }) {
  const cohost = v.members.find((m) => m.role === "cohost");
  return (
    <section className={card + " border-accent/30"}>
      <h2 className="text-lg font-semibold">Host tools</h2>

      {v.next && (
        <div className="space-y-2">
          <p className="font-medium">Plan for night {v.next.number}</p>
          <PlanEditor token={token} meetingId={v.next.id} saved={v.next.plan ?? ""} />
        </div>
      )}

      {v.missingTwice.length > 0 && (
        <div className="space-y-2">
          <p className="font-medium">Missed the last two nights</p>
          {v.missingTwice.map((m) => (
            <form key={m.id} action={sendMissYou.bind(null, token, m.id)} className="flex items-center justify-between">
              <span>{m.firstName}</span>
              <button className="text-sm text-accent underline">Send a &quot;we missed you&quot; text from you</button>
            </form>
          ))}
        </div>
      )}

      {v.myRole === "host" && (
        <form action={setCohost} className="space-y-2">
          <input type="hidden" name="token" value={token} />
          <label className="block font-medium" htmlFor="cohost">
            Co-host {v.past.length >= 5 && !cohost && <span className="text-accent">(pick one so the circle keeps going)</span>}
          </label>
          <div className="flex gap-2">
            <select key={cohost?.id ?? "none"} id="cohost" name="cohost" defaultValue={cohost?.id ?? ""} className="flex-1 rounded-xl border border-black/15 px-3 py-2">
              <option value="" disabled>Choose a neighbor</option>
              {v.members.filter((m) => m.role !== "host").map((m) => (
                <option key={m.id} value={m.id}>{m.firstName}</option>
              ))}
            </select>
            <button className={secondary}>Save</button>
          </div>
        </form>
      )}

      {v.graduationReady && (
        <form action={graduate.bind(null, token)} className="space-y-2">
          <p className="font-medium">The season is done. What does your circle want?</p>
          <div className="flex gap-2">
            <button name="choice" value="continue" className={primary}>Keep meeting on our own</button>
            <button name="choice" value="end" className={secondary}>End the season</button>
          </div>
        </form>
      )}
    </section>
  );
}
