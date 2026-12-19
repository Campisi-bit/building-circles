import { randomBytes } from "node:crypto";
import {
  type AnyPgColumn,
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** URL-safe random secret for links that stand in for a login. */
export function randomToken(): string {
  return randomBytes(18).toString("base64url");
}

export const buildings = pgTable("buildings", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  city: text("city"),
  clubroom: text("clubroom").notNull().default("Clubroom"),
  units: integer("units"),
  /** IANA time zone used for meeting times, e.g. America/Denver. */
  timezone: text("timezone").notNull().default("America/Los_Angeles"),
  /** Secret for the landlord's read-only dashboard link. */
  dashboardToken: text("dashboard_token")
    .notNull()
    .unique()
    .$defaultFn(() => randomToken()),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Privacy: we store floor, never unit number, so circles can mix floors
// without the data revealing where anyone lives.
export const residents = pgTable(
  "residents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    buildingId: uuid("building_id")
      .notNull()
      .references(() => buildings.id, { onDelete: "cascade" }),
    firstName: text("first_name").notNull(),
    phone: text("phone").notNull(),
    floor: integer("floor"),
    availability: text("availability").array().notNull(),
    interests: text("interests").array().notNull(),
    canBring: text("can_bring"),
    /** A fun "neighbor card" answer shown to circle-mates, e.g. "Something I could teach you in 10 minutes". */
    promptId: text("prompt_id"),
    promptAnswer: text("prompt_answer"),
    /** Public code for this resident's invite link. Not a secret, unlike accessToken. */
    inviteCode: text("invite_code")
      .notNull()
      .unique()
      .$defaultFn(() => randomBytes(5).toString("base64url")),
    /** The neighbor whose invite link brought this resident, if any. */
    invitedById: uuid("invited_by_id").references((): AnyPgColumn => residents.id, { onDelete: "set null" }),
    willingToHost: boolean("willing_to_host").notNull().default(false),
    smsConsentAt: timestamp("sms_consent_at", { withTimezone: true }).notNull(),
    /** Set when the resident texts STOP. We never text them again after that. */
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    /** Secret for the resident's personal circle link (no passwords to remember). */
    accessToken: text("access_token")
      .notNull()
      .unique()
      .$defaultFn(() => randomToken()),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("residents_building_phone").on(t.buildingId, t.phone)],
);

export const circles = pgTable("circles", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id")
    .notNull()
    .references(() => buildings.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  activity: text("activity").notNull(),
  slot: text("slot").notNull(),
  room: text("room"),
  /** Local start time, "HH:MM". */
  startTime: text("start_time").notNull().default("19:00"),
  hostId: uuid("host_id").references(() => residents.id, { onDelete: "set null" }),
  status: text("status", { enum: ["forming", "active", "graduated", "ended"] })
    .notNull()
    .default("forming"),
  graduatedAt: timestamp("graduated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const circleMembers = pgTable(
  "circle_members",
  {
    circleId: uuid("circle_id")
      .notNull()
      .references(() => circles.id, { onDelete: "cascade" }),
    residentId: uuid("resident_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["member", "host", "cohost"] }).notNull().default("member"),
    /** Member agreed to let circle-mates see their phone number (offered from week 6). */
    shareContact: boolean("share_contact").notNull().default(false),
    /** Meeting number after which the host was last nudged about this member. */
    nudgedAfterMeeting: integer("nudged_after_meeting"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.circleId, t.residentId] })],
);

export const meetings = pgTable("meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  circleId: uuid("circle_id")
    .notNull()
    .references(() => circles.id, { onDelete: "cascade" }),
  /** 1 for the first meeting of the circle, 2 for the second, and so on. */
  number: integer("number").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  plan: text("plan"),
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  checkinSentAt: timestamp("checkin_sent_at", { withTimezone: true }),
});

export const rsvps = pgTable(
  "rsvps",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    residentId: uuid("resident_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
    going: boolean("going").notNull(),
    bringing: text("bringing"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.residentId] })],
);

/** "Who did you see?" A check-in by `residentId` naming `seenId`. */
export const sightings = pgTable(
  "sightings",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    residentId: uuid("resident_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
    seenId: uuid("seen_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.residentId, t.seenId] })],
);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "cascade" }),
  residentId: uuid("resident_id").references(() => residents.id, { onDelete: "set null" }),
  direction: text("direction", { enum: ["out", "in"] }).notNull(),
  kind: text("kind").notNull(),
  phone: text("phone").notNull(),
  body: text("body").notNull(),
  /** "test" means it went to the test outbox instead of a real phone. */
  status: text("status", { enum: ["sent", "test", "failed", "received", "skipped"] }).notNull(),
  providerId: text("provider_id"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Answers to a night's "question of the week", visible to the circle once you answer too. */
export const answers = pgTable(
  "answers",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    residentId: uuid("resident_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** Held back from the circle because it needs a person to look at it first. */
    hidden: boolean("hidden").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.residentId] })],
);

/** Messages a human must look at, such as possible crisis language. */
export const alerts = pgTable("alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  buildingId: uuid("building_id").references(() => buildings.id, { onDelete: "cascade" }),
  residentId: uuid("resident_id").references(() => residents.id, { onDelete: "set null" }),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["crisis", "safety"] }).notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});


export type Building = typeof buildings.$inferSelect;
export type Resident = typeof residents.$inferSelect;
export type Circle = typeof circles.$inferSelect;
export type Meeting = typeof meetings.$inferSelect;
