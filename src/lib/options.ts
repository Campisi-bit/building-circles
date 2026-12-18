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
