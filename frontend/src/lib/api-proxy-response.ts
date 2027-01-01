import { NextResponse } from "next/server";
import axios from "axios";

export interface SafeProxyError {
  status: number;
  code: string | null;
  body: {
    success: false;
    message: string;
  };
}

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
};

export function privateNoStoreJson(
  body: unknown,
  init: ResponseInit = {},
): NextResponse {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", PRIVATE_HEADERS["Cache-Control"]);
  headers.set("Pragma", PRIVATE_HEADERS.Pragma);
  return NextResponse.json(body, { ...init, headers });
}

/**
 * Keep actionable validation errors while preventing upstream provider
 * payloads, resource identifiers, tokens or request URLs from reaching the
 * browser. Server failures deliberately use generic messages.
 */
export function getSafeProxyError(
  error: unknown,
  fallbackMessage: string,
  timeoutMessage: string,
): SafeProxyError {
  const isAxios = axios.isAxiosError(error);
  const rawStatus = isAxios ? error.response?.status : undefined;
  const status = isAxios
    ? error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
      ? 504
      : Number.isInteger(rawStatus) && rawStatus! >= 400 && rawStatus! <= 599
        ? rawStatus!
        : 502
    : 500;
  const code = isAxios && typeof error.code === "string"
    ? error.code.slice(0, 64)
    : null;

  let message = status === 504 ? timeoutMessage : fallbackMessage;
  if (status >= 400 && status < 500 && isAxios) {
    const data: unknown = error.response?.data;
    const candidate = data && typeof data === "object" && !Array.isArray(data)
      ? (data as Record<string, unknown>).message
      : null;
    if (
      typeof candidate === "string" &&
      candidate.trim().length > 0 &&
      candidate.length <= 300 &&
      !/(?:access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|Bearer\s+|ya29\.|EAA[A-Za-z0-9]|customers\/\d+|act_\d+|https?:\/\/)/i.test(candidate)
    ) {
      message = candidate.trim();
    }
  }

  return {
    status,
    code,
    body: {
      success: false,
      message,
    },
  };
}

export function logSafeProxyFailure(
  label: string,
  error: unknown,
  status: number,
): void {
  console.error(label, {
    status,
    code: axios.isAxiosError(error) ? error.code ?? null : null,
    errorName: error instanceof Error ? error.name : typeof error,
  });
}
