const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

async function requestGoogleLookup(
  path: string,
  headers: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const response = await fetch(`${API_URL}${path}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...headers,
    },
  });

  const payload = await response.json().catch(() => null) as {
    data?: Record<string, unknown>;
    message?: string;
    error?: string;
  } | null;

  if (!response.ok) {
    throw new Error(
      payload?.message ||
      payload?.error ||
      `Google Ads lookup request failed (HTTP ${response.status}).`,
    );
  }

  if (!payload?.data || typeof payload.data !== "object") {
    throw new Error(payload?.message || "Google Ads lookup returned an invalid response.");
  }

  return payload.data;
}

export interface GoogleAdsLocation {
  id: string;
  name: string;
  canonicalName: string;
  countryCode: string;
  targetType: string;
  resourceName: string;
}

export interface GoogleAdsLanguage {
  id: string;
  name: string;
  code: string;
  resourceName: string;
}

export interface GoogleAdsUserList {
  id: string;
  name: string;
  resourceName: string;
  type: string;
  membershipStatus: string;
  accessReason?: string;
}

export interface GoogleAdsConversionGoal {
  id: string;
  name: string;
  resourceName: string;
  status: string;
}

export const googleAdsLookups = {
  async locations(query: string, countryCode = "IN") {
    const params = new URLSearchParams({ q: query, countryCode, locale: "en" });
    const data = await requestGoogleLookup(
      `/api/campaigns/lookups/google/locations?${params.toString()}`,
    );
    return data.locations as GoogleAdsLocation[];
  },

  async languages() {
    const data = await requestGoogleLookup(
      "/api/campaigns/lookups/google/languages",
    );
    return data.languages as GoogleAdsLanguage[];
  },

  async userLists() {
    const data = await requestGoogleLookup(
      "/api/campaigns/lookups/google/user-lists",
    );
    return data.userLists as GoogleAdsUserList[];
  },

  async conversionGoals() {
    const data = await requestGoogleLookup(
      "/api/campaigns/lookups/google/conversion-goals",
    );
    return data.goals as GoogleAdsConversionGoal[];
  },

  async getMerchantLinks(token: string) {
    const data = await requestGoogleLookup(
      "/api/campaigns/lookups/google/merchant-center-links",
      { Authorization: `Bearer ${token}` },
    );
    return data.links as unknown[];
  },
};
