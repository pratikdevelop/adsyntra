import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";

async function getBackendAuth() {
  const { userId, getToken } = await auth();
  if (!userId) {
    return { error: NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 }) };
  }

  const token = await getToken();
  if (!token) {
    return { error: NextResponse.json({ success: false, message: "Unable to retrieve authentication token." }, { status: 401 }) };
  }

  return {
    backendUrl: getServerApiBaseUrl(),
    token,
  };
}

export async function GET() {
  try {
    const authResult = await getBackendAuth();
    if ("error" in authResult) return authResult.error;

    const response = await axios.get(`${authResult.backendUrl}/api/campaign-templates/context`, {
      headers: { Authorization: `Bearer ${authResult.token}` },
      timeout: 15000,
    });
    return NextResponse.json(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status =
        error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
          ? 504
          : error.response?.status || 502;
      return NextResponse.json(
        error.response?.data || { success: false, message: "Unable to load saved Template Finder details." },
        { status },
      );
    }
    return NextResponse.json(
      { success: false, message: "Unable to load saved Template Finder details." },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const authResult = await getBackendAuth();
    if ("error" in authResult) return authResult.error;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Request body must be valid JSON." },
        { status: 400 },
      );
    }

    const response = await axios.put(
      `${authResult.backendUrl}/api/campaign-templates/context`,
      body,
      {
        headers: {
          Authorization: `Bearer ${authResult.token}`,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      },
    );
    return NextResponse.json(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status =
        error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
          ? 504
          : error.response?.status || 502;
      return NextResponse.json(
        error.response?.data || { success: false, message: "Unable to save Template Finder details." },
        { status },
      );
    }
    return NextResponse.json(
      { success: false, message: "Unable to save Template Finder details." },
      { status: 500 },
    );
  }
}
