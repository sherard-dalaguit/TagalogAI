import dbConnect from "@/lib/mongoose";
import VoiceSession from "@/database/voice-session.model";
import { getDailyLimitSeconds, getDayRange, getUsageTimezone } from "./usage-config";

export async function getDailyUsage(userId: string) {
  await dbConnect();

  const dailyLimitSeconds = getDailyLimitSeconds();
  const { start, end } = getDayRange(new Date(), getUsageTimezone());

  const sessions = await VoiceSession.find({
    userId,
    createdAt: { $gte: start, $lte: end }
  });

  const totalSeconds = sessions.reduce((acc, session) => acc + (session.durationSeconds || 0), 0);

  return {
    totalSeconds,
    dailyLimitSeconds,
    remainingSeconds: Math.max(0, dailyLimitSeconds - totalSeconds)
  };
}
