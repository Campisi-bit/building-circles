# Building Circles

Six to ten of your neighbors, one night a week, downstairs.

Landlords pay; residents join free by scanning a QR code in their lobby. Residents are matched into small circles of neighbors who meet weekly in the building, led by a resident host.

## What's built (first slice)

- **Building page** (`/b/<building>`): how many neighbors have joined, circles with open seats, and a join button.
- **Two-minute sign-up** (`/b/<building>/join`): when you're free, what you'd enjoy, what you can bring, willingness to host, first name, floor, phone, 18+ and text-message consent. Signing up again with the same phone updates your answers.
- **Admin** (`/admin`, password protected): add buildings, see sign-ups, hosts, reach and the most popular times, and print a QR poster for the lobby.

Privacy choices built in from the start: floor is stored, never unit number; the landlord-facing view will only ever show totals.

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

## Next slices

1. Matcher: form circles of 8 to 10 from sign-ups (time, interest, at least one host).
2. Texts via Twilio: circle reveal, weekly reminder with each person's small job, check-in.
3. Host tools: run sheet, nudge list, AI-drafted plans for the first four nights.
4. Landlord dashboard: aggregate only, groups under 5 hidden.
