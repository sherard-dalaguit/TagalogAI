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
  delete process.env.NEXT_PUBLIC_VAPI_WAIT_SECONDS;
  delete process.env.NEXT_PUBLIC_VAPI_BARGE_WORDS;
  delete process.env.NEXT_PUBLIC_VAPI_BACKOFF_SECONDS;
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

describe("voice pacing overrides (SRS 21)", () => {
  it("sends fast barge-in and thinking-pause defaults", () => {
    const overrides = buildAssistantOverrides(built);

    expect(overrides.startSpeakingPlan).toEqual({ waitSeconds: 0.8 });
    expect(overrides.stopSpeakingPlan).toEqual({ numWords: 1, backoffSeconds: 1 });
  });

  it("honors env tuning", () => {
    process.env.NEXT_PUBLIC_VAPI_WAIT_SECONDS = "1.5";
    process.env.NEXT_PUBLIC_VAPI_BARGE_WORDS = "2";
    process.env.NEXT_PUBLIC_VAPI_BACKOFF_SECONDS = "0.5";

    const overrides = buildAssistantOverrides(built);
    expect(overrides.startSpeakingPlan?.waitSeconds).toBe(1.5);
    expect(overrides.stopSpeakingPlan?.numWords).toBe(2);
    expect(overrides.stopSpeakingPlan?.backoffSeconds).toBe(0.5);
  });

  it("clamps out-of-range values and ignores invalid ones", () => {
    process.env.NEXT_PUBLIC_VAPI_WAIT_SECONDS = "99";
    process.env.NEXT_PUBLIC_VAPI_BARGE_WORDS = "abc";

    const overrides = buildAssistantOverrides(built);
    expect(overrides.startSpeakingPlan?.waitSeconds).toBe(5);
    expect(overrides.stopSpeakingPlan?.numWords).toBe(1);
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
