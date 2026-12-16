import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";

const ALLOWED_QUERY_KEYS = [
  "businessDescription",
  "businessName",
  "businessModel",
  "industry",
  "productOrService",
  "objective",
  "q",
  "provider",
] as const;

export async function GET(request: Request) {
  try {
    const { userId, getToken } = await auth();
    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Authentication required." },
        { status: 401 },
      );
    }

    const token = await getToken();
    if (!token) {
      return NextResponse.json(
        { success: false, message: "Unable to retrieve authentication token." },
        { status: 401 },
      );
    }

    const backendUrl = process.env.BACKEND_API_URL || "http://localhost:5000";
    const requestUrl = new URL(request.url);
    const params = new URLSearchParams();

    for (const key of ALLOWED_QUERY_KEYS) {
      const value = requestUrl.searchParams.get(key);
      if (value !== null) params.set(key, value);
    }

    const response = await axios.get(
      `${backendUrl}/api/campaign-templates?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 15000,
      },
    );

    return NextResponse.json(response.data, { status: response.status });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: "Unable to load campaign templates from the API.",
        },
        { status: error.response?.status || 502 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Internal server error.",
      },
      { status: 500 },
    );
  }
}
