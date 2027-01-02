import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";
import { getSafeProxyError, privateNoStoreJson } from "@/lib/api-proxy-response";

export async function GET() {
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
    const response = await axios.get(`${backendUrl}/api/onboarding/business-profile`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });

    return privateNoStoreJson(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const safeError = getSafeProxyError(
      error,
      "Unable to load your saved business profile.",
      "Loading your saved business profile timed out.",
    );
    return privateNoStoreJson(safeError.body, { status: safeError.status });
  }
}

export async function PATCH(request: Request) {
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return privateNoStoreJson(
        { success: false, message: "Request body must be valid JSON." },
        { status: 400 },
      );
    }
    const backendUrl = getServerApiBaseUrl();
    const response = await axios.patch(
      `${backendUrl}/api/onboarding/business-profile`,
      body,
      {
        headers: { Authorization: `Bearer ${token}` },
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
      "Unable to update your saved business profile.",
      "Updating your saved business profile timed out.",
    );
    return privateNoStoreJson(safeError.body, { status: safeError.status });
  }
}

export async function POST(request: Request) {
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return privateNoStoreJson(
        { success: false, message: "Request body must be valid JSON." },
        { status: 400 },
      );
    }
    const backendUrl = getServerApiBaseUrl();
    const response = await axios.post(
      `${backendUrl}/api/onboarding/business-profile`,
      body,
      {
        headers: { Authorization: `Bearer ${token}` },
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
      "Unable to save your business profile.",
      "Saving your business profile timed out.",
    );
    return privateNoStoreJson(safeError.body, { status: safeError.status });
  }
}
