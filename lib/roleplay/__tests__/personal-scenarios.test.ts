import { describe, expect, it } from "vitest";
import { PERSONAL_SCENARIOS, getPersonalScenarioById } from "../personal-scenarios";
import { buildSystemPrompt } from "@/lib/prompts/prompt-builder";

describe("personal scenario library", () => {
  it("ships the five initial scenarios with unique ids", () => {
    const ids = PERSONAL_SCENARIOS.map((s) => s.id);
    expect(ids).toEqual([
      "bgc_date_night",
      "house_party",
      "family_reunion",
      "coworking_bgc",
      "karaoke_barkada",
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every scenario has a full character, at least five beats, and an ending", () => {
    for (const s of PERSONAL_SCENARIOS) {
      expect(s.kind).toBe("personal");
      expect(s.aiCharacter.personality.length).toBeGreaterThanOrEqual(3);
      expect(s.aiCharacter.speakingStyle.length).toBeGreaterThan(10);
      expect(s.storyBeats.length).toBeGreaterThanOrEqual(5);
      expect(new Set(s.storyBeats.map((b) => b.id)).size).toBe(s.storyBeats.length);
      expect(s.endingCondition.length).toBeGreaterThan(10);
    }
  });

  it("the dating scenario has boundaries and non-high initial interest", () => {
    const date = getPersonalScenarioById("bgc_date_night")!;
    expect(date.aiCharacter.boundaries?.length).toBeGreaterThan(0);
    expect(date.aiCharacter.initialInterest).not.toBe("high");
  });

  it("every scenario builds a valid roleplay prompt", () => {
    for (const s of PERSONAL_SCENARIOS) {
      const built = buildSystemPrompt({
        mode: "roleplay",
        taglishMode: false,
        preferredTone: "casual",
        tutorMode: "none",
        scenario: s,
      });
      expect(built.systemPrompt).toContain("ROLEPLAY MODE ACTIVE");
      expect(built.systemPrompt).toContain(s.aiCharacter.name);
      expect(built.systemPrompt).toContain("Never correct the user's Tagalog");
      expect(built.components).toContain(`scenario:${s.id}:personal`);
    }
  });
});
