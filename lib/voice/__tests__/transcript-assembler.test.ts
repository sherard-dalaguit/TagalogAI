import { describe, expect, it } from "vitest";
import { TranscriptAssembler } from "../transcript-assembler";
import { StreamingTranscriptFragment, TranscriptSpeaker } from "../types";

function frag(
  speaker: TranscriptSpeaker,
  text: string,
  receivedAt: number,
  isFinal = true
): StreamingTranscriptFragment {
  return { speaker, text, receivedAt, isFinal };
}

describe("TranscriptAssembler", () => {
  it("merges fragmented same-speaker finals into one coherent turn", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto ko sana", 1000));
    a.handleFragment(frag("user", "pumunta sa BGC", 2000));
    a.handleFragment(frag("user", "pero hindi ko alam", 3500));
    a.handleFragment(frag("user", "kung kailan", 4800));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Gusto ko sana pumunta sa BGC pero hindi ko alam kung kailan");
    expect(turns[0].fragmentCount).toBe(4);
  });

  it("keeps real speaker changes as separate turns", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Kumusta ka?", 1000));
    a.handleFragment(frag("assistant", "Ayos naman!", 2000));
    a.handleFragment(frag("user", "Mabuti rin ako.", 3000));

    const turns = a.getTurns();
    expect(turns.map((t) => t.speaker)).toEqual(["user", "assistant", "user"]);
  });

  it("does not merge across the other speaker even within the gap window", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Sige", 1000));
    a.handleFragment(frag("assistant", "Okay", 1500));
    a.handleFragment(frag("user", "tara na", 2000));

    expect(a.getTurns()).toHaveLength(3);
  });

  it("splits turns after a long pause with no continuation marker", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Tapos na ako kumain.", 1000));
    a.handleFragment(frag("user", "Anong oras na?", 5000));

    expect(a.getTurns()).toHaveLength(2);
  });

  it("tolerates a longer thinking pause after a continuation marker", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto ko sana pumunta kasi", 1000));
    // 3000ms gap: beyond maximumMergeGapMs (2200) but within forcedTurnGapMs (3500)
    a.handleFragment(frag("user", "may kaibigan ako doon", 4000));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Gusto ko sana pumunta kasi may kaibigan ako doon");
  });

  it("updates one active row for cumulative partials without duplicating text", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto", 1000, false));
    a.handleFragment(frag("user", "Gusto ko", 1200, false));
    a.handleFragment(frag("user", "Gusto ko pumunta", 1400, false));
    a.handleFragment(frag("user", "Gusto ko pumunta sa BGC", 1600, false));

    expect(a.getTurns()).toHaveLength(0);
    expect(a.getActivePartial()?.text).toBe("Gusto ko pumunta sa BGC");
  });

  it("assembles incremental partial deltas into one active row", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto", 1000, false));
    a.handleFragment(frag("user", "ko", 1200, false));
    a.handleFragment(frag("user", "pumunta", 1400, false));
    a.handleFragment(frag("user", "sa BGC", 1600, false));

    expect(a.getActivePartial()?.text).toBe("Gusto ko pumunta sa BGC");
  });

  it("replaces the active partial with the authoritative final", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto ko", 1000, false));
    a.handleFragment(frag("user", "Gusto ko pumunta sa BGC.", 1800));

    expect(a.getActivePartial()).toBeNull();
    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Gusto ko pumunta sa BGC.");
  });

  it("drops duplicate final events delivered twice", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Kumusta ka?", 1000));
    a.handleFragment(frag("user", "Kumusta ka?", 1100));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Kumusta ka?");
  });

  it("does not duplicate text when finals are cumulative", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Gusto ko pumunta", 1000));
    a.handleFragment(frag("user", "Gusto ko pumunta sa BGC bukas", 2000));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Gusto ko pumunta sa BGC bukas");
  });

  it("preserves Taglish and code-switching verbatim", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Pagod ako sa trabaho today,", 1000));
    a.handleFragment(frag("user", "kasi ang daming meetings eh", 2000));

    expect(a.getTurns()[0].text).toBe(
      "Pagod ako sa trabaho today, kasi ang daming meetings eh"
    );
  });

  it("keeps multiple sentences in one utterance as a single turn", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("assistant", "Talaga? Anong nangyari? Grabe naman yun.", 1000));

    expect(a.getTurns()).toHaveLength(1);
  });

  it("marks the assistant turn interrupted and preserves in-flight text when the user barges in", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("assistant", "Sa tingin ko kasi", 1000));
    a.handleFragment(frag("assistant", "Sa tingin ko kasi mas maganda kung", 1500, false));
    a.handleFragment(frag("user", "Teka lang", 1800, false));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0].speaker).toBe("assistant");
    expect(turns[0].interrupted).toBe(true);
    expect(turns[0].text).toBe("Sa tingin ko kasi mas maganda kung");
  });

  it("preserves interrupted assistant speech even when it had no prior final", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("assistant", "Ang ganda ng", 1000, false));
    a.handleFragment(frag("user", "Sandali", 1300, false));

    const turns = a.getTurns();
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      speaker: "assistant",
      text: "Ang ganda ng",
      interrupted: true,
    });
  });

  it("accepts the authoritative final for interrupted speech without duplication", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("assistant", "Sa tingin ko mas maganda", 1000, false));
    a.handleFragment(frag("user", "Teka", 1200, false));
    // Vapi delivers the final of what was actually spoken shortly after.
    a.handleFragment(frag("assistant", "Sa tingin ko mas maganda kung sabay tayo", 1500));

    const assistantTurns = a.getTurns().filter((t) => t.speaker === "assistant");
    expect(assistantTurns).toHaveLength(1);
    expect(assistantTurns[0].text).toBe("Sa tingin ko mas maganda kung sabay tayo");
    expect(assistantTurns[0].interrupted).toBe(true);
  });

  it("flushes the active buffer as a turn when the call ends mid-speech", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Sige, bukas na lang tayo", 1000, false));
    const turns = a.endCall(1500);

    expect(turns).toHaveLength(1);
    expect(turns[0].text).toBe("Sige, bukas na lang tayo");
  });

  it("ignores empty and whitespace-only fragments", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "   ", 1000));
    a.handleFragment(frag("user", "", 1100, false));

    expect(a.getTurns()).toHaveLength(0);
    expect(a.getActivePartial()).toBeNull();
  });

  describe("getActiveTurnPreview (live display)", () => {
    it("joins the active partial onto the open turn when the provider finalizes mid-sentence", () => {
      const a = new TranscriptAssembler();
      // Provider finalizes the first chunk mid-sentence, partials continue in a new window.
      a.handleFragment(frag("user", "Mabuti naman", 1000));
      a.handleFragment(frag("user", "ako, wala akong", 1600, false));

      expect(a.getActiveTurnPreview()).toEqual({
        speaker: "user",
        text: "Mabuti naman ako, wala akong",
      });

      a.handleFragment(frag("user", "ako, wala akong plano para sa", 2000, false));
      expect(a.getActiveTurnPreview()?.text).toBe(
        "Mabuti naman ako, wala akong plano para sa"
      );
    });

    it("shows the partial alone when there is no open same-speaker turn", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("assistant", "Kumusta ang weekend mo?", 1000));
      a.handleFragment(frag("user", "Mabuti naman", 1500, false));

      expect(a.getActiveTurnPreview()).toEqual({ speaker: "user", text: "Mabuti naman" });
    });

    it("shows the partial alone after a long pause that would start a new turn", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("user", "Tapos na ako.", 1000));
      a.handleFragment(frag("user", "Isa pa pala", 6000, false));

      expect(a.getActiveTurnPreview()?.text).toBe("Isa pa pala");
    });

    it("does not duplicate text when partials repeat already-finalized content", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("user", "Mabuti naman", 1000));
      a.handleFragment(frag("user", "Mabuti naman ako", 1500, false));

      expect(a.getActiveTurnPreview()?.text).toBe("Mabuti naman ako");
    });

    it("stitches sliding-window partials at their word overlap", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("assistant", "como es ano balita", 1000, false));
      a.handleFragment(frag("assistant", "ano balita sa iyo ngayon", 1400, false));

      expect(a.getActiveTurnPreview()?.text).toBe("como es ano balita sa iyo ngayon");
    });

    it("stitches overlap across a mid-sentence final despite punctuation differences", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("user", "Mabuti naman ako", 1000));
      a.handleFragment(frag("user", "ako, wala akong plano", 1500, false));

      expect(a.getActiveTurnPreview()?.text).toBe("Mabuti naman ako, wala akong plano");
    });

    it("returns null when nothing is in progress", () => {
      const a = new TranscriptAssembler();
      a.handleFragment(frag("user", "Tapos na.", 1000));
      expect(a.getActiveTurnPreview()).toBeNull();
    });
  });

  it("reset clears all state", () => {
    const a = new TranscriptAssembler();
    a.handleFragment(frag("user", "Kumusta", 1000));
    a.handleFragment(frag("user", "ka", 1100, false));
    a.reset();

    expect(a.getTurns()).toHaveLength(0);
    expect(a.getActivePartial()).toBeNull();
  });
});
