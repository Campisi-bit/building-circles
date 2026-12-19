# Building Circles

Six to ten of your neighbors, one night a week, downstairs.

Landlords pay; residents join free by scanning a QR code in their lobby. Residents are matched into small circles of neighbors who meet weekly in the building, led by a resident host.

## What's built (version 1)

- **Building page and sign-up** (`/b/<building>`): a QR code in the lobby leads to a two-minute sign-up: when you're free, what you'd enjoy, what you can bring, willingness to host, first name, floor, phone, 18+ and text consent.
- **Matcher** (`/admin/<building>/circles`): forms circles of 6 to 10 who share a night and an interest, each with a willing host, mixing floors. The founder reviews and starts each circle, which schedules 8 weekly nights and texts everyone.
- **Texts** (Twilio): circle reveal, a reminder the day before ("reply Y"), and a "who did you see?" check-in after each night. Replies of Y/N RSVP, STOP opts out, and any message that sounds like a crisis or safety issue gets crisis numbers and alerts the founder. The texting line never chats.
- **Circle page** (`/c/<private link>`): the next night, who's coming and what they're bringing, RSVP, check-in, the circle's streak and how many neighbors you know.
- **Host tools** (same page, for the host): a session plan drafted by Claude (or a built-in plan) that stays private until the host saves it, a list of anyone who missed two nights with a one-tap "we missed you" text, picking a co-host, and at the end of week 8, choosing to keep meeting or end the season.
- **Hooks that pull people in:** a lobby page with a live "forming now" meter for each night and interest, an invite link on the "you're in" page that shows who invited you, a one-line neighbor card ("Something I could teach you in 10 minutes") on sign-up, a reveal text that teases a circle-mate's card, member cards on the circle page, and a question for each night that you answer to see everyone else's answers. Worrying answers are held back and flagged to a person.
- **Landlord dashboard** (`/d/<private link>`, linked from admin): building-wide totals only. Any number based on fewer than 5 people is hidden.
- **Admin** (`/admin`, password protected): buildings, sign-ups, popular times, QR poster, circles, the text log and safety alerts.

Privacy rules: floor is stored, never unit number; the landlord never sees names or attendance; opted-out residents are never texted; phone numbers are shared inside a circle only by choice, after the season.

## Run it locally

```bash
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD
npm run dev                  # http://localhost:3000/admin
```

With no `DATABASE_URL`, the app uses an embedded Postgres (PGlite) stored in `.data/`, so there's nothing else to install. Migrations run automatically on first request.

## Checks

```bash
npm test          # unit and database tests
npm run typecheck
npm run lint
```

## Deploy

1. Create a Postgres database (Neon or Supabase) and a Vercel project from this repo.
2. Set the variables from `.env.example` in Vercel. `APP_URL` must be the public address, because it goes into texts and the Twilio signature check.
3. In Twilio, buy a number, register it for A2P 10DLC texting, and set its incoming-message webhook to `<APP_URL>/api/sms/inbound`.
4. `vercel.json` runs `/api/cron` every hour for reminders and check-ins. Vercel's free plan only runs cron jobs once a day, so use a paid plan or call the endpoint hourly from another scheduler with the `CRON_SECRET` header.

Without Twilio settings the app still works end to end: every text lands in the test outbox at `/admin/<building>/messages`. In production the inbound webhook refuses requests until Twilio is configured.
