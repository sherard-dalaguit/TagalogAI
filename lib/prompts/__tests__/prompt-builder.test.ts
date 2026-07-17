import { describe, expect, it } from "vitest";
import { buildSystemPrompt, promptHash } from "../prompt-builder";
import { TAGALOG_AI_PROMPT_VERSION } from "../version";
import { SCENARIOS } from "@/lib/roleplay/scenarios";

const baseOptions = {
  mode: "casual" as const,
  taglishMode: false,
  preferredTone: "casual" as const,
  tutorMode: "none" as const,
};

describe("buildSystemPrompt — casual immersion mode", () => {
  it("starts with the shared conversation contract", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.systemPrompt.startsWith("# Conversation Contract")).toBe(true);
    expect(built.components[0]).toBe("conversation-contract");
  });

  it("includes the base persona and all preference-driven sections", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.mode).toBe("casual");
    expect(built.systemPrompt).toContain("friendly young woman from Manila");
    expect(built.systemPrompt).toContain("# Casual Immersion Mode");
    expect(built.systemPrompt).toContain("# Language Mode");
    expect(built.systemPrompt).toContain("# Tone");
    expect(built.systemPrompt).toContain("# Vocabulary Scaffolding");
    expect(built.systemPrompt).toContain("# Style");
  });

  it("never includes live-correction instructions, regardless of tutorMode", () => {
    for (const tutorMode of ["none", "implicit", "inline"] as const) {
      const built = buildSystemPrompt({ ...baseOptions, tutorMode });
      expect(built.systemPrompt).toContain("Do NOT correct the user's Tagalog");
      expect(built.systemPrompt).not.toContain("Recasting only");
      expect(built.systemPrompt).not.toContain("Gentle explicit correction");
    }
  });

  it("prohibits therapist-style patterns and unsolicited advice", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.systemPrompt).toContain("Valid ang nararamdaman mo");
    expect(built.systemPrompt).toContain("No advice unless the user explicitly asks");
  });

  it("constrains response length", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.systemPrompt).toContain("8 to 25 words");
    expect(built.systemPrompt).toContain("Never exceed 35 words");
  });

  it("resolves taglishMode into concrete instructions with no template placeholders", () => {
    const taglish = buildSystemPrompt({ ...baseOptions, taglishMode: true });
    const tagalog = buildSystemPrompt({ ...baseOptions, taglishMode: false });

    expect(taglish.systemPrompt).toContain("Manila-style Taglish");
    expect(tagalog.systemPrompt).toContain("clear, everyday Tagalog");
    expect(taglish.systemPrompt).not.toMatch(/\{\{.*\}\}/);
  });

  it("resolves each tone distinctly", () => {
    const playful = buildSystemPrompt({ ...baseOptions, preferredTone: "playful" });
    expect(playful.systemPrompt).toContain("Fun and expressive");
  });

  it("reports the prompt version", () => {
    expect(buildSystemPrompt(baseOptions).version).toBe(TAGALOG_AI_PROMPT_VERSION);
    expect(TAGALOG_AI_PROMPT_VERSION).toMatch(/^\d{4}-\d{2}-/);
  });
});

describe("buildSystemPrompt — roleplay mode", () => {
  const scenario = SCENARIOS[0];
  const roleplayOptions = { ...baseOptions, mode: "roleplay" as const, scenario };

  it("replaces the base persona with the scenario character", () => {
    const built = buildSystemPrompt(roleplayOptions);

    expect(built.mode).toBe("roleplay");
    expect(built.systemPrompt).toContain("ROLEPLAY MODE ACTIVE");
    expect(built.systemPrompt).toContain(scenario.title);
    expect(built.systemPrompt).not.toContain("friendly young woman from Manila");
  });

  it("still applies the shared conversation contract", () => {
    const built = buildSystemPrompt(roleplayOptions);
    expect(built.systemPrompt).toContain("# Conversation Contract");
    expect(built.components).toContain(`scenario:${scenario.id}`);
  });

  it("requires a scenario", () => {
    expect(() =>
      buildSystemPrompt({ ...baseOptions, mode: "roleplay" })
    ).toThrow("Roleplay mode requires a scenario");
  });
});

describe("promptHash", () => {
  it("is stable for identical input and differs for different input", () => {
    const a = buildSystemPrompt(baseOptions).systemPrompt;
    const b = buildSystemPrompt({ ...baseOptions, taglishMode: true }).systemPrompt;

    expect(promptHash(a)).toBe(promptHash(a));
    expect(promptHash(a)).not.toBe(promptHash(b));
  });
});
