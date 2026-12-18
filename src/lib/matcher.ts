import { slotLabel } from "./options";

/**
 * The matcher forms circles from sign-ups. It is plain, deterministic code:
 * the same sign-ups always give the same circles, and no AI decides who
 * meets whom. It never looks at anything but time, interest, floor and
 * willingness to host.
 */

export type MatchCandidate = {
  id: string;
  availability: string[];
  interests: string[];
  floor: number | null;
  willingToHost: boolean;
};

export type ProposedCircle = {
  slot: string;
  activity: string;
  name: string;
  hostId: string;
  memberIds: string[]; // includes the host
};

export type MatchOptions = {
  /** Fewest people worth starting a circle with (we expect some no-shows). */
  minSize: number;
  /** Hard cap on circle size. */
  maxSize: number;
};

export const DEFAULT_MATCH_OPTIONS: MatchOptions = { minSize: 6, maxSize: 10 };

const ACTIVITY_NAMES: Record<string, string> = {
  supper: "supper",
  run: "run crew",
  games: "game night",
  build: "build night",
  books: "book circle",
  garden: "garden crew",
  sport: "pickup games",
  volunteer: "volunteer crew",
};

export function circleName(slot: string, activity: string): string {
  const day = slotLabel(slot).replace(" evening", "");
  return `${day} ${ACTIVITY_NAMES[activity] ?? activity}`;
}

const fits = (c: MatchCandidate, slot: string, activity: string) =>
  c.availability.includes(slot) && c.interests.includes(activity);

/** How many (time, interest) combinations someone fits. Fewer = harder to place. */
const flexibility = (c: MatchCandidate) => c.availability.length * c.interests.length;

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Pick up to `count` people, preferring the hardest to place, and spreading
 * across floors so circles mix the building rather than one hallway.
 */
function pickMembers(pool: MatchCandidate[], count: number, startFloors: Map<string, number>) {
  const floors = new Map(startFloors);
  const remaining = [...pool];
  const chosen: MatchCandidate[] = [];
  while (chosen.length < count && remaining.length > 0) {
    remaining.sort((a, b) => {
      const fa = floors.get(String(a.floor)) ?? 0;
      const fb = floors.get(String(b.floor)) ?? 0;
      return flexibility(a) - flexibility(b) || fa - fb || byId(a, b);
    });
    // Among the least flexible people, take the one from the least-used floor.
    const minFlex = flexibility(remaining[0]);
    const tier = remaining.filter((c) => flexibility(c) === minFlex);
    tier.sort((a, b) => {
      const fa = floors.get(String(a.floor)) ?? 0;
      const fb = floors.get(String(b.floor)) ?? 0;
      return fa - fb || byId(a, b);
    });
    const next = tier[0];
    chosen.push(next);
    remaining.splice(remaining.indexOf(next), 1);
    floors.set(String(next.floor), (floors.get(String(next.floor)) ?? 0) + 1);
  }
  return chosen;
}

export type MatchResult = {
  circles: ProposedCircle[];
  unmatchedIds: string[];
};

export function matchCircles(
  candidates: MatchCandidate[],
  options: MatchOptions = DEFAULT_MATCH_OPTIONS,
): MatchResult {
  const { minSize, maxSize } = options;
  if (minSize < 2 || maxSize < minSize) throw new Error("Invalid circle size options");

  const unassigned = new Map(candidates.map((c) => [c.id, c]));
  const circles: ProposedCircle[] = [];

  const pairs = new Set<string>();
  for (const c of candidates)
    for (const s of c.availability) for (const a of c.interests) pairs.add(`${s}|${a}`);
  const pairList = [...pairs].sort();

  // Greedy: keep forming the circle with the most eligible people that also
  // has a willing host, until no (time, interest) pair can fill a circle.
  for (;;) {
    let best: { slot: string; activity: string; pool: MatchCandidate[] } | null = null;
    for (const key of pairList) {
      const [slot, activity] = key.split("|");
      const pool = [...unassigned.values()].filter((c) => fits(c, slot, activity));
      if (pool.length < minSize || !pool.some((c) => c.willingToHost)) continue;
      if (!best || pool.length > best.pool.length) best = { slot, activity, pool };
    }
    if (!best) break;

    const { slot, activity, pool } = best;
    // If the pool can fill two circles, size this one to leave a viable second.
    const hosts = pool.filter((c) => c.willingToHost);
    let size = Math.min(maxSize, pool.length);
    if (pool.length > maxSize && hosts.length >= 2) {
      const circlesNeeded = Math.ceil(pool.length / maxSize);
      size = Math.min(maxSize, Math.ceil(pool.length / circlesNeeded));
    }

    hosts.sort((a, b) => flexibility(a) - flexibility(b) || byId(a, b));
    const host = hosts[0];
    // Keep other willing hosts free to lead their own circles: fill with
    // non-hosts first and use extra hosts only if there aren't enough.
    const startFloors = new Map([[String(host.floor), 1]]);
    const nonHosts = pickMembers(pool.filter((c) => !c.willingToHost), size - 1, startFloors);
    const spareHosts = pickMembers(
      hosts.filter((c) => c.id !== host.id),
      size - 1 - nonHosts.length,
      startFloors,
    );
    const members = [host, ...nonHosts, ...spareHosts];
    for (const m of members) unassigned.delete(m.id);
    circles.push({
      slot,
      activity,
      name: circleName(slot, activity),
      hostId: host.id,
      memberIds: members.map((m) => m.id),
    });
  }

  // Second pass: place leftovers into any new circle they fit that has room.
  for (const c of [...unassigned.values()].sort(byId)) {
    const home = circles
      .filter((p) => p.memberIds.length < maxSize && fits(c, p.slot, p.activity))
      .sort((a, b) => a.memberIds.length - b.memberIds.length)[0];
    if (home) {
      home.memberIds.push(c.id);
      unassigned.delete(c.id);
    }
  }

  return { circles, unmatchedIds: [...unassigned.keys()].sort() };
}
