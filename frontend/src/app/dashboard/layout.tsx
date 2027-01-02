import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import OnboardingStatusUnavailable from "@/components/OnboardingStatusUnavailable";
import { fetchOnboardingGateStatus } from "@/lib/onboarding-gate";
import DashboardShell from "./dashboard-shell";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const session = await auth.protect();

  // A signup whose onboarding failed or was abandoned must finish it before the
  // dashboard is usable. The server decides; the browser cannot skip it.
  const token = await session.getToken();
  const gate = token ? await fetchOnboardingGateStatus(token) : { ok: false as const };
  if (!gate.ok) return <OnboardingStatusUnavailable />;
  if (gate.status.state !== "COMPLETE") redirect("/onboarding?resume=1");

  return <DashboardShell>{children}</DashboardShell>;
}
