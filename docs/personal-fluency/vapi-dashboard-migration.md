# Vapi Dashboard Prompt Migration

The live system prompt is built in code and sent on every call as the template variable
`systemPrompt`. **Modifying repository code does NOT update the Vapi dashboard — the
steps below are manual.**

## What owns what now

| Setting | Owner |
|---|---|
| System prompt (persona, language mode, tone, tutor mode, roleplay) | **Code** — `lib/prompts/prompt-builder.ts` |
| Model, pacing, voice, transcriber, first message | **Dashboard** (assistant `NEXT_PUBLIC_VAPI_ASSISTANT_ID`) |

How it works: `Agent.tsx` calls `vapi.start(assistantId, { variableValues: { systemPrompt } })`
and Vapi substitutes it into the dashboard prompt. Until 2026-12-31 the app overrode `model`
and the speaking plans instead. Vapi rejects those overrides with a 403 on restricted public
keys from 2027-01-12.

## Required dashboard changes (manual)

1. Open the Vapi dashboard → Assistants → the assistant matching `NEXT_PUBLIC_VAPI_ASSISTANT_ID`.
2. Replace the entire system prompt with exactly `{{systemPrompt}}`.
3. Set the model to OpenAI `gpt-6-luna` (`gpt-4o` shuts down on 2027-01-14).
4. Set pacing to the values in [voice-tuning.md](voice-tuning.md).
5. Publish, then run the verification below.

## Verification procedure

1. `npm run dev`, open `/practice`, start a Free Conversation call.
2. In the browser console, confirm a `[prompt-diag]` line with
   `version: "2026-07-personal-fluency-v1"`, `overridesSent: true`, and the expected mode.
3. Talk to the agent. Confirmed code ownership looks like: short 1–2 sentence replies
   (the new conversation contract), not the dashboard's older 1–4 sentence pacing.
4. Strong test: temporarily edit `CONVERSATION_CONTRACT` in
   `lib/prompts/conversation-contract.ts` to add a distinctive instruction (e.g.
   "Begin your first reply with the word 'Sige.'"), start a new call, and confirm the
   behavior appears. Revert the edit afterwards.
5. Start a Scenario Roleplay call and confirm the character behaves per the scenario.

## Rollback procedure

1. Set `NEXT_PUBLIC_USE_CODE_PROMPT=false` in `.env.local` and restart the dev server —
   calls revert to the dashboard prompt + template variables path.
2. Restore the original dashboard prompt from `lib/prompts/base-persona.ts` (sections are
   verbatim) or your saved copy. The legacy path does not send `systemPrompt`.

## Environment variables

```
NEXT_PUBLIC_USE_CODE_PROMPT=true   # default; set false to roll back
```
