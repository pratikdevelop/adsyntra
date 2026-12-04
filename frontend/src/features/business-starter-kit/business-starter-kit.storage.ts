import type { BusinessStarterKit } from "./business-starter-kit.types";

const STORAGE_KEY = "adsyntra.businessStarterKit.prototype.v1";

export function loadBusinessStarterKit(): BusinessStarterKit | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as BusinessStarterKit;
    if (
      parsed?.schemaVersion !== 1 ||
      !parsed.business ||
      !Array.isArray(parsed.starters)
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

export function saveBusinessStarterKit(kit: BusinessStarterKit): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(kit));
}

export function clearBusinessStarterKit(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
