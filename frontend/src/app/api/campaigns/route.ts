import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";
import { getSafeProxyError, logSafeProxyFailure, privateNoStoreJson } from "@/lib/api-proxy-response";

export async function GET(request: Request) {
    try {
        // Get the authenticated Clerk session
        const { userId, getToken } = await auth();

        if (!userId) {
            return privateNoStoreJson(
                { success: false, message: "Authentication required." },
                { status: 401 }
            );
        }

        const token = await getToken();

        if (!token) {
            return privateNoStoreJson(
                { success: false, message: "Unable to retrieve authentication token." },
                { status: 401 }
            );
        }

        const backendUrl = getServerApiBaseUrl();

        const url = new URL(request.url);

        const response = await axios.get(
            `${backendUrl}/api/campaigns`,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                params: {
                    googlePageToken:
                        url.searchParams.get("googlePageToken") || undefined,
                    metaPageToken:
                        url.searchParams.get("metaPageToken") || undefined,
                    datePreset:
                        url.searchParams.get("datePreset") || "LAST_30_DAYS",
                },
                timeout: 20_000,
            }
        );

        return privateNoStoreJson(response.data, {
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        const safeError = getSafeProxyError(
            error,
            "Failed to fetch campaigns.",
            "Loading campaigns timed out.",
        );
        logSafeProxyFailure("Campaign list proxy failed.", error, safeError.status);
        return privateNoStoreJson(safeError.body, { status: safeError.status });
    }
}


export async function POST(request: Request) {
    try {
        const { userId, getToken } = await auth();

        if (!userId) {
            return privateNoStoreJson(
                { success: false, message: "Authentication required." },
                { status: 401 }
            );
        }

        const token = await getToken();

        if (!token) {
            return privateNoStoreJson(
                {
                    success: false,
                    message: "Unable to retrieve authentication token.",
                },
                { status: 401 }
            );
        }

        let payload: unknown;
        try {
            payload = await request.json();
        } catch {
            return privateNoStoreJson(
                { success: false, message: "Request body must be valid JSON." },
                { status: 400 }
            );
        }

        const backendUrl = getServerApiBaseUrl();
        const incomingIdempotencyKey = request.headers.get("Idempotency-Key");

        const response = await axios.post(
            `${backendUrl}/api/campaigns`,
            payload,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                    ...(incomingIdempotencyKey
                        ? { "Idempotency-Key": incomingIdempotencyKey }
                        : {}),
                },
                timeout: 45_000,
            }
        );

        return privateNoStoreJson(response.data, {
            status: response.status,
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        const safeError = getSafeProxyError(
            error,
            "Failed to create campaign.",
            "Campaign request timed out.",
        );
        logSafeProxyFailure("Campaign creation proxy failed.", error, safeError.status);
        return privateNoStoreJson(safeError.body, { status: safeError.status });
    }
}
