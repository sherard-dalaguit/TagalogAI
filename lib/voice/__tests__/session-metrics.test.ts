import { describe, expect, it } from "vitest";
import {
  computeSessionMetrics,
  isLikelyEnglishWord,
} from "../session-metrics";
import { ConversationTurn } from "../types";

let idCounter = 0;
function turn(
  speaker: "user" | "assistant",
  text: string,
  startedAt: number,
  endedAt = startedAt,
  interrupted = false
): ConversationTurn {
  return {
    id: `t${++idCounter}`,
    speaker,
    text,
    startedAt,
    endedAt,
    fragmentCount: 1,
    ...(interrupted ? { interrupted } : {}),
  };
}

describe("computeSessionMetrics", () => {
  it("computes word counts, turn counts, and talk ratio from finalized turns", () => {
    const metrics = computeSessionMetrics([
      turn("assistant", "Kumusta ka?", 1000),
      turn("user", "Mabuti naman ako, medyo pagod lang sa trabaho ngayon", 2000),
      turn("assistant", "Talaga? Grabe.", 3000),
      turn("user", "Oo, ang daming ginagawa kahapon", 4000),
    ]);

    expect(metrics.userTurnCount).toBe(2);
    expect(metrics.assistantTurnCount).toBe(2);
    expect(metrics.userWordCount).toBe(14);
    expect(metrics.assistantWordCount).toBe(4);
    expect(metrics.userTalkRatio).toBeCloseTo(14 / 18);
    expect(metrics.longestUserTurnWords).toBe(9);
  });

  it("returns safe zero-values for an empty session", () => {
    const metrics = computeSessionMetrics([]);
    expect(metrics.userTalkRatio).toBeUndefined();
    expect(metrics.estimatedTagalogRatio).toBeUndefined();
    expect(metrics.averageUserTurnWords).toBe(0);
    expect(metrics.longestUserTurnWords).toBe(0);
  });

  it("counts assistant turns over the 35-word limit", () => {
    const longReply = Array.from({ length: 40 }, (_, i) => `salita${i}`).join(" ");
    const metrics = computeSessionMetrics([
      turn("assistant", longReply, 1000),
      turn("assistant", "Maikli lang ito.", 2000),
    ]);
    expect(metrics.assistantTurnsOverWordLimit).toBe(1);
  });

  it("counts user questions and interruptions", () => {
    const metrics = computeSessionMetrics([
      turn("user", "Anong oras na?", 1000),
      turn("assistant", "Alas-sais na.", 2000, 2000, true),
      turn("user", "Sige, salamat.", 3000),
    ]);
    expect(metrics.userQuestionCount).toBe(1);
    expect(metrics.interruptionCount).toBe(1);
  });

  it("counts long pauses between turns", () => {
    const metrics = computeSessionMetrics([
      turn("user", "Hmm, teka lang.", 1000, 1500),
      turn("assistant", "Sige lang.", 8000), // 6.5s gap
      turn("user", "Eto na.", 9000),
    ]);
    expect(metrics.longPauseCount).toBe(1);
  });

  it("estimates a high Tagalog ratio for mostly-Tagalog speech", () => {
    const metrics = computeSessionMetrics([
      turn("user", "Gusto ko sanang pumunta sa palengke bukas ng umaga", 1000),
    ]);
    expect(metrics.estimatedTagalogRatio).toBeGreaterThan(0.8);
  });

  it("estimates a lower Tagalog ratio for heavy Taglish", () => {
    const metrics = computeSessionMetrics([
      turn(
        "user",
        "Pagod ako today because ang daming meetings and deadlines this week",
        1000
      ),
    ]);
    expect(metrics.estimatedTagalogRatio).toBeLessThan(0.6);
  });
});

describe("isLikelyEnglishWord", () => {
  it("classifies common English words as English", () => {
    expect(isLikelyEnglishWord("because")).toBe(true);
    expect(isLikelyEnglishWord("today")).toBe(true);
  });

  it("classifies native Tagalog words as not English", () => {
    expect(isLikelyEnglishWord("kumusta")).toBe(false);
    expect(isLikelyEnglishWord("naman")).toBe(false);
    expect(isLikelyEnglishWord("pagod")).toBe(false);
  });

  it("uses non-Tagalog letters as an English signal", () => {
    expect(isLikelyEnglishWord("very")).toBe(true);
    expect(isLikelyEnglishWord("javascript")).toBe(true);
  });
});
