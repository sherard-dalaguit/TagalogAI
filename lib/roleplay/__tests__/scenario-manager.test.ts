import { describe, expect, it } from "vitest";
import { ScenarioManager, ScenarioManagerConfig } from "../scenario-manager";
import { PersonalScenario } from "../scenario-schema";
import { buildPersonalScenarioContext } from "@/lib/prompts/scenario-context";
import { buildSystemPrompt } from "@/lib/prompts/prompt-builder";

const testScenario: PersonalScenario = {
  kind: "personal",
  id: "test-date",
  title: "Test Date Night",
  tagline: "A test scenario.",
  category: "dating",
  location: "Bonifacio High Street",
  userRole: "on a second date",
  aiCharacter: {
    name: "Bianca",
    ageRange: "late 20s",
    relationshipToUser: "your date; you met two weeks ago",
    personality: ["dry humor", "direct", "observant"],
    speakingStyle: "Casual Taglish, teases lightly.",
    preferences: ["street food"],
    dislikes: ["interview-style questions"],
    boundaries: ["does not discuss her ex"],
    initialInterest: "moderate",
    talkingPoints: ["her cat is recovering from surgery"],
  },
  openingSituation: "You are deciding where to eat.",
  openingVariants: [
    "You're already seated and she's mid-story.",
    "She arrived late with a story about traffic.",
  ],
  initialMood: "relaxed but reserved",
  storyBeats: [
    { id: "b1", trigger: "turn-count", event: "It starts raining.", aiBehavior: "Suggest ducking into a cafe." },
    { id: "b2", trigger: "turn-count", event: "The restaurant has a long wait.", aiBehavior: "Get slightly impatient.", optionalUserChallenge: "the user must suggest an alternative" },
    { id: "b3", trigger: "conversation-stall", event: "She asks a personal but reasonable question.", aiBehavior: "Ask it with genuine curiosity." },
  ],
  endingCondition: "One of you has to head home; part warmly if the date went well.",
  difficulty: "intermediate",
  languageLevel: "mostly-tagalog",
};

/** random ≈ 1 makes the Fisher-Yates shuffle keep the original order. */
const keepOrder = () => 0.9999;

const orderedConfig: ScenarioManagerConfig = {
  beatCadence: [3, 2, 4],
  maxUserTurns: 40,
  beatsPerSession: 3,
  random: keepOrder,
};

function advance(manager: ScenarioManager, turns: number) {
  const directives = [];
  for (let i = 0; i < turns; i++) {
    const d = manager.recordUserTurn();
    if (d) directives.push(d);
  }
  return directives;
}

describe("ScenarioManager", () => {
  it("fires the first beat after the initial cadence, not immediately", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);

    expect(m.recordUserTurn()).toBeNull();
    expect(m.recordUserTurn()).toBeNull();
    const d = m.recordUserTurn(); // cadence[0] = 3
    expect(d?.type).toBe("introduce-beat");
    expect(d?.beat?.id).toBe("b1");
  });

  it("paces beats on the cadence cycle and never repeats a beat", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);
    const directives = advance(m, 12);

    const beatIds = directives
      .filter((d) => d.type === "introduce-beat")
      .map((d) => d.beat!.id);
    expect(beatIds).toEqual(["b1", "b2", "b3"]);
    expect(new Set(beatIds).size).toBe(beatIds.length);
  });

  it("draws only beatsPerSession beats from the pool, then concludes", () => {
    const m = new ScenarioManager(testScenario, { ...orderedConfig, beatsPerSession: 2 });
    const directives = advance(m, 20);

    const beats = directives.filter((d) => d.type === "introduce-beat");
    expect(beats).toHaveLength(2);
    expect(directives[directives.length - 1].type).toBe("conclude");
  });

  it("different randomness yields a different beat order", () => {
    const reversedish = new ScenarioManager(testScenario, {
      ...orderedConfig,
      random: () => 0,
    });
    const ordered = new ScenarioManager(testScenario, orderedConfig);

    const idsOf = (m: ScenarioManager) =>
      advance(m, 12)
        .filter((d) => d.type === "introduce-beat")
        .map((d) => d.beat!.id);

    expect(idsOf(ordered)).toEqual(["b1", "b2", "b3"]);
    expect(idsOf(reversedish)).not.toEqual(["b1", "b2", "b3"]);
  });

  it("concludes after all drawn beats are consumed and the next cadence elapses", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);
    const directives = advance(m, 20);

    const last = directives[directives.length - 1];
    expect(last.type).toBe("conclude");
    expect(last.directorNote).toContain("head home");
    expect(m.getState().concluded).toBe(true);
  });

  it("goes silent after concluding", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);
    advance(m, 20);
    expect(m.recordUserTurn()).toBeNull();
  });

  it("concludes at the max-turn safety stop even with unused beats", () => {
    const many = {
      ...testScenario,
      storyBeats: Array.from({ length: 50 }, (_, i) => ({
        id: `beat-${i}`,
        trigger: "turn-count" as const,
        event: `Event ${i}.`,
        aiBehavior: "React.",
      })),
    };
    const m = new ScenarioManager(many, {
      beatCadence: [3],
      maxUserTurns: 10,
      beatsPerSession: 50,
      random: keepOrder,
    });
    const directives = advance(m, 10);

    expect(directives[directives.length - 1].type).toBe("conclude");
  });

  it("director notes are marked hidden and carry event, behavior, and challenge", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);
    const [first, second] = advance(m, 5);

    expect(first.directorNote).toContain("hidden from the user");
    expect(first.directorNote).toContain("It starts raining.");
    expect(first.directorNote).toContain("Suggest ducking into a cafe.");
    expect(second.directorNote).toContain("suggest an alternative");
  });

  it("reset restores a fresh scene for retry", () => {
    const m = new ScenarioManager(testScenario, orderedConfig);
    advance(m, 20);
    m.reset();

    expect(m.getState()).toMatchObject({
      userTurnCount: 0,
      usedBeatIds: [],
      concluded: false,
    });
    const directives = advance(m, 3);
    expect(directives[0]?.beat?.id).toBe("b1");
  });
});

describe("buildPersonalScenarioContext", () => {
  const context = buildPersonalScenarioContext(testScenario, keepOrder);

  it("includes the character sheet, scene, boundaries, and ending condition", () => {
    expect(context).toContain("ROLEPLAY MODE ACTIVE");
    expect(context).toContain("You are Bianca");
    expect(context).toContain("dry humor");
    expect(context).toContain("does not discuss her ex");
    expect(context).toContain("Never reward it");
    expect(context).toContain("starting interest in the user is moderate");
    expect(context).toContain("Natural ending: One of you has to head home");
    expect(context).toContain("[DIRECTOR NOTE]");
  });

  it("includes the character's own life material and conversation-first rules", () => {
    expect(context).toContain("her cat is recovering from surgery");
    expect(context).toContain("bring these up unprompted");
    expect(context).toContain("Events are occasional seasoning, not the meal");
    expect(context).toContain("Bring your own material");
  });

  it("picks an opening variant based on the provided randomness", () => {
    // 3 options: base + 2 variants. random=0 → base; random≈1 → last variant.
    const base = buildPersonalScenarioContext(testScenario, () => 0);
    const variant = buildPersonalScenarioContext(testScenario, () => 0.9999);

    expect(base).toContain("You are deciding where to eat.");
    expect(variant).toContain("She arrived late with a story about traffic.");
  });

  it("maps the language level to concrete instructions", () => {
    expect(context).toContain("80-90% Tagalog");
    expect(
      buildPersonalScenarioContext({ ...testScenario, languageLevel: "full-immersion" }, keepOrder)
    ).toContain("95-100% Tagalog");
  });

  it("forbids corrections and breaking character", () => {
    expect(context).toContain("Never correct the user's Tagalog");
    expect(context).toContain("Stay in character");
  });
});

describe("buildSystemPrompt with a personal scenario", () => {
  it("routes personal scenarios through the personal context builder", () => {
    const built = buildSystemPrompt({
      mode: "roleplay",
      taglishMode: false,
      preferredTone: "casual",
      tutorMode: "none",
      scenario: testScenario,
    });

    expect(built.systemPrompt).toContain("You are Bianca");
    expect(built.systemPrompt).toContain("# Conversation Contract");
    expect(built.components).toContain("scenario:test-date:personal");
  });
});
