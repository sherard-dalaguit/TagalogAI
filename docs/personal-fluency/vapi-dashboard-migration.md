# Vapi Dashboard Prompt Migration

As of commit `feat: configure Vapi sessions with code-owned prompts`, the live system
prompt is built in code and sent as an assistant override on every call. **Modifying
repository code does NOT update the Vapi dashboard — the steps below are manual.**

## What owns what now

| Setting | Owner |
|---|---|
| System prompt (persona, language mode, tone, tutor mode, roleplay) | **Code** — `lib/prompts/prompt-builder.ts` |
| Model provider + model for the call | **Code** — `lib/voice/vapi-call-config.ts` (`NEXT_PUBLIC_VAPI_MODEL`, default `gpt-4o`) |
| Voice, transcriber, first message, endpointing | **Dashboard** (assistant `NEXT_PUBLIC_VAPI_ASSISTANT_ID`) |

How it works: `Agent.tsx` calls `vapi.start(assistantId, overrides)` where `overrides.model`
contains `{ provider, model, messages: [systemPrompt] }`. Overriding `model` replaces the
assistant's entire model block for that call, so the dashboard prompt is **inert during
overridden calls** — but it still exists and will silently come back if the override is ever
not sent. That is why it must be reduced.

## Required dashboard changes (manual)

1. Open the Vapi dashboard → Assistants → the assistant matching `NEXT_PUBLIC_VAPI_ASSISTANT_ID`.
2. Note the current **model provider and model name** (Model tab). If it is not
   OpenAI `gpt-4o`, either set `NEXT_PUBLIC_VAPI_MODEL` to match it, or accept the
   code default.
3. Replace the entire system prompt with this minimal wrapper (do not leave the old
   full prompt in place):

   ```
   Fallback prompt. The real prompt is supplied per-call by the TagalogAI app
   (lib/prompts/prompt-builder.ts). If you are seeing this behavior in a live call,
   the app failed to send its assistant overrides. Speak briefly, in friendly
   Tagalog, and mention that the session configuration did not load.
   ```

4. Keep voice, transcriber, and first-message settings unchanged.
5. Save, then run the verification below.

Keep a copy of the old dashboard prompt somewhere (it is also preserved in code at
`lib/prompts/base-persona.ts`) until verification passes.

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
2. If the dashboard prompt was already reduced to the wrapper, restore the original
   prompt text from `lib/prompts/base-persona.ts` (sections are verbatim) or your saved copy.

## Environment variables

```
NEXT_PUBLIC_USE_CODE_PROMPT=true   # default; set false to roll back
NEXT_PUBLIC_VAPI_MODEL=gpt-4o      # must match/replace the dashboard model deliberately
```
