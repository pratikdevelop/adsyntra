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

function apiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL
    || process.env.NEXT_PUBLIC_API_BASE_URL
    || "http://localhost:5000"
  ).replace(/\/+$/, "");
}

function isGateStatus(value: unknown): value is OnboardingGateStatus {
  if (typeof value !== "object" || value === null) return false;
  const state = (value as { state?: unknown }).state;
  return state === "COMPLETE" || state === "IN_PROGRESS" || state === "NOT_STARTED";
}

/**
 * Server-side check used by the dashboard layout. It reports a failure instead of
 * guessing, so a network problem never lets an unfinished account through and
 * never silently locks a finished one out.
 */
export async function fetchOnboardingGateStatus(token: string): Promise<OnboardingGateResult> {
  try {
    const response = await fetch(`${apiBaseUrl()}/api/onboarding/status`, {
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
