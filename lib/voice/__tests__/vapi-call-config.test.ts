import { afterEach, describe, expect, it } from "vitest";
import { buildAssistantOverrides, isCodePromptEnabled } from "../vapi-call-config";
import { buildSystemPrompt } from "@/lib/prompts/prompt-builder";

const built = buildSystemPrompt({
  mode: "casual",
  taglishMode: false,
  preferredTone: "casual",
  tutorMode: "none",
});

afterEach(() => {
  delete process.env.NEXT_PUBLIC_USE_CODE_PROMPT;
  delete process.env.NEXT_PUBLIC_VAPI_MODEL;
});

describe("buildAssistantOverrides", () => {
  it("sends the built prompt as the single system message", () => {
    const overrides = buildAssistantOverrides(built);

    expect(overrides.model?.messages).toEqual([
      { role: "system", content: built.systemPrompt },
    ]);
  });

  it("defaults to openai gpt-4o and honors NEXT_PUBLIC_VAPI_MODEL", () => {
    expect(buildAssistantOverrides(built).model).toMatchObject({
      provider: "openai",
      model: "gpt-4o",
    });

    process.env.NEXT_PUBLIC_VAPI_MODEL = "gpt-4o-mini";
    expect(buildAssistantOverrides(built).model?.model).toBe("gpt-4o-mini");
  });
});

describe("isCodePromptEnabled", () => {
  it("is enabled by default and only disabled by the explicit rollback value", () => {
    expect(isCodePromptEnabled()).toBe(true);

    process.env.NEXT_PUBLIC_USE_CODE_PROMPT = "false";
    expect(isCodePromptEnabled()).toBe(false);

    process.env.NEXT_PUBLIC_USE_CODE_PROMPT = "true";
    expect(isCodePromptEnabled()).toBe(true);
  });
});
