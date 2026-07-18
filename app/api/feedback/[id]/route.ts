import {NextResponse} from "next/server";
import dbConnect from "@/lib/mongoose";
import FeedbackSummary, {IFeedbackSummaryDoc} from "@/database/feedback-summary.model";
import {runAIReview} from "@/lib/server/runAIReview";
import {applySessionToUserProfile} from "@/lib/server/fluency-profile";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const { userId, transcript, correctionIntensity, taglishMode, preferredTone,
          scenarioId, scenarioTitle, aiRole, scenarioStages, tagalogFeedbackStyle,
          datingContext } = await request.json();

  console.log('Transcript used in /api/feedback/[id]: ', transcript)

  const scenarioContext = scenarioId
    ? { id: scenarioId, title: scenarioTitle ?? scenarioId, aiRole: aiRole ?? "AI character", stages: scenarioStages ?? [] }
    : null;

  const feedback = await runAIReview(userId, id, transcript, correctionIntensity, taglishMode, preferredTone, scenarioContext, tagalogFeedbackStyle ?? "natural", datingContext ?? null);

  await dbConnect();

  const feedbackSummary: IFeedbackSummaryDoc = await FeedbackSummary.create(feedback)

  // Fold this session's insights into the persistent fluency memory.
  // Best-effort: a profile failure must not break feedback delivery.
  try {
    await applySessionToUserProfile(userId, {
      mistakes: (feedback.topRecurringMistakes ?? []).map((m) => ({
        category: m.category,
        mistake: m.mistake,
      })),
      usefulPhrases: feedback.usefulPhrases ?? [],
      nextSessionFocus: feedback.nextSessionFocus,
      scenarioId: scenarioId ?? undefined,
    });
  } catch (err) {
    console.error("Failed to update fluency profile:", err);
  }

  return NextResponse.json({ success: true, data: feedbackSummary });
}

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;

  await dbConnect();

  const feedbackSummary = await FeedbackSummary.findOne({ sessionId: id });

  if (!feedbackSummary) {
    return NextResponse.json({ success: false, message: "Feedback not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: feedbackSummary });
}