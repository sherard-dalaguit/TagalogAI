import { NextResponse } from "next/server";
import { auth } from "@/auth";
import dbConnect from "@/lib/mongoose";
import FluencyProfile from "@/database/fluency-profile.model";
import { getOrCreateFluencyProfile } from "@/lib/server/fluency-profile";

export async function GET(): Promise<NextResponse> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const profile = await getOrCreateFluencyProfile(user.id);
  return NextResponse.json({ success: true, data: profile });
}

/**
 * Edits the user-controllable parts of the fluency memory (SRS §18.3:
 * stored insights can be edited or deleted).
 */
export async function PATCH(request: Request): Promise<NextResponse> {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const {
    comfortableTopics,
    difficultTopics,
    currentFocus,
    removeWeaknessIds,
    removePhraseIds,
  } = body;

  await dbConnect();
  const doc = await getOrCreateFluencyProfile(user.id);

  if (Array.isArray(comfortableTopics)) doc.comfortableTopics = comfortableTopics.map(String);
  if (Array.isArray(difficultTopics)) doc.difficultTopics = difficultTopics.map(String);
  if (currentFocus !== undefined) doc.currentFocus = String(currentFocus);
  if (Array.isArray(removeWeaknessIds)) {
    doc.weaknesses = doc.weaknesses.filter((w) => !removeWeaknessIds.includes(w.id));
  }
  if (Array.isArray(removePhraseIds)) {
    doc.learnedPhrases = doc.learnedPhrases.filter((p) => !removePhraseIds.includes(p.id));
  }

  await FluencyProfile.updateOne(
    { userId: user.id },
    {
      $set: {
        comfortableTopics: doc.comfortableTopics,
        difficultTopics: doc.difficultTopics,
        currentFocus: doc.currentFocus,
        weaknesses: doc.weaknesses,
        learnedPhrases: doc.learnedPhrases,
      },
    }
  );

  return NextResponse.json({ success: true, data: doc });
}
