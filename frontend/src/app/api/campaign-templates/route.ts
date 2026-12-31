import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { copyAllowedCampaignTemplateQueryParams } from "@/features/campaign-template-picker/campaign-template-query-params";
import { getServerApiBaseUrl } from "@/lib/api-base-url";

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

    const backendUrl = getServerApiBaseUrl();
    const requestUrl = new URL(request.url);
    const params = copyAllowedCampaignTemplateQueryParams(requestUrl.searchParams);

    const response = await axios.get(
      `${backendUrl}/api/campaign-templates?${params.toString()}`,
      {
        headers: { Authorization: `Bearer ${token}` },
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
        error.response?.data || {
          success: false,
          message:
            status === 504
              ? "Loading campaign templates timed out."
              : "Unable to load campaign templates from the API.",
        },
        { status },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error.",
      },
      { status: 500 },
    );
  }
}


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
      `${backendUrl}/api/campaign-templates/personalization/suggestions`,
      body,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        timeout: 35_000,
      },
    );

    return NextResponse.json(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT"
        ? 504
        : error.response?.status || 502;
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: status === 504
            ? "Personalization analysis timed out. Please try again."
            : "Unable to generate personalization suggestions from the API.",
        },
        { status },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error.",
      },
      { status: 500 },
    );
  }
}
