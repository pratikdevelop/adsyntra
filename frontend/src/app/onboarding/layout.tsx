import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";

export default async function OnboardingLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  await auth.protect();
  return <>{children}</>;
}
