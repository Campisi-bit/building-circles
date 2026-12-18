import { describe, expect, it } from "vitest";
import { normalizePhone, parseSignupForm } from "../signup";

function form(fields: Record<string, string | string[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const item of Array.isArray(v) ? v : [v]) f.append(k, item);
  }
  return f;
}

const valid = {
  firstName: "  Maria ",
  phone: "(805) 555-0142",
  floor: "4",
  availability: ["tue_eve", "thu_eve"],
  interests: ["supper", "games"],
  canBring: "I can cook",
  willingToHost: "on",
  adultOnLease: "on",
  smsConsent: "on",
};

describe("normalizePhone", () => {
  it("accepts 10 and 11 digit US numbers", () => {
    expect(normalizePhone("805-555-0142")).toBe("+18055550142");
    expect(normalizePhone("1 (805) 555 0142")).toBe("+18055550142");
  });
  it("rejects anything else", () => {
    expect(normalizePhone("555-0142")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
});

describe("parseSignupForm", () => {
  it("parses a complete sign-up", () => {
    const r = parseSignupForm(form(valid));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data).toMatchObject({
      firstName: "Maria",
      phone: "+18055550142",
      floor: 4,
      availability: ["tue_eve", "thu_eve"],
      interests: ["supper", "games"],
      willingToHost: true,
    });
  });

  it("treats a blank floor and blank contribution as not given", () => {
    const r = parseSignupForm(form({ ...valid, floor: "", canBring: "" }));
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.floor).toBeUndefined();
      expect(r.data.canBring).toBeUndefined();
    }
  });

  it("requires consent, adulthood, a time and an interest", () => {
    const { smsConsent, adultOnLease, ...rest } = valid;
    void smsConsent;
    void adultOnLease;
    const r = parseSignupForm(form({ ...rest, availability: [], interests: [] }));
    expect(r.success).toBe(false);
    if (r.success) return;
    const paths = r.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(
      expect.arrayContaining(["availability", "interests", "adultOnLease", "smsConsent"]),
    );
  });

  it("rejects unknown options and more than three interests", () => {
    expect(parseSignupForm(form({ ...valid, availability: ["3am"] })).success).toBe(false);
    expect(
      parseSignupForm(form({ ...valid, interests: ["supper", "games", "run", "books"] })).success,
    ).toBe(false);
  });
});
