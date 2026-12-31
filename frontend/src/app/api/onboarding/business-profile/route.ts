import { NextResponse } from "next/server";
import axios from "axios";
import { auth } from "@clerk/nextjs/server";
import { getServerApiBaseUrl } from "@/lib/api-base-url";

export async function GET() {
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
    const response = await axios.get(`${backendUrl}/api/onboarding/business-profile`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });

    return NextResponse.json(response.data, {
      status: response.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (axios.isAxiosError(error)) {
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: "Unable to load your saved business profile.",
        },
        { status: error.response?.status || 502 },
      );
    }

    return NextResponse.json(
      { success: false, message: "Unable to load your saved business profile." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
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
    const response = await axios.patch(
      `${backendUrl}/api/onboarding/business-profile`,
      body,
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
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: "Unable to update your saved business profile.",
        },
        { status: error.response?.status || 502 },
      );
    }

    return NextResponse.json(
      { success: false, message: "Unable to update your saved business profile." },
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
      `${backendUrl}/api/onboarding/business-profile`,
      body,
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
      return NextResponse.json(
        error.response?.data || {
          success: false,
          message: "Unable to save your business profile.",
        },
        { status: error.response?.status || 502 },
      );
    }

    return NextResponse.json(
      { success: false, message: "Unable to save your business profile." },
      { status: 500 },
    );
  }
}
