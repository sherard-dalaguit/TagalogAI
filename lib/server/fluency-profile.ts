import dbConnect from "@/lib/mongoose";
import FluencyProfile, { IFluencyProfileDoc } from "@/database/fluency-profile.model";
import {
  applySessionInsights,
  emptyFluencyProfile,
  FluencyProfileData,
  SessionInsights,
} from "@/lib/fluency/profile-updater";

export async function getOrCreateFluencyProfile(
  userId: string
): Promise<IFluencyProfileDoc> {
  await dbConnect();
  const existing = await FluencyProfile.findOne({ userId });
  if (existing) return existing;
  return FluencyProfile.create({ userId, ...emptyFluencyProfile() });
}

/** Folds one session's review insights into the user's stored profile. */
export async function applySessionToUserProfile(
  userId: string,
  insights: SessionInsights
): Promise<void> {
  const doc = await getOrCreateFluencyProfile(userId);
  const current: FluencyProfileData = {
    weaknesses: doc.weaknesses,
    learnedPhrases: doc.learnedPhrases,
    comfortableTopics: doc.comfortableTopics,
    difficultTopics: doc.difficultTopics,
    recentScenarios: doc.recentScenarios,
    currentFocus: doc.currentFocus,
  };
  const updated = applySessionInsights(current, insights);
  await FluencyProfile.updateOne({ userId }, { $set: updated });
}
