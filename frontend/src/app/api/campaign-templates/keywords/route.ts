import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";

export async function POST(request: Request) {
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Request body must be valid JSON." },
        { status: 400 },
      );
    }

    const backendUrl = getServerApiBaseUrl();
    const response = await axios.post(
      `${backendUrl}/api/campaign-templates/keyword-assistance`,
      body,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        timeout: 25_000,
      },
    );

    return NextResponse.json(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const timedOut = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
      const status = timedOut ? 504 : error.response?.status || 502;
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: timedOut
            ? "AI keyword suggestions timed out. Please try again."
            : "Unable to generate AI keyword suggestions.",
        },
        { status },
      );
    }

    return NextResponse.json(
      { success: false, message: "Unable to generate AI keyword suggestions." },
      { status: 500 },
    );
  }
}
