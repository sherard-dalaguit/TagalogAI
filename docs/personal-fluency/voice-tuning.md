# Voice Interruption & Pacing Tuning

The app sends conversational pacing settings as assistant overrides on every call
(`lib/voice/vapi-call-config.ts`). Dashboard values for these are superseded while
overrides are active.

## Knobs

| Env var | Default | Meaning | Tradeoff |
|---|---|---|---|
| `NEXT_PUBLIC_VAPI_WAIT_SECONDS` | `0.8` | Silence after you stop before the AI replies | Higher = tolerates thinking pauses mid-thought; lower = snappier but cuts you off |
| `NEXT_PUBLIC_VAPI_BARGE_WORDS` | `1` | Words you must say to cut the AI off | Lower = instant barge-in; may trigger on backchannels ("oo", "mm") |
| `NEXT_PUBLIC_VAPI_BACKOFF_SECONDS` | `1` | AI silence after being interrupted | Higher = more room to take the floor |

Restart the dev server after changing values.

## Manual real-call regression checklist

Run after any pacing/prompt change (these cannot be unit-tested):

1. **Barge-in**: start a Casual call, interrupt the AI mid-sentence with "Teka lang."
   → AI stops within a word or two; transcript marks the AI turn as interrupted
   (check `rawTranscript` on the session, `interrupted: true`).
2. **Thinking pause**: say "Gusto ko sana..." then pause ~1 second, then continue.
   → AI does not jump in during the pause; your sentence lands as ONE turn.
3. **Filler tolerance**: use "ano...", "parang..." mid-sentence.
   → same as above; no premature reply.
4. **Latency feel**: after you clearly finish a sentence, the AI should start
   replying in roughly a second. If it feels laggy, lower `WAIT_SECONDS`; if it
   keeps cutting you off, raise it.
5. **Backoff**: interrupt the AI, then stay silent.
   → AI waits (~backoff) before resuming, and does not restart its cancelled monologue.
6. **Metrics sanity**: end the session and check the metrics strip — interruption
   count matches what you did; talk share is plausible.
