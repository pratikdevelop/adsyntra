import { createHash } from "node:crypto";
import type {
  AiCampaignGenerationCampaignContext,
  AiCampaignSetupEvidenceSource,
  AiCampaignSetupIntake,
} from "./ai-campaign-setup.types.js";
import type {
  WebsiteResearchResult,
} from "./website-research/website-research.types.js";

export const NORMALIZED_BUSINESS_CONTEXT_VERSION = "1.0.0";

export interface BusinessContextProfileSnapshot {
  businessName: string;
  industry: { code: string; label: string };
  businessModel: string;
  websiteUrl?: string;
  countryCode: string;
  address?: {
    locality: string;
    administrativeArea?: string;
    countryCode: string;
  };
  serviceAreas: string[];
  description?: string;
  currency: string;
  timezone: string;
}

export interface BusinessContextTemplateSnapshot {
  id: string;
  version: string;
  /** Playbook content is recommendation-only; it is never business evidence. */
  strategy?: {
    businessProblem?: string;
    primaryAction?: string;
    whyThisFits?: string;
    messageAngles?: Array<{ id: string; label: string; angle: string; proofRequired: string[] }>;
  };
  audienceSegments?: Array<{ id: string; label: string; intent: string; rationale: string }>;
  measurement?: { primaryOutcome: string; trackingRequirements: string[] };
}

export interface BusinessContextFact {
  path: string;
  value: string;
  sourceKind: "BUSINESS_PROFILE" | "CAMPAIGN_BRIEF" | "WEBSITE" | "INTAKE";
  evidenceIds: string[];
  trustLevel: "HIGH" | "MEDIUM" | "LOW";
  /** Facts requiring proof must remain distinguishable from creative hypotheses. */
  verification: "VERIFIED_INPUT" | "WEBSITE_EVIDENCE" | "USER_CONFIRMATION_REQUIRED";
}

export interface NormalizedBusinessContext {
  schemaVersion: typeof NORMALIZED_BUSINESS_CONTEXT_VERSION;
  contextFingerprint: string;
  generatedAt: string;
  business: {
    name: string;
    industry: string | null;
    businessModel: string | null;
    websiteUrl: string | null;
    countryCode: string | null;
    locations: string[];
    description: string | null;
    currency: string | null;
    timezone: string | null;
  };
  campaign: {
    primaryGoal: AiCampaignSetupIntake["primaryGoal"];
    businessNameOverride: string | null;
    businessContext: string | null;
    productOrService: string | null;
    targetCustomer: string | null;
    differentiator: string | null;
    workflow: string | null;
    offer: string | null;
    locationOverride: string | null;
  };
  template: {
    id: string;
    version: string;
    strategy: BusinessContextTemplateSnapshot["strategy"] | null;
    audienceSegments: NonNullable<BusinessContextTemplateSnapshot["audienceSegments"]>;
    measurement: BusinessContextTemplateSnapshot["measurement"] | null;
  };
  websiteResearch: {
    status: WebsiteResearchResult["status"];
    retrievedAt: string;
    evidenceSources: AiCampaignSetupEvidenceSource[];
    limitations: string[];
    conflicts: string[];
    pages: Array<{
      evidenceId: string;
      kind: string;
      url: string;
      title: string | null;
      description: string | null;
      headings: string[];
      textExcerpt: string;
      structuredItems: WebsiteResearchResult["pages"][number]["structuredItems"];
    }>;
  };
  facts: BusinessContextFact[];
  missingInformation: string[];
  warnings: string[];
}

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized ? normalized : null;
}

function unique(values: Array<string | null | undefined>): string[] {
  return [...new Set(values.map((value) => clean(value)).filter((value): value is string => Boolean(value)))];
}

/**
 * Deterministically combines server-owned profile data, validated campaign
 * input, an exact-version playbook and the safe website research result.
 * Template recommendations are kept separate from verified business facts.
 */
export function normalizeBusinessContext(input: {
  intake: AiCampaignSetupIntake;
  profile?: BusinessContextProfileSnapshot | null;
  campaignContext?: AiCampaignGenerationCampaignContext;
  template: BusinessContextTemplateSnapshot;
  research: WebsiteResearchResult;
  now?: () => Date;
}): NormalizedBusinessContext {
  const { intake, profile, campaignContext = {}, template, research } = input;
  const now = (input.now ?? (() => new Date()))();
  const profileName = clean(profile?.businessName);
  const briefName = clean(campaignContext.businessNameOverride);
  const businessName = briefName ?? profileName ?? clean(intake.businessName) ?? "Unknown business";
  const industry = clean(profile?.industry?.label) ?? clean(intake.industry);
  const locations = unique([
    profile?.address?.locality,
    profile?.address?.administrativeArea,
    ...(profile?.serviceAreas ?? []),
    campaignContext.locationOverride,
  ]);

  const facts: BusinessContextFact[] = [];
  const addFact = (
    path: string,
    value: string | null,
    sourceKind: BusinessContextFact["sourceKind"],
    evidenceIds: string[],
    trustLevel: BusinessContextFact["trustLevel"],
    verification: BusinessContextFact["verification"],
  ) => {
    if (value) facts.push({ path, value, sourceKind, evidenceIds, trustLevel, verification });
  };

  const profileEvidenceId = "business-profile:current";
  const briefEvidenceId = "campaign-brief:current";
  addFact("business.name", profileName, "BUSINESS_PROFILE", [profileEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("business.industry", clean(profile?.industry?.label), "BUSINESS_PROFILE", [profileEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("business.model", clean(profile?.businessModel), "BUSINESS_PROFILE", [profileEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("business.description", clean(profile?.description), "BUSINESS_PROFILE", [profileEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("campaign.productOrService", clean(campaignContext.productOrService), "CAMPAIGN_BRIEF", [briefEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("campaign.targetCustomer", clean(campaignContext.targetCustomer), "CAMPAIGN_BRIEF", [briefEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("campaign.differentiator", clean(campaignContext.differentiator), "CAMPAIGN_BRIEF", [briefEvidenceId], "HIGH", "VERIFIED_INPUT");
  addFact("campaign.offer", clean(campaignContext.offer), "CAMPAIGN_BRIEF", [briefEvidenceId], "HIGH", "VERIFIED_INPUT");

  for (const page of research.pages) {
    addFact(`website.${page.kind}.title`, clean(page.title), "WEBSITE", [page.evidenceId], "MEDIUM", "WEBSITE_EVIDENCE");
    addFact(`website.${page.kind}.description`, clean(page.description), "WEBSITE", [page.evidenceId], "MEDIUM", "WEBSITE_EVIDENCE");
    for (const item of page.structuredItems) {
      addFact("website.structuredItem.name", clean(item.name), "WEBSITE", [page.evidenceId], "MEDIUM", "WEBSITE_EVIDENCE");
      addFact("website.structuredItem.description", clean(item.description), "WEBSITE", [page.evidenceId], "MEDIUM", "WEBSITE_EVIDENCE");
      addFact("website.structuredItem.price", clean(item.price), "WEBSITE", [page.evidenceId], "MEDIUM", "WEBSITE_EVIDENCE");
    }
  }

  const evidenceSources: AiCampaignSetupEvidenceSource[] = [
    ...(profile ? [{
      id: profileEvidenceId,
      kind: "BUSINESS_PROFILE" as const,
      url: profile.websiteUrl ?? null,
      title: "Saved AdSyntra Business Profile",
      retrievedAt: now.toISOString(),
      summary: "Advertiser-provided business profile fields. Treat as user-supplied business information.",
      trustLevel: "HIGH" as const,
    }] : []),
    ...(Object.values(campaignContext).some((value) => Boolean(clean(value))) ? [{
      id: briefEvidenceId,
      kind: "CAMPAIGN_BRIEF" as const,
      url: null,
      title: "Campaign-specific advertiser input",
      retrievedAt: now.toISOString(),
      summary: "Campaign-scoped input; it does not modify the saved Business Profile.",
      trustLevel: "HIGH" as const,
    }] : []),
    ...research.evidenceSources,
  ];

  const missingInformation: string[] = [];
  if (!clean(campaignContext.productOrService) && !research.pages.some((page) => page.structuredItems.some((item) => clean(item.name)))) {
    missingInformation.push("Confirm the product or service being advertised.");
  }
  if (!clean(campaignContext.targetCustomer)) missingInformation.push("Confirm the intended target customer.");
  if (!locations.length) missingInformation.push("Confirm the campaign's target locations; do not infer them from the user's location.");
  if (!clean(campaignContext.differentiator)) missingInformation.push("Provide a differentiator or leave this claim out of generated copy.");
  if (!clean(campaignContext.offer)) missingInformation.push("Confirm any offer or promotion before it is mentioned in ads.");

  const warnings = [...research.limitations];
  if (research.status === "DISALLOWED") warnings.push("Website research was disallowed by the site's crawler policy; no bypass was attempted.");
  if (research.status === "UNAVAILABLE") warnings.push("Website research was unavailable; use only saved profile and advertiser-provided details.");
  if (research.status === "NOT_PROVIDED") warnings.push("No website was supplied; the context is based on profile and campaign input only.");
  if (!profile) warnings.push("No saved Business Profile was available; business details rely on campaign intake and user confirmation.");

  const fingerprintInput = {
    businessName,
    industry,
    businessModel: profile?.businessModel ?? null,
    websiteUrl: profile?.websiteUrl ?? intake.websiteUrl,
    locations,
    campaignContext,
    templateId: template.id,
    templateVersion: template.version,
    researchStatus: research.status,
    evidence: research.evidenceSources.map((source) => source.id).sort(),
  };
  const contextFingerprint = createHash("sha256").update(JSON.stringify(fingerprintInput)).digest("hex");

  return {
    schemaVersion: NORMALIZED_BUSINESS_CONTEXT_VERSION,
    contextFingerprint,
    generatedAt: now.toISOString(),
    business: {
      name: businessName,
      industry,
      businessModel: profile?.businessModel ?? null,
      websiteUrl: profile?.websiteUrl ?? intake.websiteUrl,
      countryCode: profile?.countryCode ?? null,
      locations,
      description: clean(profile?.description) ?? clean(campaignContext.businessContext),
      currency: profile?.currency ?? null,
      timezone: profile?.timezone ?? null,
    },
    campaign: {
      primaryGoal: intake.primaryGoal,
      businessNameOverride: briefName,
      businessContext: clean(campaignContext.businessContext),
      productOrService: clean(campaignContext.productOrService),
      targetCustomer: clean(campaignContext.targetCustomer),
      differentiator: clean(campaignContext.differentiator),
      workflow: clean(campaignContext.workflow),
      offer: clean(campaignContext.offer),
      locationOverride: clean(campaignContext.locationOverride),
    },
    template: {
      id: template.id,
      version: template.version,
      strategy: template.strategy ?? null,
      audienceSegments: template.audienceSegments ?? [],
      measurement: template.measurement ?? null,
    },
    websiteResearch: {
      status: research.status,
      retrievedAt: research.retrievedAt,
      evidenceSources,
      limitations: research.limitations,
      conflicts: [],
      pages: research.pages.map((page) => ({
        evidenceId: page.evidenceId,
        kind: page.kind,
        url: page.url,
        title: page.title,
        description: page.description,
        headings: page.headings,
        textExcerpt: page.textExcerpt,
        structuredItems: page.structuredItems,
      })),
    },
    facts,
    missingInformation,
    warnings: unique(warnings),
  };
}
