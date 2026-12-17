import axios from "axios";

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
  schemaVersion: "1.0.0";
  blueprint: AiCampaignBlueprint;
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
): { sources: AiCampaignSetupEvidenceSource[]; summaries: Array<{ sourceId: string; content: string }> } {
  const sources = [userEvidence, ...research.evidenceSources];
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
  const intake = parseIntake(lease);
  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);

  const userEvidence = createUserInputEvidenceSource(intake);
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

  if (signal.aborted) throw new GenerationTaskError("Generation was cancelled.", "CANCELLED", false);
  const evidence = summarizeResearch(research, userEvidence);
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new GenerationTaskError("GROQ_API_KEY is not configured.", "AI_CONFIGURATION_MISSING", false);
  }

  const userPrompt = buildBlueprintGenerationUserPrompt({
    intake,
    evidenceSources: evidence.sources,
    evidenceSummaries: evidence.summaries,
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
  const capabilityResolution = resolveBlueprintCampaignCapabilities(blueprint, intake);
  const providerCurrencies = [...new Set(
    Object.values(lease.providerAccounts ?? {})
      .map((account) => account?.currency?.trim().toUpperCase())
      .filter((currency): currency is string => Boolean(currency)),
  )];

  return {
    normalizedContext: {
      schemaVersion: "1.0.0",
      blueprint,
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
      industry: intake.industry,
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
