import { describe, expect, it } from "vitest";
import { initialEmotionalState, renderEmotionalStateBlock } from "../emotional-state";
import { getPersonalScenarioById, PERSONAL_SCENARIOS } from "../personal-scenarios";
import { buildPersonalScenarioContext } from "@/lib/prompts/scenario-context";

describe("initialEmotionalState", () => {
  it("derives interest from the character's initialInterest", () => {
    const date = getPersonalScenarioById("bgc_date_night")!;
    const state = initialEmotionalState(date);
    expect(state.interest).toBe(5); // moderate

    const lowInterest = {
      ...date,
      aiCharacter: { ...date.aiCharacter, initialInterest: "low" as const },
    };
    expect(initialEmotionalState(lowInterest).interest).toBe(2);
  });

  it("gives family characters high comfort and dating characters guarded comfort", () => {
    const family = initialEmotionalState(getPersonalScenarioById("family_reunion")!);
    const dating = initialEmotionalState(getPersonalScenarioById("bgc_date_night")!);

    expect(family.comfort).toBeGreaterThan(dating.comfort);
    expect(family.trust).toBeGreaterThan(dating.trust);
    expect(dating.awkwardness).toBeGreaterThan(family.awkwardness);
  });

  it("starts neutral with zero annoyance for every scenario", () => {
    for (const s of PERSONAL_SCENARIOS) {
      const state = initialEmotionalState(s);
      expect(state.annoyance).toBe(0);
      expect(state.currentMood).toBe("neutral");
    }
  });
});

describe("emotional realism in scenario prompts", () => {
  const context = buildPersonalScenarioContext(getPersonalScenarioById("bgc_date_night")!);

  it("includes the hidden starting state with never-reveal instructions", () => {
    expect(context).toContain("Your Hidden Starting State");
    expect(context).toContain("never reveal or mention these");
    expect(context).toContain("Never announce your mood");
  });

  it("permits negative states and forbids automatic enthusiasm or attraction", () => {
    expect(context).toContain("boredom");
    expect(context).toContain("weirded out");
    expect(context).toContain("attraction is never automatic");
    expect(context).toContain("not a companion optimized to please");
  });

  it("carries the non-stereotyping and anti-abuse constraints", () => {
    expect(context).toContain("never behave as a stereotype");
    expect(context).toContain("no cruelty");
    expect(context).toContain("Never reward disrespect");
  });

  it("requires emotions to be caused by the conversation, not random", () => {
    expect(context).toContain("CAUSED by something in the conversation");
    expect(context).toContain("never inserted just to be difficult");
  });
});
