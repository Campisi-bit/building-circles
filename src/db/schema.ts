import {
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const buildings = pgTable("buildings", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  city: text("city"),
  clubroom: text("clubroom").notNull().default("Clubroom"),
  units: integer("units"),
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
    willingToHost: boolean("willing_to_host").notNull().default(false),
    smsConsentAt: timestamp("sms_consent_at", { withTimezone: true }).notNull(),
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
  hostId: uuid("host_id").references(() => residents.id, { onDelete: "set null" }),
  status: text("status", { enum: ["forming", "active", "graduated", "ended"] })
    .notNull()
    .default("forming"),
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
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.circleId, t.residentId] })],
);

export const meetings = pgTable("meetings", {
  id: uuid("id").primaryKey().defaultRandom(),
  circleId: uuid("circle_id")
    .notNull()
    .references(() => circles.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  plan: text("plan"),
});

export const attendance = pgTable(
  "attendance",
  {
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    residentId: uuid("resident_id")
      .notNull()
      .references(() => residents.id, { onDelete: "cascade" }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.residentId] })],
);

export type Building = typeof buildings.$inferSelect;
export type Resident = typeof residents.$inferSelect;
