import Anthropic from "@anthropic-ai/sdk";

/**
 * Session plans for hosts. With ANTHROPIC_API_KEY set, Claude drafts a plan
 * tailored to the circle; otherwise (or if the call fails) a built-in plan is
 * used. Either way the host edits it before anyone sees it, and the AI never
 * talks to residents.
 */

export type PlanInput = {
  activity: string;
  circleName: string;
  night: number;
  groupSize: number;
  /** What members said they can bring ("I can cook", "fix bikes"). */
  contributions: string[];
  room: string;
};

const OPENERS = [
  "Go around: name, how long you've lived here, and where you lived before.",
  "Go around: the best thing you ate this week.",
  "Go around: one thing you're looking forward to this month.",
  "Go around: a skill you'd like to learn, or teach.",
  "Go around: the most useful thing you know about this neighborhood.",
  "Go around: a small win from your week.",
  "Go around: a place you'd take a visitor in this city.",
  "Go around: what would make the next season of this circle even better?",
];

const CORE: Record<string, string[]> = {
  supper: [
    "Cook one simple dish together (tacos or pasta). Split jobs: chopping, cooking, setting up, cleanup.",
    "Potluck: everyone brings one thing. Host brings the main.",
    "Two people cook, everyone else sets up and cleans. Swap roles next week.",
  ],
  run: [
    "Easy 3-mile loop at talking pace. Nobody gets left behind; regroup at each corner.",
    "Run or walk to a nearby park and back. Faster folks loop back for the slowest.",
  ],
  games: [
    "Start with a quick team game (Codenames or charades), then one longer game.",
    "Each person teaches a game they know in 5 minutes. Play the group's favorite.",
  ],
  build: [
    "Fix-it night: everyone brings one broken thing. Pair up and fix what you can.",
    "Build one small thing together for the building (a book swap shelf, planter boxes).",
  ],
  books: [
    "Everyone brings a short piece (poem, article, chapter) to read aloud and talk about.",
    "Pick a short book together for next month; tonight, talk about what you're reading now.",
  ],
  garden: [
    "Pot herbs or plants for the clubroom or a windowsill. Share cuttings.",
    "Plan a small shared planter for the building; assign who waters which week.",
  ],
  sport: [
    "Pickup game for 45 minutes. Mix teams each round so nobody stays on the same side.",
  ],
  volunteer: [
    "Assemble care kits or sort donations for a local food bank.",
    "Plan one service outing for next month; pick a date and who calls the organizer.",
  ],
};

export function templatePlan(input: PlanInput): string {
  const core = CORE[input.activity] ?? CORE.supper;
  const lines = [
    `Night ${input.night}: ${input.circleName} (${input.room})`,
    `0:00 Welcome people at the door by name. Name tags if anyone is new.`,
    `0:05 ${OPENERS[(input.night - 1) % OPENERS.length]}`,
    `0:15 ${core[(input.night - 1) % core.length]}`,
    `1:15 Closing round: one thing you enjoyed tonight.`,
    `1:20 Next week's small jobs: who brings what, who sets up, who cleans.`,
  ];
  if (input.contributions.length > 0) {
    lines.push(`Ideas from the group: ${input.contributions.slice(0, 4).join("; ")}.`);
  }
  if (input.night === 1) lines.push("Tip: keep hands busy in the first 5 minutes. End on time, at 90 minutes.");
  if (input.night === 6) lines.push("Tonight, ask someone to co-host so the circle keeps going if you're away.");
  if (input.night === 8) lines.push("Last night of the season: decide together whether to keep going.");
  return lines.join("\n");
}

const SYSTEM =
  "You write short, practical session plans for volunteer hosts of small weekly neighbor groups that meet in person " +
  "in their apartment building. The goal is that the same 6 to 10 neighbors get to know each other through a shared task. " +
  "Write plain text only, no markdown. At most 8 short lines with clock offsets like '0:05'. Include: a welcome, one easy " +
  "opening question for a round, the main activity with jobs for several people, a closing round, and next week's small jobs. " +
  "Keep it inexpensive, alcohol-free and accessible to people of different ages and abilities. Never suggest phones or apps " +
  "during the session.";

let client: Anthropic | null = null;

export async function draftPlan(input: PlanInput): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) return templatePlan(input);
  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "low" },
      // If the request is declined, the API retries on a suitable model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content:
            `Circle: ${input.circleName}. Activity: ${input.activity}. Night ${input.night} of 8. ` +
            `${input.groupSize} people. Room: ${input.room}. ` +
            (input.contributions.length > 0
              ? `Members said they can bring: ${input.contributions.slice(0, 10).join("; ")}.`
              : "") +
            (input.night === 1 ? " This is the first time they meet: make the opening very easy." : "") +
            (input.night === 6 ? " Remind the host to ask someone to co-host." : "") +
            (input.night === 8 ? " This is the last night of the season: include deciding together whether to continue." : ""),
        },
      ],
    });
    if (response.stop_reason === "refusal") return templatePlan(input);
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return text ? text.slice(0, 2000) : templatePlan(input);
  } catch (err) {
    console.error("Plan draft failed; using the built-in plan", err instanceof Anthropic.APIError ? err.status : err);
    return templatePlan(input);
  }
}
