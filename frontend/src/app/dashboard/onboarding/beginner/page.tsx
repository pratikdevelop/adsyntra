import { redirect } from "next/navigation";

type PageProps = {
  searchParams: Promise<{ onboardingRunId?: string | string[] }>;
};

export default async function LegacyBeginnerOnboardingPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const runId = Array.isArray(params.onboardingRunId) ? params.onboardingRunId[0] : params.onboardingRunId;
  redirect(runId ? `/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}` : "/onboarding");
}
