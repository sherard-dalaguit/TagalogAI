/**
 * Response-latency measurement for voice turns. Pure and framework-free.
 *
 * WHAT IS MEASURED
 *   latency = agentAudioStart − learnerSpeechEnd
 *
 *   learnerSpeechEnd  The last microphone level sample at or above
 *                     `micThreshold` in the learner's final utterance before
 *                     the agent spoke. Source: Daily local-audio-level
 *                     observer (the same audio Vapi receives), sampled every
 *                     `micSampleIntervalMs`.
 *   agentAudioStart   The Vapi SDK `speech-start` event: the first remote
 *                     audio-level sample above 0.01, i.e. the moment agent
 *                     audio is arriving at the browser. Sampled by the SDK
 *                     every 100 ms.
 *
 *   The figure therefore includes endpointing (the configured silence wait),
 *   speech recognition, the LLM, speech synthesis and network transport in
 *   both directions. It excludes speaker/output-device buffering on the
 *   learner's machine. Resolution is bounded by the two sampling intervals
 *   (≈ ±150 ms worst case).
 *
 * WHICH TURNS COUNT
 *   A turn yields a sample only when a learner utterance (≥ minUtteranceMs of
 *   voiced audio, gaps ≤ utteranceGapMs) happened after the agent's previous
 *   audio ended and the learner was silent for at least overlapGuardMs before
 *   the agent started. Otherwise the turn is excluded with a reason:
 *   - "no-learner-speech": e.g. the opening greeting, or the agent resuming
 *     after a mid-reply pause.
 *   - "overlap": the learner was still talking (barge-in, backchannel, or
 *     speaker echo), so there is no clean end-of-speech to measure from.
 *
 * Optional breakdown (client receipt times, so network jitter is included):
 * time to the learner's final transcript and to the first model-output
 * message, both measured from learnerSpeechEnd.
 */

export interface LatencyProbeConfig {
  /** Mic level (0–1) treated as voiced. */
  micThreshold: number;
  /** Interval requested from the local audio-level observer. */
  micSampleIntervalMs: number;
  /** Minimum voiced span for a cluster of samples to count as speech. */
  minUtteranceMs: number;
  /** Voiced samples closer than this belong to the same utterance. */
  utteranceGapMs: number;
  /** Learner voiced this close to agent start ⇒ overlap, not a clean turn. */
  overlapGuardMs: number;
  /** The SDK emits speech-end this long after the last audible agent sample. */
  agentSpeechEndDelayMs: number;
}

export const LATENCY_PROBE_DEFAULTS: LatencyProbeConfig = {
  micThreshold: 0.02,
  micSampleIntervalMs: 50,
  minUtteranceMs: 250,
  utteranceGapMs: 400,
  overlapGuardMs: 150,
  agentSpeechEndDelayMs: 1000,
};

export interface LatencySample {
  turn: number;
  learnerSpeechEndAt: number;
  agentAudioStartAt: number;
  latencyMs: number;
  /** learnerSpeechEnd → final user transcript received (approximate). */
  transcriptFinalMs?: number;
  /** learnerSpeechEnd → first model-output message received (approximate). */
  firstModelOutputMs?: number;
}

export type LatencyExclusionReason = "no-learner-speech" | "overlap";

export interface LatencyExclusion {
  turn: number;
  agentAudioStartAt: number;
  reason: LatencyExclusionReason;
}

export type LatencyTurnResult =
  | { kind: "sample"; sample: LatencySample }
  | { kind: "excluded"; exclusion: LatencyExclusion };

interface Cluster {
  start: number;
  end: number;
}

export class LatencyRecorder {
  private config: LatencyProbeConfig;
  private voicedSamples: number[] = [];
  private userFinals: number[] = [];
  private modelOutputs: number[] = [];
  private previousAgentAudioEnd = Number.NEGATIVE_INFINITY;
  private turn = 0;
  private samples: LatencySample[] = [];
  private exclusions: LatencyExclusion[] = [];

  constructor(config: LatencyProbeConfig = LATENCY_PROBE_DEFAULTS) {
    this.config = config;
  }

  micLevel(at: number, level: number): void {
    if (level >= this.config.micThreshold) this.voicedSamples.push(at);
  }

  userFinalTranscript(at: number): void {
    this.userFinals.push(at);
  }

  modelOutput(at: number): void {
    this.modelOutputs.push(at);
  }

  /** Vapi SDK `speech-start`. */
  agentAudioStart(at: number): LatencyTurnResult {
    this.turn++;
    const turn = this.turn;
    const voiced = this.voicedSamples.filter(
      (t) => t > this.previousAgentAudioEnd && t <= at
    );
    const utterance = lastUtterance(voiced, this.config);

    const finals = this.userFinals;
    const outputs = this.modelOutputs;
    this.voicedSamples = this.voicedSamples.filter((t) => t > at);
    this.userFinals = [];
    this.modelOutputs = [];

    if (!utterance) {
      return this.exclude(turn, at, "no-learner-speech");
    }
    if (at - utterance.end < this.config.overlapGuardMs) {
      return this.exclude(turn, at, "overlap");
    }

    const firstAfter = (times: number[], from: number) =>
      times.find((t) => t >= from && t <= at);
    const final = firstAfter(finals, utterance.start);
    const output = firstAfter(outputs, utterance.end);

    const sample: LatencySample = {
      turn,
      learnerSpeechEndAt: utterance.end,
      agentAudioStartAt: at,
      latencyMs: Math.round(at - utterance.end),
      ...(final !== undefined && { transcriptFinalMs: Math.round(final - utterance.end) }),
      ...(output !== undefined && { firstModelOutputMs: Math.round(output - utterance.end) }),
    };
    this.samples.push(sample);
    return { kind: "sample", sample };
  }

  /** Vapi SDK `speech-end` (fires agentSpeechEndDelayMs after the last audible sample). */
  agentAudioEnd(at: number): void {
    this.previousAgentAudioEnd = at - this.config.agentSpeechEndDelayMs;
  }

  getSamples(): LatencySample[] {
    return this.samples.map((s) => ({ ...s }));
  }

  getExclusions(): LatencyExclusion[] {
    return this.exclusions.map((e) => ({ ...e }));
  }

  private exclude(
    turn: number,
    at: number,
    reason: LatencyExclusionReason
  ): LatencyTurnResult {
    const exclusion = { turn, agentAudioStartAt: at, reason };
    this.exclusions.push(exclusion);
    return { kind: "excluded", exclusion };
  }
}

/** Groups voiced timestamps into utterances and returns the last qualifying one. */
export function lastUtterance(
  voiced: number[],
  config: Pick<LatencyProbeConfig, "minUtteranceMs" | "utteranceGapMs">
): Cluster | null {
  const clusters: Cluster[] = [];
  for (const t of voiced) {
    const current = clusters[clusters.length - 1];
    if (current && t - current.end <= config.utteranceGapMs) {
      current.end = t;
    } else {
      clusters.push({ start: t, end: t });
    }
  }
  for (let i = clusters.length - 1; i >= 0; i--) {
    if (clusters[i].end - clusters[i].start >= config.minUtteranceMs) return clusters[i];
  }
  return null;
}

export interface LatencySummary {
  n: number;
  medianMs: number | null;
  p90Ms: number | null;
  minMs: number | null;
  maxMs: number | null;
}

/** Nearest-rank percentile (p in 0–100) of an unsorted list. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

/** Median as the mean of the two middle values for even n. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function summarizeLatency(values: number[]): LatencySummary {
  return {
    n: values.length,
    medianMs: median(values),
    p90Ms: percentile(values, 90),
    minMs: values.length ? Math.min(...values) : null,
    maxMs: values.length ? Math.max(...values) : null,
  };
}
