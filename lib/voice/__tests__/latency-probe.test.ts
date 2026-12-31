import { describe, expect, it } from "vitest";
import {
  LATENCY_PROBE_DEFAULTS,
  LatencyRecorder,
  lastUtterance,
  median,
  percentile,
  summarizeLatency,
} from "../latency-probe";

/** Feeds voiced mic samples every 50 ms over [from, to]. */
function speak(rec: LatencyRecorder, from: number, to: number, level = 0.2) {
  for (let t = from; t <= to; t += 50) rec.micLevel(t, level);
}

describe("lastUtterance", () => {
  const cfg = { minUtteranceMs: 250, utteranceGapMs: 400 };

  it("groups samples separated by short gaps into one utterance", () => {
    expect(lastUtterance([0, 50, 100, 400, 450], cfg)).toEqual({ start: 0, end: 450 });
  });

  it("splits on long gaps and returns the last qualifying cluster", () => {
    expect(lastUtterance([0, 100, 300, 1000, 1300], cfg)).toEqual({ start: 1000, end: 1300 });
  });

  it("ignores clicks shorter than the minimum utterance", () => {
    expect(lastUtterance([0, 100, 300, 2000], cfg)).toEqual({ start: 0, end: 300 });
    expect(lastUtterance([2000], cfg)).toBeNull();
  });
});

describe("LatencyRecorder", () => {
  it("measures from the last voiced learner sample to agent audio start", () => {
    const rec = new LatencyRecorder();
    speak(rec, 1000, 2500);
    const result = rec.agentAudioStart(3700);
    expect(result).toMatchObject({ kind: "sample", sample: { latencyMs: 1200, turn: 1 } });
  });

  it("ignores sub-threshold mic noise", () => {
    const rec = new LatencyRecorder();
    speak(rec, 1000, 2500);
    speak(rec, 2550, 3500, LATENCY_PROBE_DEFAULTS.micThreshold / 2);
    expect(rec.agentAudioStart(3700)).toMatchObject({ sample: { latencyMs: 1200 } });
  });

  it("excludes the opening greeting when the learner has not spoken", () => {
    const rec = new LatencyRecorder();
    expect(rec.agentAudioStart(500)).toMatchObject({
      kind: "excluded",
      exclusion: { reason: "no-learner-speech" },
    });
  });

  it("excludes turns where the learner was still talking (overlap)", () => {
    const rec = new LatencyRecorder();
    speak(rec, 1000, 2500);
    expect(rec.agentAudioStart(2550)).toMatchObject({ exclusion: { reason: "overlap" } });
  });

  it("only counts learner speech after the previous agent audio ended", () => {
    const rec = new LatencyRecorder();
    speak(rec, 0, 1000);
    rec.agentAudioStart(2000);
    // Echo of the agent while it talks, before its audio ends at 4000 (speech-end 5000).
    speak(rec, 2500, 3500);
    rec.agentAudioEnd(5000);
    // Agent resumes without the learner speaking.
    expect(rec.agentAudioStart(6000)).toMatchObject({
      exclusion: { reason: "no-learner-speech" },
    });
    speak(rec, 7000, 8000);
    expect(rec.agentAudioStart(9100)).toMatchObject({ sample: { latencyMs: 1100, turn: 3 } });
  });

  it("records an approximate breakdown from client receipt times", () => {
    const rec = new LatencyRecorder();
    speak(rec, 1000, 2000);
    rec.userFinalTranscript(2300);
    rec.modelOutput(2700);
    rec.modelOutput(2800);
    expect(rec.agentAudioStart(3200)).toMatchObject({
      sample: { latencyMs: 1200, transcriptFinalMs: 300, firstModelOutputMs: 700 },
    });
  });

  it("keeps samples and exclusions across turns", () => {
    const rec = new LatencyRecorder();
    rec.agentAudioStart(100);
    rec.agentAudioEnd(1500);
    speak(rec, 2000, 3000);
    rec.agentAudioStart(4000);
    expect(rec.getSamples()).toHaveLength(1);
    expect(rec.getExclusions()).toHaveLength(1);
  });
});

describe("summary statistics", () => {
  it("computes nearest-rank p90", () => {
    const values = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
    expect(percentile(values, 90)).toBe(900);
    expect(percentile([5], 90)).toBe(5);
    expect(percentile([], 90)).toBeNull();
  });

  it("computes the median for odd and even n", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(3);
  });

  it("summarizes", () => {
    expect(summarizeLatency([1200, 900, 1500])).toEqual({
      n: 3,
      medianMs: 1200,
      p90Ms: 1500,
      minMs: 900,
      maxMs: 1500,
    });
  });
});
