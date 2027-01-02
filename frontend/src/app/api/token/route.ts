import { auth } from "@clerk/nextjs/server";
import { getSafeProxyError, logSafeProxyFailure, privateNoStoreJson } from "@/lib/api-proxy-response";


export async function GET(request: Request) {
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



        return privateNoStoreJson(
            { token, userId },
            { headers: { "Cache-Control": "private, no-store" } }
        );
    } catch (error) {
        const safeError = getSafeProxyError(
            error,
            "Unable to retrieve your authentication token.",
            "Authentication token retrieval timed out.",
        );
        logSafeProxyFailure("Token fetch route failed.", error, safeError.status);
        return privateNoStoreJson(safeError.body, { status: safeError.status });
    }
}