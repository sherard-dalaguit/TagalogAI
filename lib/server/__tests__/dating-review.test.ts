import { describe, expect, it } from "vitest";
import {
  buildDatingPromptBlock,
  DatingDebriefSchema,
  DatingReviewContext,
} from "../dating-review";

const ctx: DatingReviewContext = {
  characterName: "Isa",
  personality: ["dry humor", "observant"],
  boundaries: ["not ready to talk about exes"],
  dislikes: ["interview-style questioning"],
  initialInterest: "moderate",
};

describe("buildDatingPromptBlock", () => {
  it("includes the character sheet so reactions are explained per-character", () => {
    const block = buildDatingPromptBlock(ctx);
    expect(block).toContain("Isa");
    expect(block).toContain("dry humor");
    expect(block).toContain("not ready to talk about exes");
    expect(block).toContain("interview-style questioning");
    expect(block).toContain("moderate");
  });

  it("forbids universal dating claims and requires transcript evidence", () => {
    const block = buildDatingPromptBlock(ctx);
    expect(block).toContain("NEVER present universal dating formulas");
    expect(block).toContain('"what women want"');
    expect(block).toContain("Base every claim on the transcript");
    expect(block).toContain("not a stand-in for women in general");
    expect(block).toContain("Do not shame the user");
  });

  it("asks for interview-style, listening, boundary, and awkward-moment feedback", () => {
    const block = buildDatingPromptBlock(ctx);
    expect(block).toContain("interviewStyleNotes");
    expect(block).toContain("listeningNotes");
    expect(block).toContain("boundaryNotes");
    expect(block).toContain("awkwardMomentRecovery");
    expect(block).toContain("characterMoments");
  });

  it("handles characters without boundaries or dislikes", () => {
    const block = buildDatingPromptBlock({ ...ctx, boundaries: [], dislikes: [] });
    expect(block).toContain("none specified");
  });
});

describe("DatingDebriefSchema", () => {
  it("accepts a complete debrief", () => {
    const parsed = DatingDebriefSchema.parse({
      overallVibe: "Okay naman ang takbo, medyo formal lang sa umpisa.",
      interviewStyleNotes: "Sunod-sunod ang tanong mo sa first half.",
      listeningNotes: "Nag-follow-up ka nung kwento niya about work — good.",
      characterMoments: [
        {
          moment: "You teased her back about the movie take",
          characterReaction: "She laughed and gave a longer reply",
          whatItSignaled: "Banter works with her dry humor",
        },
      ],
      boundaryNotes: "Hindi mo hinabol yung ex topic — respected.",
      awkwardMomentRecovery: "Natawa ka lang sa awkward pause, tapos lumipat ng topic.",
      suggestions: ["Try telling one longer story instead of asking three questions."],
    });
    expect(parsed.characterMoments).toHaveLength(1);
  });

  it("rejects a debrief missing required fields", () => {
    expect(() => DatingDebriefSchema.parse({ overallVibe: "ok" })).toThrow();
  });
});
