import { describe, expect, it } from "vitest";
import { buildSystemPrompt, promptHash } from "../prompt-builder";
import { TAGALOG_AI_PROMPT_VERSION } from "../version";
import { SCENARIOS } from "@/lib/roleplay/scenarios";

const baseOptions = {
  taglishMode: false,
  preferredTone: "casual" as const,
  tutorMode: "none" as const,
};

describe("buildSystemPrompt — conversation mode", () => {
  it("starts with the shared conversation contract", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.systemPrompt.startsWith("# Conversation Contract")).toBe(true);
    expect(built.components[0]).toBe("conversation-contract");
  });

  it("includes the base persona and all preference-driven sections", () => {
    const built = buildSystemPrompt(baseOptions);
    expect(built.mode).toBe("conversation");
    expect(built.systemPrompt).toContain("friendly young woman from Manila");
    expect(built.systemPrompt).toContain("# Language Mode");
    expect(built.systemPrompt).toContain("# Tone");
    expect(built.systemPrompt).toContain("# Tutor Mode");
    expect(built.systemPrompt).toContain("# Vocabulary Scaffolding");
    expect(built.systemPrompt).toContain("# Style");
  });

  it("resolves taglishMode into concrete instructions with no template placeholders", () => {
    const taglish = buildSystemPrompt({ ...baseOptions, taglishMode: true });
    const tagalog = buildSystemPrompt({ ...baseOptions, taglishMode: false });

    expect(taglish.systemPrompt).toContain("Manila-style Taglish");
    expect(tagalog.systemPrompt).toContain("clear, everyday Tagalog");
    expect(taglish.systemPrompt).not.toMatch(/\{\{.*\}\}/);
  });

  it("resolves each tutor mode distinctly", () => {
    const none = buildSystemPrompt({ ...baseOptions, tutorMode: "none" });
    const implicit = buildSystemPrompt({ ...baseOptions, tutorMode: "implicit" });
    const inline = buildSystemPrompt({ ...baseOptions, tutorMode: "inline" });

    expect(none.systemPrompt).toContain("Do NOT correct the user's Tagalog");
    expect(implicit.systemPrompt).toContain("Recasting only");
    expect(inline.systemPrompt).toContain("Gentle explicit correction");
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

  it("replaces the base persona with the scenario character", () => {
    const built = buildSystemPrompt({ ...baseOptions, scenario });

    expect(built.mode).toBe("roleplay");
    expect(built.systemPrompt).toContain("ROLEPLAY MODE ACTIVE");
    expect(built.systemPrompt).toContain(scenario.title);
    expect(built.systemPrompt).not.toContain("friendly young woman from Manila");
  });

  it("still applies the shared conversation contract", () => {
    const built = buildSystemPrompt({ ...baseOptions, scenario });
    expect(built.systemPrompt).toContain("# Conversation Contract");
    expect(built.components).toContain(`scenario:${scenario.id}`);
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
