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
});

describe("buildAssistantOverrides", () => {
  it("sends only variableValues, which is all a restricted public key accepts", () => {
    // toEqual on the whole object: any extra override field would 403.
    expect(buildAssistantOverrides(built)).toEqual({
      variableValues: { systemPrompt: built.systemPrompt },
    });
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
