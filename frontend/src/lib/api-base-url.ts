const DEFAULT_LOCAL_API_URL = "http://localhost:5000";

function stripTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

/**
 * Resolves the backend API base URL for browser/client callers.
 * Checks NEXT_PUBLIC_API_BASE_URL and NEXT_PUBLIC_API_URL consistently.
 */
export function getClientApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    "";

  if (configured) {
    return stripTrailingSlashes(configured);
  }

  return DEFAULT_LOCAL_API_URL;
}

/**
 * Resolves the backend API base URL for Next.js server components and Route Handlers.
 * Prefers server-side BACKEND_API_URL before falling back to public env vars.
 */
export function getServerApiBaseUrl(): string {
  const configured =
    process.env.BACKEND_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    "";

  if (configured) {
    return stripTrailingSlashes(configured);
  }

  return DEFAULT_LOCAL_API_URL;
}
