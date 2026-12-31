import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";

export async function GET(request: Request) {
    try {
        // Get the authenticated Clerk session
        const { userId, getToken } = await auth();

        if (!userId) {
            return NextResponse.json(
                { success: false, message: "Authentication required." },
                { status: 401 }
            );
        }

        const token = await getToken();

        if (!token) {
            return NextResponse.json(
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

        return NextResponse.json(response.data, {
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        if (axios.isAxiosError(error)) {
            console.error(
                "Backend campaigns API error:",
                error.response?.data || error.message
            );
            const status =
                error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
                    ? 504
                    : error.response?.status || 502;

            return NextResponse.json(
                error.response?.data || {
                    success: false,
                    message:
                        status === 504
                            ? "Loading campaigns timed out."
                            : "Failed to fetch campaigns",
                },
                { status }
            );
        }

        console.error("Campaign route error:", error);

        return NextResponse.json(
            { success: false, message: "Internal server error" },
            { status: 500 }
        );
    }
}


export async function POST(request: Request) {
    try {
        const { userId, getToken } = await auth();

        if (!userId) {
            return NextResponse.json(
                { success: false, message: "Authentication required." },
                { status: 401 }
            );
        }

        const token = await getToken();

        if (!token) {
            return NextResponse.json(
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
            return NextResponse.json(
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

        return NextResponse.json(response.data, {
            status: response.status,
            headers: { "Cache-Control": "private, no-store" },
        });
    } catch (error) {
        if (axios.isAxiosError(error)) {
            console.error(
                "Backend campaign creation error:",
                error.response?.data || error.message
            );
            const status =
                error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
                    ? 504
                    : error.response?.status || 502;

            return NextResponse.json(
                error.response?.data || {
                    success: false,
                    message:
                        status === 504
                            ? "Campaign request timed out."
                            : "Failed to create campaign.",
                },
                { status }
            );
        }

        console.error("Campaign creation route error:", error);

        return NextResponse.json(
            {
                success: false,
                message: "Internal server error",
            },
            { status: 500 }
        );
    }
}
