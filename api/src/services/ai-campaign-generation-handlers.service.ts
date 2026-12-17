import axios from "axios";
import BusinessProfileModel from "../models/business-profile.model.js";
import {
  CAMPAIGN_TEMPLATE_CATALOG_VERSION,
  resolveCampaignTemplateVersion,
} from "../campaign-templates/campaign-template.service.js";

import {
  GROQ_BASE_URL,
  GROQ_REQUEST_TIMEOUT,
  GROQ_TEXT_MODEL,
  type GenerateCreativeBody,
  type CreativeGenerationResult,
} from "../types/ai-creative.types.js";
import {
  AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
} from "../ai-campaign-setup/ai-campaign-setup.schema.js";
import {
  createUserInputEvidenceSource,
  validateAiCampaignSetupIntake,
  validateAiCampaignBlueprint,
  AiCampaignSetupValidationError,
} from "../ai-campaign-setup/ai-campaign-setup.validation.js";
import {
  AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
  buildBlueprintGenerationUserPrompt,
} from "../ai-campaign-setup/prompts/blueprint-generation.v1.js";
import {
  resolveBlueprintCampaignCapabilities,
} from "../ai-campaign-setup/mapping/campaign-capability.resolver.js";
import {
  researchBusinessWebsite,
} from "../ai-campaign-setup/website-research/website-research.service.js";
import type {
  WebsiteResearchResult,
} from "../ai-campaign-setup/website-research/website-research.types.js";
import type {
  AiCampaignBlueprint,
  AiCampaignSetupEvidenceSource,
  AiCampaignSetupIntake,
  AiCampaignSetupProvider,
  AiCampaignGenerationCampaignContext,
  ResolvedProviderCampaignCapability,
} from "../ai-campaign-setup/ai-campaign-setup.types.js";
import {
  createUploadedAsset,
  createTextAsset,
  findGeneratedAssetsByKeys,
} from "./asset-library.service.js";
import {
  generateAiLogoConceptMedia,
  generateCreativeVariations,
} from "./ai-creative.service.js";
import {
  GenerationTaskError,
  recordGenerationTaskCheckpoint,
  type GenerationTaskHandler,
  type GenerationTaskLease,
  type GenerationTaskResult,
} from "./ai-campaign-generation-worker.service.js";

interface PersistedCampaignContext {
  schemaVersion: "1.1.0";
  blueprint: AiCampaignBlueprint;
  contextSnapshot: {
    businessProfile: {
      source: "SAVED_BUSINESS_PROFILE" | "CAMPAIGN_INTAKE";
      retrievedAt: string;
      lastUpdatedAt: string | null;
      businessName: string;
      industry: { code: string; label: string };
      businessModel: string | null;
      websiteUrl: string | null;
      countryCode: string | null;
      address: Record<string, unknown> | null;
      serviceAreas: string[];
      description: string | null;
      timezone: string | null;
      currency: string | null;
    };
    template: {
      id: string;
      requestedVersion: string;
      resolvedVersion: string | null;
      catalogVersion: string;
      name: string | null;
      lifecycleStatus: string | null;
      objective: string | null;
      providers: string[];
      googleCampaignType: string | null;
      googlePerformanceGoal: string | null;
      metaOptimizationGoal: string | null;
      marketingPlaybook: unknown;
      hierarchy: unknown;
      status: "RESOLVED" | "VERSION_MISMATCH" | "NOT_FOUND";
    };
    campaignBrief: AiCampaignGenerationCampaignContext;
    contextRefreshId: string | null;
    evidenceProvenance: Array<{
      id: string;
      source: string;
      url: string | null;
      retrievedAt: string;
      status: "SAVED" | "ADVERTISER_SUPPLIED" | "CATALOG" | "RESEARCHED";
      trustLevel: "HIGH" | "MEDIUM" | "LOW";
    }>;
    modelHypotheses: Array<{
      fieldPath: string;
      summary: string;
      evidenceIds: string[];
      confidence: number | null;
      requiresAdvertiserConfirmation: true;
    }>;
    warnings: string[];
  };
  research: {
    status: WebsiteResearchResult["status"];
    limitations: string[];
  };
  capabilityResolution: ReturnType<typeof resolveBlueprintCampaignCapabilities>;
  providerCurrencies: string[];
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function parseIntake(lease: GenerationTaskLease): AiCampaignSetupIntake {
  try {
    return validateAiCampaignSetupIntake(lease.intake);
  } catch (error) {
    throw new GenerationTaskError(
      error instanceof Error ? error.message : "The saved campaign intake is invalid.",
      "INVALID_INTAKE",
      false,
    );
  }
}

function getContext(lease: GenerationTaskLease): PersistedCampaignContext {
  const record = toRecord(lease.normalizedContext);
  const blueprint = toRecord(record?.blueprint);
  const resolution = toRecord(record?.capabilityResolution);
  if (!record || !blueprint || !resolution) {
    throw new GenerationTaskError(
      "The validated business context is not available for this generation task.",
      "BUSINESS_CONTEXT_MISSING",
      false,
    );
  }
  return record as unknown as PersistedCampaignContext;
}

function summarizeResearch(
  research: WebsiteResearchResult,
  userEvidence: AiCampaignSetupEvidenceSource,
  additionalSources: AiCampaignSetupEvidenceSource[] = [],
): { sources: AiCampaignSetupEvidenceSource[]; summaries: Array<{ sourceId: string; content: string }> } {
  const sources = [userEvidence, ...additionalSources, ...research.evidenceSources];
  const pageByEvidenceId = new Map(research.pages.map((page) => [page.evidenceId, page]));
  const summaries = sources.map((source) => {
    const page = pageByEvidenceId.get(source.id);
    const content = page
      ? [
          page.title ? `Title: ${page.title}` : "",
          page.description ? `Description: ${page.description}` : "",
          page.headings.length ? `Headings: ${page.headings.join(" | ")}` : "",
          page.textExcerpt,
          page.structuredItems.length
            ? `Structured business data: ${JSON.stringify(page.structuredItems)}`
            : "",
        ].filter(Boolean).join("\n").slice(0, 10_000)
      : source.summary.slice(0, 4_000);
    return { sourceId: source.id, content };
  });
  return { sources, summaries };
}

function trustedCurrency(lease: GenerationTaskLease): string | null {
  const accounts = lease.providerAccounts ?? {};
  const currencies = [...new Set(
    Object.values(accounts)
      .map((account) => account?.currency?.trim().toUpperCase())
      .filter((currency): currency is string => Boolean(currency)),
  )];
  return currencies.length === 1 ? currencies[0] : null;
}

function classifyBlueprintProviderError(error: unknown): GenerationTaskError {
  if (error instanceof GenerationTaskError) return error;
  if (error instanceof AiCampaignSetupValidationError) {
    return new GenerationTaskError(error.message, "BLUEPRINT_VALIDATION_FAILED", false);
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const retryable = status === undefined || status === 408 || status === 429 || status >= 500;
    const message = status
      ? `Business research / blueprint provider returned HTTP ${status}.`
      : "Business research / blueprint provider request failed.";
    return new GenerationTaskError(message, status === 429 ? "AI_PROVIDER_RATE_LIMITED" : "AI_PROVIDER_REQUEST_FAILED", retryable);
  }
  return new GenerationTaskError(
    error instanceof Error ? error.message : "Business context preparation failed.",
    "BUSINESS_CONTEXT_FAILED",
    true,
  );
}

async function prepareBusinessContext(
  lease: GenerationTaskLease,
  signal: AbortSignal,
): Promise<GenerationTaskResult> {
  const submittedIntake = parseIntake(lease);
  const retrievedAt = new Date().toISOString();
  const profile = await BusinessProfileModel.findOne({ clerkUserId: lease.ownerUserId })
    .select("businessName industry businessModel websiteUrl countryCode address serviceAreas timezone currency description updatedAt")
    .lean()
    .exec();
  const campaignBrief = lease.campaignContext ?? {};
  const intake = validateAiCampaignSetupIntake({
    businessName: campaignBrief.businessNameOverride ?? profile?.businessName ?? submittedIntake.businessName,
    websiteUrl: profile?.websiteUrl ?? submittedIntake.websiteUrl,
    industry: profile?.industry?.label ?? submittedIntake.industry,
    primaryGoal: submittedIntake.primaryGoal,
    selectedProviders: submittedIntake.selectedProviders,
  });
  // The template is resolved from the server catalog, never trusted from a
  // client-provided hierarchy or playbook.
  const templateResolution = resolveCampaignTemplateVersion(lease.templateId, lease.templateVersion);
  // Jobs pin the template version at creation. Never silently generate from a
  // newer catalog playbook after a job has been queued.
  const template = templateResolution.template;
  const warnings: string[] = [];
  if (!profile) warnings.push("No saved Business Profile was found; campaign intake values were used for business identity.");
  const normalizeWebsite = (value: string | null | undefined) =>
    value?.trim().replace(/\/+$/, "").toLowerCase() ?? null;
  if (
    profile?.websiteUrl &&
    submittedIntake.websiteUrl &&
    normalizeWebsite(profile.websiteUrl) !== normalizeWebsite(submittedIntake.websiteUrl)
  ) {
    warnings.push("The saved Business Profile website differs from the website entered for this campaign; the saved profile website was researched. Confirm which site should represent the business.");
  }
  if (
    profile?.businessName &&
    !campaignBrief.businessNameOverride &&
    profile.businessName.trim().toLowerCase() !== submittedIntake.businessName.trim().toLowerCase()
  ) {
    warnings.push("The saved Business Profile name differs from the name entered for this campaign; the saved profile name was used. Confirm the intended advertiser identity.");
  }
  if (
    profile?.industry?.label &&
    profile.industry.label.trim().toLowerCase() !== submittedIntake.industry.trim().toLowerCase()
  ) {
    warnings.push("The saved Business Profile industry differs from the campaign intake; the saved profile industry was used. Confirm the intended category.");
  }
  if (templateResolution.status === "NOT_FOUND") {
    warnings.push("The selected template was not found in the current catalog; no template playbook was applied.");
  } else if (templateResolution.status === "VERSION_MISMATCH") {
    warnings.push(`Selected template version ${lease.templateVersion} differs from current catalog version ${templateResolution.currentVersion}; the current playbook was not applied. Refresh the template selection before generating a new draft.`);
  }
  if (template?.lifecycleStatus === "DEPRECATED") {
    warnings.push("The selected campaign template is deprecated in the current catalog.");
  }

  const profileSummary = profile
    ? [
        `Saved business name: ${profile.businessName}`,
        `Industry: ${profile.industry.label} (${profile.industry.code})`,
        `Business model: ${profile.businessModel}`,
        profile.websiteUrl ? `Website URL: ${profile.websiteUrl}` : "No website URL is saved in the profile.",
        profile.address ? `Business location: ${[
          profile.address.locality,
          profile.address.administrativeArea,
          profile.address.countryCode,
        ].filter(Boolean).join(", ")}` : "",
        profile.serviceAreas?.length ? `Saved service areas: ${profile.serviceAreas.join(", ")}` : "",
        profile.description ? `Advertiser-supplied business description: ${profile.description}` : "",
      ].filter(Boolean).join("\n")
    : "";
  const briefSummary = Object.entries(campaignBrief)
    .filter(([, value]) => typeof value === "string" && value.trim())
    .map(([key, value]) => `${key}: ${String(value).trim()}`)
    .join("\n");
  const additionalEvidence: AiCampaignSetupEvidenceSource[] = [];
  if (profile) {
    additionalEvidence.push({
      id: "profile-1",
      kind: "BUSINESS_PROFILE",
      url: profile.websiteUrl ?? null,
      title: "Saved Business Profile",
      retrievedAt,
      summary: profileSummary.slice(0, 4_000),
      trustLevel: "MEDIUM",
    });
  }
  if (briefSummary) {
    additionalEvidence.push({
      id: "campaign-brief-1",
      kind: "CAMPAIGN_BRIEF",
      url: null,
      title: "Advertiser campaign brief",
      retrievedAt,
      summary: briefSummary.slice(0, 4_000),
      trustLevel: "MEDIUM",
    });
  }
  if (template) {
    additionalEvidence.push({
      id: "campaign-template-1",
      kind: "CAMPAIGN_TEMPLATE",
      url: null,
      title: `AdSyntra template: ${template.name}`,
      retrievedAt,
      summary: [
        `Template ID: ${template.id}`,
        `Template version: ${template.version}`,
        `Objective: ${template.objective}`,
        `Providers: ${template.providers.join(", ")}`,
        `Google campaign type: ${template.googleCampaignType}`,
        `Google performance goal: ${template.googlePerformanceGoal}`,
        `Meta optimization goal: ${template.metaOptimizationGoal}`,
        template.marketingPlaybook?.strategy.whyThisFits ?? "",
      ].filter(Boolean).join("\n").slice(0, 4_000),
      trustLevel: "HIGH",
    });
  }
  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);

  const userEvidence = createUserInputEvidenceSource(submittedIntake);
  let research: WebsiteResearchResult;
  try {
    research = await researchBusinessWebsite(intake.websiteUrl, {
      maxPages: 8,
      maxDurationMs: 60_000,
    });
  } catch (error) {
    // Research is supplemental: a site outage must not turn a verified intake
    // into fabricated context. Use user facts and explain the limitation.
    research = {
      status: intake.websiteUrl ? "UNAVAILABLE" : "NOT_PROVIDED",
      websiteUrl: intake.websiteUrl,
      retrievedAt: new Date().toISOString(),
      robots: {
        status: "UNAVAILABLE",
        url: null,
        message: "Website research could not be completed.",
        sitemapUrls: [],
      },
      pages: [],
      evidenceSources: [],
      limitations: [
        error instanceof Error ? error.message.slice(0, 500) : "Website research failed.",
        "No unsupported business facts were substituted for unavailable website evidence.",
      ],
    };
  }

  if (research.status === "NOT_PROVIDED") warnings.push("Website research was skipped because no public website URL was available.");
  else if (research.status === "UNAVAILABLE" || research.status === "DISALLOWED") warnings.push("Website research could not provide usable evidence; business claims must remain limited to saved or advertiser-supplied facts.");
  else if (research.status === "PARTIAL") warnings.push("Website research was partial; review the listed research limitations.");
  else if (
    research.status === "COMPLETE" &&
    research.pages.length <= 1 &&
    research.pages.reduce((total, page) => total + page.textExcerpt.length, 0) < 600
  ) {
    warnings.push("Website research returned very little readable business information; confirm the product, service, audience and location details before using generated drafts.");
  }
  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
  const evidence = summarizeResearch(research, userEvidence, additionalEvidence);
  if (research.status === "COMPLETE" || research.status === "PARTIAL") {
    warnings.push(
      "Website sources include retrieval timestamps, but published content dates could not be independently verified; confirm prices, offers, availability and other time-sensitive details.",
    );
  }
  const campaignContextSnapshot = {
    businessProfile: {
      source: profile ? "SAVED_BUSINESS_PROFILE" as const : "CAMPAIGN_INTAKE" as const,
      retrievedAt,
      lastUpdatedAt: profile?.updatedAt ? new Date(profile.updatedAt).toISOString() : null,
      businessName: profile?.businessName ?? submittedIntake.businessName,
      industry: {
        code: profile?.industry?.code ?? "USER_PROVIDED",
        label: profile?.industry?.label ?? submittedIntake.industry,
      },
      businessModel: profile?.businessModel ?? null,
      websiteUrl: profile?.websiteUrl ?? submittedIntake.websiteUrl,
      countryCode: profile?.countryCode ?? profile?.address?.countryCode ?? null,
      address: profile?.address ? {
        locality: profile.address.locality,
        administrativeArea: profile.address.administrativeArea ?? null,
        countryCode: profile.address.countryCode,
      } : null,
      serviceAreas: profile?.serviceAreas ?? [],
      description: profile?.description ?? null,
      timezone: profile?.timezone ?? null,
      currency: profile?.currency ?? null,
    },
    resolvedBusinessIdentity: {
      businessName: intake.businessName,
      businessNameSource: campaignBrief.businessNameOverride
        ? "CAMPAIGN_OVERRIDE" as const
        : profile?.businessName ? "SAVED_BUSINESS_PROFILE" as const : "CAMPAIGN_INTAKE" as const,
      industry: intake.industry,
      industrySource: profile?.industry ? "SAVED_BUSINESS_PROFILE" as const : "CAMPAIGN_INTAKE" as const,
      websiteUrl: intake.websiteUrl,
      websiteUrlSource: profile?.websiteUrl ? "SAVED_BUSINESS_PROFILE" as const : "CAMPAIGN_INTAKE" as const,
    },
    template: {
      id: lease.templateId,
      requestedVersion: lease.templateVersion,
      resolvedVersion: templateResolution.currentVersion,
      catalogVersion: CAMPAIGN_TEMPLATE_CATALOG_VERSION,
      name: template?.name ?? null,
      lifecycleStatus: template?.lifecycleStatus ?? null,
      objective: template?.objective ?? null,
      providers: template?.providers ?? [],
      googleCampaignType: template?.googleCampaignType ?? null,
      googlePerformanceGoal: template?.googlePerformanceGoal ?? null,
      metaOptimizationGoal: template?.metaOptimizationGoal ?? null,
      marketingPlaybook: template?.marketingPlaybook ?? null,
      hierarchy: template?.hierarchy ?? null,
      status: templateResolution.status,
    },
    campaignBrief,
    contextRefreshId: lease.contextRefreshId ?? null,
    evidenceProvenance: evidence.sources.map((source) => ({
      id: source.id,
      source: source.kind,
      url: source.url,
      retrievedAt: source.retrievedAt,
      status: source.kind === "BUSINESS_PROFILE" ? "SAVED" as const
        : source.kind === "CAMPAIGN_BRIEF" ? "ADVERTISER_SUPPLIED" as const
          : source.kind === "CAMPAIGN_TEMPLATE" ? "CATALOG" as const
            : source.kind.startsWith("WEBSITE_") || source.kind === "STRUCTURED_DATA" || source.kind === "PUBLIC_SEARCH_RESULT"
              ? "RESEARCHED" as const : "ADVERTISER_SUPPLIED" as const,
      trustLevel: source.trustLevel,
    })),
    modelHypotheses: [] as PersistedCampaignContext["contextSnapshot"]["modelHypotheses"],
    warnings,
  };
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new GenerationTaskError("GROQ_API_KEY is not configured.", "AI_CONFIGURATION_MISSING", false);
  }

  const userPrompt = buildBlueprintGenerationUserPrompt({
    intake,
    evidenceSources: evidence.sources,
    evidenceSummaries: evidence.summaries,
    campaignContextSnapshot,
    schemaVersion: AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION,
  });
  const systemPrompt = [
    AI_CAMPAIGN_BLUEPRINT_SYSTEM_PROMPT_V1,
    "The following JSON Schema is the exact required output contract:",
    JSON.stringify(AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA),
  ].join("\n\n");

  let raw: unknown;
  try {
    const response = await axios.post(
      `${GROQ_BASE_URL}/chat/completions`,
      {
        model: GROQ_TEXT_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.1,
        max_tokens: 12_000,
        response_format: { type: "json_object" },
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: GROQ_REQUEST_TIMEOUT,
        signal,
      },
    );
    raw = response.data?.choices?.[0]?.message?.content;
  } catch (error) {
    throw classifyBlueprintProviderError(error);
  }

  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
  if (typeof raw !== "string" || !raw.trim()) {
    throw new GenerationTaskError("The blueprint model returned an empty response.", "EMPTY_BLUEPRINT_RESPONSE", true);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new GenerationTaskError("The blueprint model response was not valid JSON.", "INVALID_BLUEPRINT_JSON", true);
  }

  const blueprint = validateAiCampaignBlueprint(parsed, {
    intake,
    trustedEvidenceSources: evidence.sources,
    trustedCurrencyCode: trustedCurrency(lease),
  });
  campaignContextSnapshot.modelHypotheses = [
    ...blueprint.strategy.audiences.map((audience, index) => ({
      fieldPath: `strategy.audiences[${index}]`,
      summary: `${audience.name}: ${audience.description}`,
      evidenceIds: audience.evidenceIds,
      confidence: audience.confidence,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...blueprint.strategy.recommendedChannels.map((channel, index) => ({
      fieldPath: `strategy.recommendedChannels[${index}]`,
      summary: `${channel.provider}: ${channel.rationale}`,
      evidenceIds: channel.evidenceIds,
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...(["googleAds", "metaAds"] as const).map((provider) => ({
      fieldPath: `providerRecommendations.${provider}`,
      summary: blueprint.providerRecommendations[provider].rationale,
      evidenceIds: blueprint.providerRecommendations[provider].evidenceIds,
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    })),
    ...(blueprint.targeting.geoStatus === "SUGGESTED_REQUIRES_CONFIRMATION" ? [{
      fieldPath: "targeting.includedLocations",
      summary: blueprint.targeting.includedLocations.map((location) => location.name).join(", "),
      evidenceIds: blueprint.targeting.includedLocations.flatMap((location) => location.evidenceIds),
      confidence: null,
      requiresAdvertiserConfirmation: true as const,
    }] : []),
  ];
  if (blueprint.research.conflicts.length > 0) {
    warnings.push(
      `Potential conflicts across profile, campaign brief and website evidence need advertiser review: ${blueprint.research.conflicts.slice(0, 5).join(" | ").slice(0, 900)}`,
    );
  }
  const capabilityResolution = resolveBlueprintCampaignCapabilities(blueprint, intake);
  const providerCurrencies = [...new Set(
    Object.values(lease.providerAccounts ?? {})
      .map((account) => account?.currency?.trim().toUpperCase())
      .filter((currency): currency is string => Boolean(currency)),
  )];

  return {
    normalizedContext: {
      schemaVersion: "1.1.0",
      blueprint,
      contextSnapshot: campaignContextSnapshot,
      research: {
        status: research.status,
        limitations: research.limitations.slice(0, 30),
      },
      capabilityResolution,
      providerCurrencies,
    } satisfies PersistedCampaignContext as unknown as Record<string, unknown>,
  };
}

function parseGeneratedImageDataUrl(url: string): { mimeType: string; buffer: Buffer } {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!match) {
    throw new GenerationTaskError(
      "The image provider returned media that cannot be stored in the Asset Library.",
      "UNSUPPORTED_GENERATED_IMAGE",
      false,
    );
  }
  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) {
    throw new GenerationTaskError(
      "Generated image is empty or exceeds the 8 MB asset limit.",
      "INVALID_GENERATED_IMAGE_SIZE",
      false,
    );
  }
  return { mimeType, buffer };
}

async function generateSharedLogo(
  lease: GenerationTaskLease,
  signal: AbortSignal,
): Promise<GenerationTaskResult> {
  if (lease.sharedLogoAssetId || lease.taskAssetIds.length) {
    const existingId = lease.sharedLogoAssetId ?? lease.taskAssetIds[0];
    return { assetIds: [existingId], sharedLogoAssetId: existingId };
  }

  // A process may stop after the Asset Library insert but before the job
  // checkpoint. Reuse the unique owner + generation key before invoking the
  // image provider again, avoiding duplicate logo-generation calls.
  const existingLogo = await findGeneratedAssetsByKeys(
    lease.ownerUserId,
    [lease.idempotencyKey],
  );
  const recoveredLogoId = existingLogo[0]?.id;
  if (recoveredLogoId) {
    const checkpointed = await recordGenerationTaskCheckpoint(lease, {
      assetIds: [recoveredLogoId],
      sharedLogoAssetId: recoveredLogoId,
    });
    if (!checkpointed) {
      throw new GenerationTaskError(
        "The existing logo asset could not be attached to the recovered generation lease.",
        "LOGO_RECOVERY_CHECKPOINT_CONFLICT",
        false,
      );
    }
    return { assetIds: [recoveredLogoId], sharedLogoAssetId: recoveredLogoId };
  }

  const context = getContext(lease);
  const intake = parseIntake(lease);
  const businessName = context.blueprint.businessProfile.businessName;
  let media: Awaited<ReturnType<typeof generateAiLogoConceptMedia>>["media"];
  let prompt: string;
  try {
    const generated = await generateAiLogoConceptMedia({
      businessName,
      industry: context.contextSnapshot?.businessProfile?.industry?.label ?? intake.industry,
      generationKey: lease.idempotencyKey,
      signal,
    });
    media = generated.media;
    prompt = generated.prompt;
  } catch (error) {
    if (signal.aborted) {
      throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
    }
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      const retryable = status === undefined || status === 408 || status === 429 || status >= 500;
      throw new GenerationTaskError(
        status ? `Logo image provider returned HTTP ${status}.` : "Logo image provider request failed.",
        status === 429 ? "IMAGE_PROVIDER_RATE_LIMITED" : "LOGO_IMAGE_PROVIDER_FAILED",
        retryable,
      );
    }
    const message = error instanceof Error ? error.message : "Logo concept generation failed.";
    const retryable = !/missing|not configured|unsupported|invalid|permission|policy/i.test(message);
    throw new GenerationTaskError(message.slice(0, 500), "LOGO_GENERATION_FAILED", retryable);
  }
  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
  if (media.isPlaceholder) {
    throw new GenerationTaskError("A development placeholder cannot be saved as a brand logo concept.", "PLACEHOLDER_LOGO_REJECTED", false);
  }

  const binary = parseGeneratedImageDataUrl(media.url);
  const asset = await createUploadedAsset({
    ownerUserId: lease.ownerUserId,
    name: `${businessName.slice(0, 100)} — AI logo concept`,
    kind: "LOGO",
    originalFileName: "ai-logo-concept.png",
    mimeType: binary.mimeType,
    buffer: binary.buffer,
    width: media.width,
    height: media.height,
    aspectRatio: "1:1",
    origin: "AI_STUDIO",
    reviewStatus: "DRAFT",
    prompt,
    platformTargets: intake.selectedProviders ?? ["googleAds", "metaAds"],
    generationKey: lease.idempotencyKey,
  });

  const persisted = await recordGenerationTaskCheckpoint(lease, {
    assetIds: [asset.id],
    sharedLogoAssetId: asset.id,
  });
  if (!persisted) {
    throw new GenerationTaskError(
      "Logo asset was saved but the task lease was lost before its checkpoint could be recorded.",
      "LOGO_CHECKPOINT_CONFLICT",
      true,
    );
  }
  return { assetIds: [asset.id], sharedLogoAssetId: asset.id };
}

function selectCreativeTarget(
  provider: AiCampaignSetupProvider,
  capability: ResolvedProviderCampaignCapability,
): {
  capabilityId: string;
  platform: AiCampaignSetupProvider;
  campaignType: string;
  providerObjective?: string;
  adFormat: string;
  assetRequests: Array<{ capabilityId: string; requirementId: string; requestedCount: number; mediaType: "IMAGE"; aspectRatio: string }>;
} {
  if (provider === "metaAds") {
    return {
      capabilityId: "meta-single-image",
      platform: "metaAds",
      campaignType: "OBJECTIVE_BASED",
      ...(capability.selectedObjective ? { providerObjective: capability.selectedObjective } : {}),
      adFormat: "SINGLE_IMAGE",
      assetRequests: [{
        capabilityId: "meta-single-image",
        requirementId: "meta-single-primary-image",
        requestedCount: 1,
        mediaType: "IMAGE",
        aspectRatio: "1:1",
      }],
    };
  }

  const campaignType = capability.builderCampaignType;
  const mapping: Record<string, { capabilityId: string; adFormat: string; assetRequests: Array<{ capabilityId: string; requirementId: string; requestedCount: number; mediaType: "IMAGE"; aspectRatio: string }> }> = {
    SEARCH: {
      capabilityId: "google-search-responsive-search",
      adFormat: "RESPONSIVE_SEARCH",
      assetRequests: [],
    },
    DISPLAY: {
      capabilityId: "google-display-responsive-display",
      adFormat: "RESPONSIVE_DISPLAY",
      assetRequests: [
        { capabilityId: "google-display-responsive-display", requirementId: "google-display-landscape-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1.91:1" },
        { capabilityId: "google-display-responsive-display", requirementId: "google-display-square-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1:1" },
      ],
    },
    PERFORMANCE_MAX: {
      capabilityId: "google-performance-max-asset-group",
      adFormat: "ASSET_GROUP",
      assetRequests: [
        { capabilityId: "google-performance-max-asset-group", requirementId: "google-pmax-landscape-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1.91:1" },
        { capabilityId: "google-performance-max-asset-group", requirementId: "google-pmax-square-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1:1" },
      ],
    },
    DEMAND_GEN: {
      capabilityId: "google-demand-gen-single-image",
      adFormat: "SINGLE_IMAGE",
      assetRequests: [
        { capabilityId: "google-demand-gen-single-image", requirementId: "google-demand-gen-landscape-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1.91:1" },
        { capabilityId: "google-demand-gen-single-image", requirementId: "google-demand-gen-square-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "1:1" },
        { capabilityId: "google-demand-gen-single-image", requirementId: "google-demand-gen-portrait-images", requestedCount: 1, mediaType: "IMAGE", aspectRatio: "4:5" },
      ],
    },
  };
  const resolved = mapping[campaignType];
  if (!resolved) {
    throw new GenerationTaskError(
      `No AI creative generator is registered for Google campaign type '${campaignType}'.`,
      "UNSUPPORTED_GOOGLE_CREATIVE_CAPABILITY",
      false,
    );
  }
  return {
    ...resolved,
    platform: "googleAds",
    campaignType,
    ...(capability.selectedObjective ? { providerObjective: capability.selectedObjective } : {}),
  };
}

function providerBrief(blueprint: AiCampaignBlueprint, provider: AiCampaignSetupProvider): string {
  const offeringFacts = blueprint.businessProfile.offerings.map((offering) =>
    `${offering.name}: ${offering.summary}`,
  );
  const sourceFacts = [
    ...offeringFacts,
    blueprint.businessProfile.valueProposition,
    ...blueprint.businessProfile.differentiators,
    ...blueprint.messaging.angles,
    ...blueprint.messaging.valuePropositions,
  ].filter((fact) => fact && !/not established|not available|unknown|insufficient/i.test(fact));
  const providerRecommendation = provider === "googleAds"
    ? blueprint.providerRecommendations.googleAds
    : blueprint.providerRecommendations.metaAds;
  return [
    `Business: ${blueprint.businessProfile.businessName}`,
    `Primary objective: ${blueprint.strategy.primaryGoal}`,
    `Provider: ${provider}`,
    `Provider approach: ${providerRecommendation.creativeApproach}`,
    `Conversion event: ${blueprint.strategy.conversionEvent}`,
    `Evidence-backed facts and message direction: ${sourceFacts.join(" | ") || "No verified offering details. Keep all copy generic and ask the advertiser to supply concrete product/service details."}`,
    "Do not invent price, discount, offer, product features, guarantees, claims, testimonials or certification.",
    "All outputs are editable drafts for human review only; do not create or activate campaign resources.",
  ].join("\n");
}

async function saveProviderCreativeOutputs(
  lease: GenerationTaskLease,
  provider: AiCampaignSetupProvider,
  result: CreativeGenerationResult,
  sharedLogoAssetId: string | undefined,
  signal: AbortSignal,
  initialAssetIds: string[] = [],
): Promise<string[]> {
  const savedIds: string[] = [...new Set([...lease.taskAssetIds, ...initialAssetIds])];
  for (let index = 0; index < result.generatedCapabilityCopies.length; index += 1) {
    if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
    const copy = result.generatedCapabilityCopies[index];
    const copyPayload = {
      capabilityId: copy.capabilityId,
      platform: copy.platform,
      campaignType: copy.campaignType,
      providerObjective: copy.providerObjective ?? null,
      adFormat: copy.adFormat,
      sharedLogoAssetId: sharedLogoAssetId ?? null,
      accountSnapshotPresent: Boolean(lease.providerAccounts?.[provider]),
      requiresAccountSelectionBeforeProviderValidation: !lease.providerAccounts?.[provider],
      texts: copy.texts,
    };
    const asset = await createTextAsset({
      ownerUserId: lease.ownerUserId,
      name: `${provider === "googleAds" ? "Google" : "Meta"} AI creative copy — ${copy.capabilityId}`,
      textContent: JSON.stringify(copyPayload),
      origin: "AI_STUDIO",
      reviewStatus: "DRAFT",
      prompt: "Generated as a provider-native AI campaign draft. Review and edit before use.",
      platformTargets: [provider],
      generationKey: `${lease.idempotencyKey}:copy:${index + 1}`,
    });
    if (!savedIds.includes(asset.id)) savedIds.push(asset.id);
    const checkpointed = await recordGenerationTaskCheckpoint(lease, { assetIds: [asset.id] });
    if (!checkpointed) {
      throw new GenerationTaskError("Creative copy was saved, but its generation checkpoint could not be recorded.", "COPY_CHECKPOINT_CONFLICT", true);
    }
  }

  for (const generated of result.generatedAssets) {
    if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
    const binary = parseGeneratedImageDataUrl(generated.media.url);
    const asset = await createUploadedAsset({
      ownerUserId: lease.ownerUserId,
      name: generated.name.slice(0, 150),
      kind: "IMAGE",
      originalFileName: `${generated.requirementId}-${generated.assetIndex}.png`,
      mimeType: binary.mimeType,
      buffer: binary.buffer,
      width: generated.media.width,
      height: generated.media.height,
      aspectRatio: generated.media.aspectRatio,
      origin: "AI_STUDIO",
      reviewStatus: "DRAFT",
      prompt: generated.prompt,
      platformTargets: [provider],
      generationKey: `${lease.idempotencyKey}:image:${generated.requirementId}:${generated.assetIndex}`,
    });
    if (!savedIds.includes(asset.id)) savedIds.push(asset.id);
    const checkpointed = await recordGenerationTaskCheckpoint(lease, { assetIds: [asset.id] });
    if (!checkpointed) {
      throw new GenerationTaskError("Creative media was saved, but its generation checkpoint could not be recorded.", "IMAGE_CHECKPOINT_CONFLICT", true);
    }
  }
  return savedIds;
}

async function generateProviderCreatives(
  lease: GenerationTaskLease,
  provider: AiCampaignSetupProvider,
  signal: AbortSignal,
): Promise<GenerationTaskResult> {
  const context = getContext(lease);
  const capability = context.capabilityResolution.providers[provider];
  if (!capability || capability.status === "NOT_SELECTED" || !capability.capabilityId) {
    throw new GenerationTaskError(
      `${provider} has no usable provider-native campaign recommendation for this setup.`,
      "PROVIDER_CAPABILITY_NOT_AVAILABLE",
      false,
    );
  }

  const target = selectCreativeTarget(provider, capability);
  const copyGenerationKey = `${lease.idempotencyKey}:copy:1`;
  const expectedGenerationKeys = [
    copyGenerationKey,
    ...target.assetRequests.flatMap((request) =>
      Array.from(
        { length: request.requestedCount },
        (_, index) => `${lease.idempotencyKey}:image:${request.requirementId}:${index + 1}`,
      ),
    ),
  ];
  const existingAssets = await findGeneratedAssetsByKeys(
    lease.ownerUserId,
    expectedGenerationKeys,
  );
  const existingByKey = new Map(existingAssets.map((asset) => [asset.generationKey, asset.id]));
  const existingAssetIds = [...new Set(existingAssets.map((asset) => asset.id))];
  const hasExistingCopy = existingByKey.has(copyGenerationKey);
  const missingAssetRequests = target.assetRequests.filter((request) =>
    Array.from(
      { length: request.requestedCount },
      (_, index) => `${lease.idempotencyKey}:image:${request.requirementId}:${index + 1}`,
    ).some((key) => !existingByKey.has(key)),
  );

  if (existingAssetIds.length) {
    const checkpointed = await recordGenerationTaskCheckpoint(lease, {
      assetIds: existingAssetIds,
    });
    if (!checkpointed) {
      throw new GenerationTaskError(
        "Previously saved provider assets could not be attached to the current task lease.",
        "EXISTING_ASSET_CHECKPOINT_CONFLICT",
        false,
      );
    }
  }

  if (existingByKey.size === expectedGenerationKeys.length) {
    return {
      assetIds: [...new Set([...lease.taskAssetIds, ...existingAssetIds])],
      sharedLogoAssetId: lease.sharedLogoAssetId,
    };
  }

  const body: GenerateCreativeBody = {
    prompt: providerBrief(context.blueprint, provider).slice(0, 2_000),
    creativeKind: "IMAGE",
    creativeStyle: "Clean, brand-consistent commercial creative",
    aspectRatio: "1:1",
    googleAspectRatio: "1.91:1",
    campaignType: provider === "googleAds" ? capability.builderCampaignType as GenerateCreativeBody["campaignType"] : "SEARCH",
    demandGenFormat: "SINGLE_IMAGE",
    platforms: [provider],
    numberOfVariations: 2,
    brandContext: {
      businessName: context.blueprint.businessProfile.businessName,
      websiteUrl: context.blueprint.businessProfile.websiteUrl ?? undefined,
      productHint: context.blueprint.businessProfile.offerings.map((item) => item.name).join(", ").slice(0, 200) || undefined,
    },
    creativeTargets: [{
      capabilityId: target.capabilityId,
      platform: target.platform,
      campaignType: target.campaignType,
      providerObjective: target.providerObjective,
      adFormat: target.adFormat,
    }],
    assetRequests: missingAssetRequests as GenerateCreativeBody["assetRequests"],
  };

  let result: CreativeGenerationResult;
  try {
    result = await generateCreativeVariations(lease.ownerUserId, body, {
      skipCopyGeneration: hasExistingCopy,
      signal,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Provider creative generation failed.";
    const retryable = !/Unsupported|invalid|missing|not available|not configured|permission|policy/i.test(message);
    throw new GenerationTaskError(message.slice(0, 500), "PROVIDER_CREATIVE_GENERATION_FAILED", retryable);
  }
  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);

  const missingCopyCount = hasExistingCopy ? 0 : 1;
  const requiredImageCount = missingAssetRequests.reduce(
    (total, request) => total + request.requestedCount,
    0,
  );
  if (
    (missingCopyCount > 0 && result.generatedCapabilityCopies.length === 0) ||
    result.generatedAssets.length < requiredImageCount
  ) {
    const message =
      result.errors[0]?.message ??
      result.assetErrors[0]?.message ??
      "The provider creative generator did not return every required draft output.";
    throw new GenerationTaskError(
      message,
      "INCOMPLETE_PROVIDER_CREATIVE_RESULT",
      true,
    );
  }

  const savedIds = await saveProviderCreativeOutputs(
    lease,
    provider,
    result,
    lease.sharedLogoAssetId,
    signal,
    existingAssetIds,
  );

  return { assetIds: savedIds, sharedLogoAssetId: lease.sharedLogoAssetId };
}

export function createAiCampaignGenerationHandlers(): Record<"businessContext" | "logo" | "googleAds" | "metaAds", GenerationTaskHandler> {
  return {
    businessContext: prepareBusinessContext,
    logo: generateSharedLogo,
    googleAds: (lease, signal) => generateProviderCreatives(lease, "googleAds", signal),
    metaAds: (lease, signal) => generateProviderCreatives(lease, "metaAds", signal),
  };
}
