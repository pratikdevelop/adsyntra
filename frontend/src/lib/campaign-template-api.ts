import type {
  CampaignTemplateObjective,
  CampaignTemplateProvider,
  CampaignTemplateSearchResult,
} from "@/features/campaign-template-picker/campaign-template-picker.types";

export interface CampaignTemplateSearchInput {
  businessName?: string;
  businessDescription: string;
  productOrService?: string;
  industry?: string;
  businessModel?: string;
  objective?: CampaignTemplateObjective | "ALL";
  query?: string;
  provider?: CampaignTemplateProvider;
}

interface CampaignTemplateApiResponse {
  success: boolean;
  data?: CampaignTemplateSearchResult;
  message?: string;
}

export async function fetchCampaignTemplates(
  input: CampaignTemplateSearchInput,
  signal?: AbortSignal,
): Promise<CampaignTemplateSearchResult> {
  const params = new URLSearchParams({
    businessDescription: input.businessDescription,
  });

  if (input.businessName?.trim()) {
    params.set("businessName", input.businessName.trim());
  }
  if (input.productOrService?.trim()) {
    params.set("productOrService", input.productOrService.trim());
  }
  if (input.industry?.trim()) params.set("industry", input.industry.trim());
  if (input.businessModel?.trim()) params.set("businessModel", input.businessModel.trim());
  if (input.objective && input.objective !== "ALL") {
    params.set("objective", input.objective);
  }
  if (input.query?.trim()) {
    params.set("q", input.query.trim());
  }
  if (input.provider) {
    params.set("provider", input.provider);
  }

  const response = await fetch(`/api/campaign-templates?${params.toString()}`, {
    method: "GET",
    cache: "no-store",
    signal,
    headers: {
      Accept: "application/json",
    },
  });

  const payload = (await response.json().catch(() => null)) as CampaignTemplateApiResponse | null;
  if (!response.ok || !payload?.success || !payload.data) {
    throw new Error(
      payload?.message || `Campaign template request failed (${response.status}).`,
    );
  }

  return payload.data;
}
