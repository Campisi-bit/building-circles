import { describe, expect, it } from "vitest";
import { circleName, matchCircles, type MatchCandidate } from "../matcher";

let n = 0;
function person(p: Partial<MatchCandidate> = {}): MatchCandidate {
  n += 1;
  return {
    id: `r${String(n).padStart(3, "0")}`,
    availability: ["thu_eve"],
    interests: ["supper"],
    floor: (n % 6) + 1,
    willingToHost: false,
    ...p,
  };
}

function allIds(result: ReturnType<typeof matchCircles>) {
  return [...result.circles.flatMap((c) => c.memberIds), ...result.unmatchedIds];
}

describe("circleName", () => {
  it("reads naturally", () => {
    expect(circleName("thu_eve", "supper")).toBe("Thu supper");
    expect(circleName("sat_morn", "run")).toBe("Sat morning run crew");
  });
});

describe("matchCircles", () => {
  it("forms one circle with a host when enough people share a time and interest", () => {
    const people = [person({ willingToHost: true }), ...Array.from({ length: 6 }, () => person())];
    const r = matchCircles(people);
    expect(r.circles).toHaveLength(1);
    const [c] = r.circles;
    expect(c.memberIds).toHaveLength(7);
    expect(c.memberIds).toContain(c.hostId);
    expect(people.find((p) => p.id === c.hostId)?.willingToHost).toBe(true);
    expect(r.unmatchedIds).toEqual([]);
  });

  it("never forms a circle without a willing host", () => {
    const r = matchCircles(Array.from({ length: 12 }, () => person()));
    expect(r.circles).toHaveLength(0);
    expect(r.unmatchedIds).toHaveLength(12);
  });

  it("never forms a circle below the minimum size", () => {
    const r = matchCircles([person({ willingToHost: true }), ...Array.from({ length: 4 }, () => person())]);
    expect(r.circles).toHaveLength(0);
  });

  it("caps circles at the maximum and splits big pools evenly when there are two hosts", () => {
    const people = [
      person({ willingToHost: true }),
      person({ willingToHost: true }),
      ...Array.from({ length: 14 }, () => person()),
    ];
    const r = matchCircles(people);
    expect(r.circles).toHaveLength(2);
    expect(r.circles.map((c) => c.memberIds.length).sort()).toEqual([8, 8]);
    expect(new Set(r.circles.map((c) => c.hostId)).size).toBe(2);
  });

  it("only puts people in circles that fit their time and interest", () => {
    const people = [
      person({ willingToHost: true }),
      ...Array.from({ length: 6 }, () => person()),
      person({ availability: ["mon_eve"] }),
      person({ interests: ["run"] }),
    ];
    const r = matchCircles(people);
    for (const c of r.circles) {
      for (const id of c.memberIds) {
        const p = people.find((x) => x.id === id)!;
        expect(p.availability).toContain(c.slot);
        expect(p.interests).toContain(c.activity);
      }
    }
    expect(r.unmatchedIds).toHaveLength(2);
  });

  it("places everyone exactly once", () => {
    const slots = ["tue_eve", "thu_eve", "sat_morn"];
    const interests = ["supper", "games", "run"];
    const people = Array.from({ length: 60 }, (_, i) =>
      person({
        availability: [slots[i % 3], slots[(i + 1) % 3]],
        interests: [interests[i % 3]],
        willingToHost: i % 7 === 0,
      }),
    );
    const r = matchCircles(people);
    const ids = allIds(r);
    expect(ids).toHaveLength(60);
    expect(new Set(ids).size).toBe(60);
    for (const c of r.circles) {
      expect(c.memberIds.length).toBeGreaterThanOrEqual(6);
      expect(c.memberIds.length).toBeLessThanOrEqual(10);
    }
    expect(r.circles.length).toBeGreaterThanOrEqual(4);
  });

  it("is deterministic regardless of input order", () => {
    const people = [person({ willingToHost: true }), ...Array.from({ length: 9 }, () => person())];
    const a = matchCircles(people);
    const b = matchCircles([...people].reverse());
    expect(a).toEqual(b);
  });

  it("spreads members across floors", () => {
    const people = [
      person({ willingToHost: true, floor: 1 }),
      ...Array.from({ length: 6 }, () => person({ floor: 1 })),
      ...Array.from({ length: 6 }, (_, i) => person({ floor: 2 + i })),
    ];
    const r = matchCircles(people, { minSize: 6, maxSize: 7 });
    const floors = r.circles[0].memberIds.map((id) => people.find((p) => p.id === id)!.floor);
    expect(new Set(floors).size).toBeGreaterThanOrEqual(6);
  });
});
