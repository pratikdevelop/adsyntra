import { getClientApiBaseUrl } from "@/lib/api-base-url";

export async function authenticatedApiRequest(
    endpoint: string,
    token: string,
    options: RequestInit = {},
) {
    const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const response = await fetch(
        `${getClientApiBaseUrl()}${normalizedEndpoint}`,
        {
            ...options,
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
                ...options.headers,
            },
        },
    );

    const rawText = await response.text();
    let data: { message?: string } | null = null;
    if (rawText) {
        try {
            data = JSON.parse(rawText) as { message?: string };
        } catch {
            data = null;
        }
    }

    if (!response.ok) {
        throw new Error(
            data?.message || `API Error: ${response.status}`,
        );
    }

    return data ?? {};
}