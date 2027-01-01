import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";
import { getSafeProxyError, privateNoStoreJson } from "@/lib/api-proxy-response";

export async function GET(request: Request) {
  try {
    const { userId, getToken } = await auth();
    if (!userId) {
      return privateNoStoreJson(
        { success: false, message: "Authentication required." },
        { status: 401 },
      );
    }

    const token = await getToken();
    if (!token) {
      return privateNoStoreJson(
        { success: false, message: "Unable to retrieve authentication token." },
        { status: 401 },
      );
    }

    const backendUrl = getServerApiBaseUrl();
    const requestUrl = new URL(request.url);
    const provider = requestUrl.searchParams.get("provider");

    const response = await axios.get(
      `${backendUrl}/api/campaign-capabilities`,
      {
        headers: { Authorization: `Bearer ${token}` },
        params: provider ? { provider } : undefined,
        timeout: 15000,
      },
    );

    return privateNoStoreJson(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const safeError = getSafeProxyError(
      error,
      "Unable to load campaign capability registry from the API.",
      "Loading campaign capabilities timed out.",
    );
    return privateNoStoreJson(safeError.body, { status: safeError.status });
  }
}
