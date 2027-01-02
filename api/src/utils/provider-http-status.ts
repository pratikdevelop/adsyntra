/**
 * Maps an HTTP status returned by Google Ads / Meta to the status AdSyntra's own
 * API should return to its client.
 *
 * AdSyntra's own 401 means "your Clerk session is missing or invalid". A 401
 * from a provider means "the connected provider token/permission is not
 * usable", which must not look like an AdSyntra sign-out, so it is mapped to 403.
 * Provider server errors and unexpected statuses become 502 (bad gateway).
 */
export function mapProviderHttpStatus(status: number): number {
    if (!Number.isInteger(status)) return 502;
    if (status === 429) return 429;
    if (status === 401 || status === 403) return 403;
    if (status === 400 || status === 404 || status === 409 || status === 422) {
        return status;
    }
    if (status >= 400 && status < 500) return 400;
    return 502;
}
