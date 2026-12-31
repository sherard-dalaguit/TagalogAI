# Response-latency measurement

Code: `lib/voice/latency-probe.ts` (pure, tested) and `lib/voice/latency-probe-attach.ts` (Vapi wiring).
Off unless `NEXT_PUBLIC_LATENCY_PROBE=true`. Logs timings only, never transcript text.

## Definition

**latency = agent audio start − learner speech end**, per conversational turn.

| Point              | Exact source                                                                                                                     | Resolution            |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Learner speech end | Last mic sample ≥ 0.02 level in the learner's final utterance, from Daily's local-audio-level observer (the audio Vapi receives) | 50 ms                 |
| Agent audio start  | Vapi SDK `speech-start`: first remote audio-level sample > 0.01, i.e. agent audio arriving at the browser                         | 100 ms (SDK-fixed)    |

The figure **includes** Vapi's endpointing decision (when the learner's turn is judged over), the
minimum start delay (the dashboard assistant's wait seconds, 0.8 s; per the SDK docs a floor that
pipeline time counts toward, not extra silence), speech recognition, the LLM, speech synthesis, and network transport both ways. It
**excludes** output-device buffering on the learner's machine (a few tens of ms, typically).
Worst-case sampling error ≈ ±150 ms per turn.

**Excluded turns** (reported, not hidden): `no-learner-speech` (opening greeting, agent resuming
after a pause) and `overlap` (learner still voiced within 150 ms of the agent starting: barge-in,
backchannel or echo).

The per-turn `transcriptFinalMs` and `firstModelOutputMs` fields are client receipt times of Vapi
messages, so they include network jitter. Treat them as an approximate breakdown, not a measurement.
`firstModelOutputMs` only appears if the assistant sends `model-output` client messages.

## Protocol (about 20 turns)

1. `.env.local`: `NEXT_PUBLIC_LATENCY_PROBE=true`. Record the model and pacing set
   on the Vapi dashboard assistant (the export cannot see them). Restart `npm run dev`.
2. Wear **headphones** (prevents speaker echo being counted as learner speech). Quiet room, wired or
   stable Wi-Fi. Note the network and location.
3. Open DevTools console, filter `latency-probe`. Confirm `[latency-probe] enabled`.
4. Casual mode. Speak ~22 normal turns: one or two sentences each, finish cleanly, then wait
   for the reply without interrupting. Mix short and long utterances.
5. End the call. In the console:
   - `__latencyProbe.summary()` → n, median, p90, min, max
   - `copy(__latencyProbe.json())` → paste into a file (full samples, exclusions, config).
6. Publish only if n ≥ 20 valid samples. State it as: _"Measured: median X ms, p90 Y ms, n = N
   turns, one tester, <network>, <date>; from end of learner speech to agent audio at the browser,
   including endpointing and a 0.8 s minimum start delay."_

Measuring the dev server against production Vapi is representative of the voice path. The Next.js
host is not in the audio loop: calls are browser ↔ Vapi directly.
