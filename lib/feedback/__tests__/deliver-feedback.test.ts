import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deliverFeedback } from "../deliver-feedback";

const input = { sessionId: "s1", sessionPatch: { a: 1 }, feedbackRequest: { b: 2 } };
const saved = () => Response.json({ success: true, data: { _id: "f1" } });
const fail = (status: number) => new Response(null, { status });

function mockFetch(...responses: (Response | Error)[]) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const next = responses.shift()!;
    if (next instanceof Error) throw next;
    return next;
  });
  return { calls, fn: fn as unknown as typeof fetch };
}

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => void vi.restoreAllMocks());

describe("deliverFeedback", () => {
  it("saves the transcript, then generates feedback", async () => {
    const { fn, calls } = mockFetch(Response.json({}), saved());
    expect(await deliverFeedback(input, fn)).toEqual({ ok: true, transcriptSaved: true });
    expect(calls).toEqual(["PATCH /api/sessions/s1", "POST /api/feedback/s1"]);
  });

  it("reports a 500 with an empty body instead of throwing", async () => {
    const { fn } = mockFetch(Response.json({}), fail(500));
    expect(await deliverFeedback(input, fn)).toEqual({ ok: false, transcriptSaved: true });
  });

  it("stops and reports an unsaved transcript", async () => {
    const { fn, calls } = mockFetch(fail(500));
    expect(await deliverFeedback(input, fn)).toEqual({ ok: false, transcriptSaved: false });
    expect(calls).toHaveLength(1);
  });

  it("reports a network failure", async () => {
    const { fn } = mockFetch(Response.json({}), new TypeError("Failed to fetch"));
    expect(await deliverFeedback(input, fn)).toEqual({ ok: false, transcriptSaved: true });
  });

  it("retries only the feedback when the transcript is already saved", async () => {
    const { fn, calls } = mockFetch(fail(404), saved());
    const result = await deliverFeedback({ ...input, previous: { transcriptSaved: true } }, fn);
    expect(result.ok).toBe(true);
    expect(calls).toEqual(["GET /api/feedback/s1", "POST /api/feedback/s1"]);
  });

  it("does not generate twice when the earlier attempt actually succeeded", async () => {
    const { fn, calls } = mockFetch(saved());
    const result = await deliverFeedback({ ...input, previous: { transcriptSaved: true } }, fn);
    expect(result.ok).toBe(true);
    expect(calls).toEqual(["GET /api/feedback/s1"]);
  });
});
