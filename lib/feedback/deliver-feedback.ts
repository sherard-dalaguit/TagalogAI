/**
 * Saves a finished session's transcript, then requests its AI feedback.
 * Never throws: failures come back as a result the UI can offer to retry.
 */

export interface DeliverFeedbackInput {
  sessionId: string;
  sessionPatch: unknown;
  feedbackRequest: unknown;
  /** Set on retry: what the previous attempt managed to save. */
  previous?: { transcriptSaved: boolean };
}

export interface DeliverFeedbackResult {
  ok: boolean;
  transcriptSaved: boolean;
}

export async function deliverFeedback(
  { sessionId, sessionPatch, feedbackRequest, previous }: DeliverFeedbackInput,
  fetchFn: typeof fetch = fetch
): Promise<DeliverFeedbackResult> {
  const send = (url: string, method: string, body: unknown) =>
    fetchFn(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  let transcriptSaved = previous?.transcriptSaved ?? false;
  try {
    if (!transcriptSaved) {
      const res = await send(`/api/sessions/${sessionId}`, "PATCH", sessionPatch);
      if (!res.ok) throw new Error(`Saving transcript failed (${res.status})`);
      transcriptSaved = true;
    }

    // The last attempt may have succeeded server-side with its response lost.
    // Posting again would duplicate the feedback and double-count mistakes.
    if (previous) {
      const existing = await fetchFn(`/api/feedback/${sessionId}`);
      if (existing.ok) return { ok: true, transcriptSaved };
    }

    // Check status before parsing: a 500 has an empty, non-JSON body.
    const res = await send(`/api/feedback/${sessionId}`, "POST", feedbackRequest);
    if (!res.ok) throw new Error(`Generating feedback failed (${res.status})`);
    const data = await res.json();
    if (!data.success || !data.data?._id) throw new Error("Feedback was not saved");
    return { ok: true, transcriptSaved };
  } catch (err) {
    console.error("Error delivering feedback:", err);
    return { ok: false, transcriptSaved };
  }
}
