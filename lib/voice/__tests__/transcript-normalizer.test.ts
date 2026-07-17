import { describe, expect, it } from "vitest";
import { cleanTurnText, cleanTurns } from "../transcript-normalizer";
import { ConversationTurn } from "../types";

describe("cleanTurnText", () => {
  it("collapses duplicate whitespace", () => {
    expect(cleanTurnText("gusto  ko   pumunta")).toBe("Gusto ko pumunta.");
  });

  it("fixes spaces before punctuation", () => {
    expect(cleanTurnText("kumusta ka na ?")).toBe("Kumusta ka na?");
  });

  it("capitalizes the start of the turn and after sentence boundaries", () => {
    expect(cleanTurnText("oo nga. tama ka dyan")).toBe("Oo nga. Tama ka dyan.");
  });

  it("adds a terminal period when the turn clearly ended", () => {
    expect(cleanTurnText("Pagod ako sa trabaho today")).toBe(
      "Pagod ako sa trabaho today."
    );
  });

  it("keeps existing terminal punctuation", () => {
    expect(cleanTurnText("Talaga?!")).toBe("Talaga?!");
    expect(cleanTurnText("Grabe!")).toBe("Grabe!");
  });

  it("does not add a period after a continuation marker (trailed off mid-thought)", () => {
    expect(cleanTurnText("gusto ko sana kasi")).toBe("Gusto ko sana kasi");
    expect(cleanTurnText("tapos parang")).toBe("Tapos parang");
  });

  it("preserves Taglish, fillers, and imperfect grammar verbatim", () => {
    expect(cleanTurnText("ako gusto kumain ng pizza actually, diba")).toBe(
      "Ako gusto kumain ng pizza actually, diba."
    );
  });

  it("does not translate or replace vocabulary", () => {
    const input = "na-stress ako sa meeting namin kanina eh";
    expect(cleanTurnText(input)).toBe("Na-stress ako sa meeting namin kanina eh");
  });

  it("handles empty text", () => {
    expect(cleanTurnText("   ")).toBe("");
  });
});

describe("cleanTurns", () => {
  it("returns cleaned copies without mutating raw turns", () => {
    const raw: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "user",
        text: "gusto ko pumunta sa BGC",
        startedAt: 1000,
        endedAt: 2000,
        fragmentCount: 2,
      },
    ];
    const cleaned = cleanTurns(raw);

    expect(cleaned[0].text).toBe("Gusto ko pumunta sa BGC.");
    expect(raw[0].text).toBe("gusto ko pumunta sa BGC");
    expect(cleaned[0]).toMatchObject({ id: "turn-1", speaker: "user", startedAt: 1000 });
  });

  it("preserves interruption flags", () => {
    const raw: ConversationTurn[] = [
      {
        id: "turn-1",
        speaker: "assistant",
        text: "sa tingin ko kasi",
        startedAt: 1000,
        endedAt: 2000,
        fragmentCount: 1,
        interrupted: true,
      },
    ];
    expect(cleanTurns(raw)[0].interrupted).toBe(true);
  });
});
