// The fixed choices shown at sign-up. Tap-only answers keep intake under
// two minutes and give the matcher clean inputs.

export const SLOTS = [
  { id: "mon_eve", label: "Mon evening" },
  { id: "tue_eve", label: "Tue evening" },
  { id: "wed_eve", label: "Wed evening" },
  { id: "thu_eve", label: "Thu evening" },
  { id: "fri_eve", label: "Fri evening" },
  { id: "sat_morn", label: "Sat morning" },
  { id: "sat_aft", label: "Sat afternoon" },
  { id: "sun_morn", label: "Sun morning" },
  { id: "sun_aft", label: "Sun afternoon" },
] as const;

export const INTERESTS = [
  { id: "supper", label: "Cooking and supper" },
  { id: "run", label: "Running or walking" },
  { id: "games", label: "Board and card games" },
  { id: "build", label: "Fixing and making things" },
  { id: "books", label: "Books and ideas" },
  { id: "garden", label: "Plants and gardening" },
  { id: "sport", label: "Pickup sports" },
  { id: "volunteer", label: "Volunteering nearby" },
] as const;

export type SlotId = (typeof SLOTS)[number]["id"];
export type InterestId = (typeof INTERESTS)[number]["id"];

export const slotLabel = (id: string) => SLOTS.find((s) => s.id === id)?.label ?? id;
export const interestLabel = (id: string) =>
  INTERESTS.find((i) => i.id === id)?.label ?? id;

/** Neighbor-card prompts: one short answer that gives people something to ask you about. */
export const PROMPTS = [
  { id: "teach", label: "Something I could teach you in 10 minutes" },
  { id: "dish", label: "The dish I'd bring to a potluck" },
  { id: "spot", label: "My favorite spot within walking distance" },
  { id: "before", label: "Before this building, I lived in" },
  { id: "opinion", label: "My most controversial food opinion" },
  { id: "saturday", label: "A perfect Saturday looks like" },
  { id: "learning", label: "Something I'm trying to get better at" },
] as const;

export const promptLabel = (id: string | null) => PROMPTS.find((p) => p.id === id)?.label ?? null;

/**
 * One question per night. Members answer before the night and only see the
 * others' answers once they've answered, which gives the group something to
 * talk about when they arrive.
 */
export const WEEKLY_QUESTIONS = [
  "What's the best thing you've eaten in this neighborhood?",
  "What's a skill you have that would surprise people?",
  "What did you want to be when you were 10?",
  "What's one thing you'd change about this building?",
  "What's a small thing that made your week better?",
  "What's a place you'd take a visitor in this city?",
  "What should this circle do together one night next season?",
  "What will you remember most from these eight nights?",
] as const;

export const questionFor = (night: number) => WEEKLY_QUESTIONS[(night - 1) % WEEKLY_QUESTIONS.length];
