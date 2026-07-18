import { describe, expect, it } from "vitest";
import {
  applySessionInsights,
  buildFluencyPromptSummary,
  confirmedWeaknesses,
  emptyFluencyProfile,
  FLUENCY_PROFILE_LIMITS,
  patternSimilarity,
} from "../profile-updater";

const mistake = (category: string, text: string) => ({ category, mistake: text });

describe("applySessionInsights — weaknesses", () => {
  it("records a new mistake with one occurrence", () => {
    const profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("particles", "Misplaces 'na' and 'pa' in sentences")],
      usefulPhrases: [],
    });

    expect(profile.weaknesses).toHaveLength(1);
    expect(profile.weaknesses[0].occurrences).toBe(1);
  });

  it("increments a similar mistake in the same category instead of duplicating", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("particles", "Misplaces 'na' and 'pa' particles in sentences")],
      usefulPhrases: [],
    });
    profile = applySessionInsights(profile, {
      mistakes: [mistake("particles", "Often misplaces the particles 'na' and 'pa'")],
      usefulPhrases: [],
    });

    expect(profile.weaknesses).toHaveLength(1);
    expect(profile.weaknesses[0].occurrences).toBe(2);
  });

  it("keeps different categories separate even with similar wording", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("particles", "Wrong particle placement in sentences")],
      usefulPhrases: [],
    });
    profile = applySessionInsights(profile, {
      mistakes: [mistake("grammar", "Wrong particle placement in sentences")],
      usefulPhrases: [],
    });

    expect(profile.weaknesses).toHaveLength(2);
  });

  it("treats dissimilar mistakes as separate weaknesses", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("grammar", "Uses English word order in long sentences")],
      usefulPhrases: [],
    });
    profile = applySessionInsights(profile, {
      mistakes: [mistake("grammar", "Forgets completed verb aspect for past events")],
      usefulPhrases: [],
    });

    expect(profile.weaknesses).toHaveLength(2);
    expect(confirmedWeaknesses(profile)).toHaveLength(0);
  });
});

describe("confirmation safeguard (SRS 18.3)", () => {
  it("a single occurrence is never confirmed nor shown in the prompt summary", () => {
    const profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("vocab", "Falls back to English for time expressions")],
      usefulPhrases: [],
    });

    expect(confirmedWeaknesses(profile)).toHaveLength(0);
    expect(buildFluencyPromptSummary(profile)).toBe("");
  });

  it("two occurrences confirm the weakness and surface it in the summary", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [mistake("vocab", "Falls back to English for time expressions")],
      usefulPhrases: [],
    });
    profile = applySessionInsights(profile, {
      mistakes: [mistake("vocab", "English fallback when saying time expressions")],
      usefulPhrases: [],
    });

    expect(confirmedWeaknesses(profile)).toHaveLength(1);
    const summary = buildFluencyPromptSummary(profile);
    expect(summary).toContain("Personal Fluency Memory");
    expect(summary).toContain("time expressions");
    expect(summary).toContain("never lecture");
  });
});

describe("learned phrases and scenario history", () => {
  it("dedupes phrases case-insensitively and respects the cap", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [],
      usefulPhrases: ["Sa totoo lang", "sa totoo lang", "Ang problema kasi"],
    });
    expect(profile.learnedPhrases).toHaveLength(2);

    profile = applySessionInsights(profile, {
      mistakes: [],
      usefulPhrases: Array.from({ length: 50 }, (_, i) => `Phrase number ${i}`),
    });
    expect(profile.learnedPhrases).toHaveLength(FLUENCY_PROFILE_LIMITS.maxLearnedPhrases);
  });

  it("keeps recent scenarios newest-first and capped", () => {
    let profile = emptyFluencyProfile();
    for (let i = 0; i < 15; i++) {
      profile = applySessionInsights(profile, {
        mistakes: [],
        usefulPhrases: [],
        scenarioId: `scenario-${i}`,
      });
    }
    expect(profile.recentScenarios).toHaveLength(FLUENCY_PROFILE_LIMITS.maxRecentScenarios);
    expect(profile.recentScenarios[0].scenarioId).toBe("scenario-14");
  });

  it("updates the current focus from the latest review", () => {
    const profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [],
      usefulPhrases: [],
      nextSessionFocus: "Practice past-tense storytelling",
    });
    expect(profile.currentFocus).toBe("Practice past-tense storytelling");
  });
});

describe("buildFluencyPromptSummary", () => {
  it("includes focus, phrases, and difficult topics when present", () => {
    let profile = applySessionInsights(emptyFluencyProfile(), {
      mistakes: [],
      usefulPhrases: ["Sa totoo lang"],
      nextSessionFocus: "Storytelling with noong una",
    });
    profile = { ...profile, difficultTopics: ["family gatherings"] };

    const summary = buildFluencyPromptSummary(profile);
    expect(summary).toContain("Storytelling with noong una");
    expect(summary).toContain('"Sa totoo lang"');
    expect(summary).toContain("family gatherings");
  });

  it("returns empty for a fresh profile", () => {
    expect(buildFluencyPromptSummary(emptyFluencyProfile())).toBe("");
  });
});

describe("patternSimilarity", () => {
  it("rates rewordings of the same pattern as similar", () => {
    expect(
      patternSimilarity(
        "Misplaces 'na' and 'pa' particles in sentences",
        "Often misplaces the particles 'na' and 'pa'"
      )
    ).toBeGreaterThanOrEqual(FLUENCY_PROFILE_LIMITS.similarityThreshold);
  });

  it("rates unrelated patterns as dissimilar", () => {
    expect(
      patternSimilarity(
        "Uses English word order in long sentences",
        "Forgets completed verb aspect for past events"
      )
    ).toBeLessThan(FLUENCY_PROFILE_LIMITS.similarityThreshold);
  });
});
