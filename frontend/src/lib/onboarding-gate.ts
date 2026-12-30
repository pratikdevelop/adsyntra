import { getServerApiBaseUrl } from "@/lib/api-base-url";

export type OnboardingGateState = "COMPLETE" | "IN_PROGRESS" | "NOT_STARTED";

export interface OnboardingGateStatus {
  state: OnboardingGateState;
  reason: string;
  resume?: { id: string; mode: string; status: string; currentStep: string | null; path: string };
}

export type OnboardingGateResult =
  | { ok: true; status: OnboardingGateStatus }
  | { ok: false };

const STATUS_TIMEOUT_MS = 8_000;

function isGateStatus(value: unknown): value is OnboardingGateStatus {
  if (typeof value !== "object" || value === null) return false;
  const state = (value as { state?: unknown }).state;
  return state === "COMPLETE" || state === "IN_PROGRESS" || state === "NOT_STARTED";
}

export async function fetchOnboardingGateStatus(token: string): Promise<OnboardingGateResult> {
  try {
    const response = await fetch(`${getServerApiBaseUrl()}/api/onboarding/status`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false };
    const data: unknown = await response.json();
    return isGateStatus(data) ? { ok: true, status: data } : { ok: false };
  } catch {
    return { ok: false };
  }
}
