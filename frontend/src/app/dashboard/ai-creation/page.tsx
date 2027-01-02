"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TextField } from "@mui/material";
import { useAuth } from "@clerk/nextjs";
import AiProcessingDisclosure from "@/components/ai-processing-disclosure";
import {
  createAssetObjectUrl,
  createExtensionAsset,
  createTextAsset,
  listAssets,
  uploadAsset,
  type LibraryAsset,
} from "@/lib/asset-library-api";
import { getClientApiBaseUrl } from "@/lib/api-base-url";
import {
  renderMotionVideo,
} from "@/lib/motion-video-builder";
import {
  loadAiCreationDraft,
  saveAiCreationDraft,
} from "@/lib/ai-creation-draft-persistence";
import {
  captureCampaignBuilderControls,
  restoreCampaignBuilderControls,
  type CampaignBuilderControlSnapshot,
} from "@/features/campaign-builder/campaign-builder-autosave";

/* -------------------------------------------------------------------------- */
/* Frontend contracts                                                         */
/* These intentionally live in this standalone page. The Campaign Builder    */
/* types are not imported until the later integration phase.                 */
/* -------------------------------------------------------------------------- */

type ProviderName = "googleAds" | "metaAds";
type CreativeAspectRatio = "1:1" | "4:5" | "9:16" | "16:9" | "1.91:1" | "4:1";
type CreativeAssetRole =
  | "PRIMARY_IMAGE"
  | "LANDSCAPE_IMAGE"
  | "SQUARE_IMAGE"
  | "PORTRAIT_IMAGE"
  | "CAROUSEL_CARD_IMAGE"
  | "LOGO"
  | "SQUARE_LOGO"
  | "LANDSCAPE_LOGO"
  | "VIDEO"
  | "VIDEO_THUMBNAIL"
  | "PRODUCT_IMAGE";

type CreativeBrandIdentity = {
  businessName: string;
  source: "USER_INPUT";
  websiteUrl?: string;
};
type GoogleCampaignType =
  | "SEARCH"
  | "PERFORMANCE_MAX"
  | "DISPLAY"
  | "DEMAND_GEN"
  | "APP"
  | "SHOPPING"
  | "HOTEL";
type GoogleDemandGenFormat =
  | "MULTI_ASSET"
  | "VIDEO_RESPONSIVE"
  | "CAROUSEL"
  | "PRODUCT_FEED";

type ConnectionState = {
  connected: boolean;
  selectedAccountId: string | null;
};

type ConnectionResponse = {
  message?: string;
  providers?: Partial<Record<ProviderName, Partial<ConnectionState>>>;
};

type SavedBusinessProfile = {
  businessName?: string;
  websiteUrl?: string;
  description?: string;
  businessModel?: string;
  industry?: { code?: string; label?: string };
  serviceAreas?: string[];
  marketingContext?: {
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
  };
};

type SavedBusinessProfileResponse = {
  success?: boolean;
  profile?: SavedBusinessProfile | null;
  message?: string;
};

type WebsiteProductCandidate = {
  type: string;
  name: string;
  description: string | null;
  url: string | null;
  price: string | null;
  currency: string | null;
  brand: string | null;
  category: string | null;
};

type WebsiteImageCandidate = {
  url: string;
  alt: string | null;
  source: "OPEN_GRAPH" | "IMAGE" | "STRUCTURED_DATA" | string;
  pageTitle: string | null;
};

type WebsiteContextResponse = {
  success: boolean;
  websiteUrl: string | null;
  status: string;
  pagesAnalyzed: number;
  siteTitle: string | null;
  siteDescription: string | null;
  suggestedProductOrService: string | null;
  productCandidates: WebsiteProductCandidate[];
  imageCandidates: WebsiteImageCandidate[];
  brandColors: string[];
  limitations: string[];
  message?: string;
};

type SavedTemplateFinderContext = {
  businessName?: string;
  businessDescription?: string;
  websiteUrl?: string;
  personalization?: {
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
    offer?: string;
  };
};

type SavedTemplateFinderContextResponse = {
  success?: boolean;
  context?: SavedTemplateFinderContext | null;
  message?: string;
};

type CreativeCampaignObjective =
  | "AWARENESS"
  | "TRAFFIC"
  | "ENGAGEMENT"
  | "LEADS"
  | "SALES"
  | "APP_PROMOTION";

type MetaCreativeFormat = "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";

type GeneratedMedia = {
  type: "IMAGE" | "VIDEO";
  url: string;
  mimeType: string;
  width: number;
  height: number;
  aspectRatio: CreativeAspectRatio;
  provider: string;
  fileSizeBytes?: number;
  durationSeconds?: number;
  thumbnailUrl?: string;
  isPlaceholder?: boolean;
};

type GoogleCreativePack = {
  campaignType: GoogleCampaignType;
  subFormat?: GoogleDemandGenFormat;
  formatLabel: string;
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  finalUrl: string;
  displayPath1?: string;
  displayPath2?: string;
  imageUrl?: string;
  imageAspectRatio?: CreativeAspectRatio;
  imageUrls?: string[];
  logoUrls?: string[];
  squareLogoUrls?: string[];
  landscapeLogoUrls?: string[];
  businessName?: string;
  validationWarnings?: string[];
};

type MetaCreativePack = {
  format: "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";
  primaryTexts: string[];
  headlines: string[];
  descriptions: string[];
  callToAction: string;
  callToActionType?: string;
  destinationUrl?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  carouselCards: Array<{
    id?: string;
    headline: string;
    description?: string;
    imageUrl?: string;
    videoUrl?: string;
    destinationUrl?: string;
  }>;
  validationWarnings?: string[];
};

type GeneratedGoogleExtension = {
  id: string;
  extensionType: "CALLOUT";
  text: string;
};

type CreativeVariation = {
  id: string;
  generationId?: string;
  name: string;
  kind: "IMAGE" | "VIDEO";
  mediaOnly?: boolean;
  prompt: string;
  headline: string;
  primaryText: string;
  callToAction: string;
  aspectRatio: CreativeAspectRatio;
  googleAspectRatio: CreativeAspectRatio;
  url: string;
  googleMediaUrl: string;
  styleLabel: string;
  previewLabel: string;
  generatedAt: string;
  media?: GeneratedMedia | null;
  motionSourceMedia?: GeneratedMedia | null;
  motionSceneMedia?: GeneratedMedia[];
  mediaGenerationError?: {
    provider: string;
    code: string;
    message: string;
    statusCode?: number;
  };
  googlePack?: GoogleCreativePack;
  metaPack?: MetaCreativePack;
  googleExtensions?: GeneratedGoogleExtension[];
  brandIdentity?: CreativeBrandIdentity;
  provider: "groq" | "openai";
  imageProvider?: string;
  savedAssetId?: string;
  status?: "GENERATED" | "APPROVED" | "SAVED" | "FAILED";
};

function getCreativeVariationCopyValidationErrors(
  variation: CreativeVariation,
): string[] {
  const errors: string[] = [];
  if (variation.headline.length > 40) {
    errors.push("Main headline must be 40 characters or fewer.");
  }
  if (variation.primaryText.length > 500) {
    errors.push("Primary text must be 500 characters or fewer.");
  }
  if (variation.callToAction.length > 25) {
    errors.push("Call to action must be 25 characters or fewer.");
  }

  if (variation.googlePack) {
    const headlineLimit =
      variation.googlePack.campaignType === "DEMAND_GEN" ? 40 : 30;
    variation.googlePack.headlines.forEach((value, index) => {
      if (value.length > headlineLimit) {
        errors.push(`Google headline ${index + 1} exceeds ${headlineLimit} characters.`);
      }
    });
    variation.googlePack.longHeadlines.forEach((value, index) => {
      if (value.length > 90) {
        errors.push(`Google long headline ${index + 1} exceeds 90 characters.`);
      }
    });
    variation.googlePack.descriptions.forEach((value, index) => {
      if (value.length > 90) {
        errors.push(`Google description ${index + 1} exceeds 90 characters.`);
      }
    });
    if ((variation.googlePack.displayPath1?.length ?? 0) > 15) {
      errors.push("Google display path 1 must be 15 characters or fewer.");
    }
    if ((variation.googlePack.displayPath2?.length ?? 0) > 15) {
      errors.push("Google display path 2 must be 15 characters or fewer.");
    }
  }

  variation.googleExtensions?.forEach((extension, index) => {
    if (extension.text.length > 25) {
      errors.push(`Google callout ${index + 1} exceeds 25 characters.`);
    }
  });

  if (variation.metaPack) {
    variation.metaPack.primaryTexts.forEach((value, index) => {
      if (value.length > 500) {
        errors.push(`Meta primary text ${index + 1} exceeds 500 characters.`);
      }
    });
    variation.metaPack.headlines.forEach((value, index) => {
      if (value.length > 40) {
        errors.push(`Meta headline ${index + 1} exceeds 40 characters.`);
      }
    });
    variation.metaPack.descriptions.forEach((value, index) => {
      if (value.length > 30) {
        errors.push(`Meta description ${index + 1} exceeds 30 characters.`);
      }
    });
  }

  return errors;
}

type GeneratedCreativeAsset = {
  id: string;
  generationId: string;
  capabilityId: string;
  requirementId: string;
  role: CreativeAssetRole;
  assetIndex: number;
  name: string;
  media: GeneratedMedia;
  mediaType?: "IMAGE" | "VIDEO";
  motionSceneMedia?: GeneratedMedia[];
  motionSceneIndexes?: number[];
  mediaGenerationError?: string;
  prompt: string;
  generatedAt: string;
  targetId?: string;
  /** New ID whenever the reviewed media is regenerated or re-rendered. */
  mediaRevisionId?: string;
};

const STORYBOARD_FRAME_LABELS = [
  "Opening hook",
  "Product or service detail",
  "Closing hero",
] as const;

function getStoryboardFrameMedia(
  asset: Pick<GeneratedCreativeAsset, "motionSceneMedia" | "motionSceneIndexes">,
  frameIndex: number,
): GeneratedMedia | undefined {
  const frames = asset.motionSceneMedia ?? [];
  const indexes = asset.motionSceneIndexes;
  if (Array.isArray(indexes)) {
    const position = indexes.indexOf(frameIndex);
    return position >= 0 ? frames[position] : undefined;
  }
  // Backward compatibility for responses generated before explicit frame indexes.
  return frames[frameIndex];
}


type SavedReferenceImage = {
  asset: LibraryAsset;
  previewUrl: string;
};

type GeneratedCapabilityText = {
  requirementId: string;
  field: string;
  textIndex: number;
  text: string;
};

type StudioCreativeAssetRequirement = {
  role: string;
  mediaType?: "IMAGE" | "VIDEO";
  allowedAspectRatios: CreativeAspectRatio[];
  minCount: number;
  maxCount: number;
};

type StudioCreativeCapability = {
  id: string;
  provider: ProviderName;
  campaignType: string;
  adFormat: string;
  label: string;
  status: string;
  generationEnabled: boolean;
  assetRequirements: Record<string, StudioCreativeAssetRequirement>;
  textFields: Array<{
    id: string;
    label: string;
    source: "AI_GENERATED" | "USER_SUPPLIED" | "PROVIDER_OWNED";
    required: boolean;
    minCount?: number;
    maxCount?: number;
    maxCharacters?: number;
  }>;
  requiredResources: string[];
  limitations: string[];
};

type StudioCreativeCapabilityRegistry = {
  registryVersion: string;
  capabilities: StudioCreativeCapability[];
};

type GeneratedCapabilityCopy = {
  capabilityId: string;
  targetId?: string;
  platform: ProviderName;
  campaignType: string;
  adFormat: string;
  texts: GeneratedCapabilityText[];
  googleExtensions?: GeneratedGoogleExtension[];
};

function getCapabilityCopyValidationErrors(
  copy: GeneratedCapabilityCopy,
  capability?: StudioCreativeCapability,
): string[] {
  const errors: string[] = [];
  for (const field of capability?.textFields ?? []) {
    const fieldItems = copy.texts.filter(
      (item) => item.field.toUpperCase() === field.id.toUpperCase(),
    );
    const populatedItems = fieldItems.filter((item) => item.text.trim().length > 0);
    const minimum = field.minCount ?? (field.required ? 1 : 0);
    if (field.required && populatedItems.length < minimum) {
      errors.push(`${field.label} requires at least ${minimum} non-empty value(s).`);
    }
    if (
      typeof field.maxCount === "number" &&
      populatedItems.length > field.maxCount
    ) {
      errors.push(`${field.label} allows at most ${field.maxCount} value(s).`);
    }
    if (typeof field.maxCharacters === "number") {
      for (const item of populatedItems) {
        if (item.text.length > field.maxCharacters) {
          errors.push(`${field.label} must be ${field.maxCharacters} characters or fewer.`);
        }
      }
    }
  }

  for (const [index, extension] of (copy.googleExtensions ?? []).entries()) {
    if (extension.text.length > 25) {
      errors.push(`Google callout ${index + 1} exceeds 25 characters.`);
    }
  }
  return [...new Set(errors)];
}

type GenerateCreativeResponse = {
  success: boolean;
  generationId?: string;
  variations: CreativeVariation[];
  generatedAssets?: GeneratedCreativeAsset[];
  generatedCapabilityCopies?: GeneratedCapabilityCopy[];
  brandIdentity?: CreativeBrandIdentity;
  requestedAssetCount?: number;
  generatedAssetCount?: number;
  failedAssetCount?: number;
  assetErrors?: Array<{
    capabilityId: string;
    requirementId: string;
    assetIndex: number;
    message: string;
    provider?: string;
    code?: string;
    statusCode?: number;
  }>;
  provider: "groq" | "openai";
  model: string;
  imageProvider: string;
  generatedAt: string;
  expiresAt: string | null;
  requestedCount?: number;
  generatedCount?: number;
  failedCount?: number;
  failedMediaCount?: number;
  partialSuccess?: boolean;
  errors?: Array<{
    variationIndex?: number;
    message: string;
    provider?: string;
    code?: string;
  }>;
  message: string;
};

const API_BASE_URL = getClientApiBaseUrl();

const ASPECT_RATIOS: CreativeAspectRatio[] = [
  "1:1",
  "4:5",
  "9:16",
  "16:9",
  "1.91:1",
];

const DEFAULT_CONNECTION: ConnectionState = {
  connected: false,
  selectedAccountId: null,
};

const INPUT_CLASS =
  "mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-100 disabled:cursor-not-allowed disabled:bg-slate-100";

const LABEL_CLASS = "text-sm font-semibold text-slate-700";

const MUI_FIELD_SX = {
  mt: 1,
  "& .MuiOutlinedInput-root": {
    borderRadius: "12px",
    backgroundColor: "#fff",
  },
  "& .MuiInputBase-input": { fontSize: "0.875rem" },
  "& .MuiInputLabel-root": { fontSize: "0.875rem" },
};

function normalizeConnection(
  provider?: Partial<ConnectionState>,
): ConnectionState {
  return {
    connected: Boolean(provider?.connected),
    selectedAccountId:
      typeof provider?.selectedAccountId === "string"
        ? provider.selectedAccountId
        : null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

function normalizeSafeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim() || !isValidHttpUrl(value)) {
    return undefined;
  }
  return value.trim();
}

function getAspectClass(ratio: CreativeAspectRatio): string {
  switch (ratio) {
    case "9:16":
      return "aspect-[9/16]";
    case "4:5":
      return "aspect-[4/5]";
    case "16:9":
      return "aspect-video";
    case "1.91:1":
      return "aspect-[1.91/1]";
    case "4:1":
      return "aspect-[4/1]";
    case "1:1":
    default:
      return "aspect-square";
  }
}

function getRatioDimensions(media?: GeneratedMedia | null): string {
  if (!media) return "No media generated";
  return `${media.width} × ${media.height} · ${media.aspectRatio}`;
}

function formatCta(value: string): string {
  return value.replaceAll("_", " ");
}

function sanitizeAssetFileName(value: string, extension: string): string {
  const safeName = value
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .trim()
    .slice(0, 120);

  return `${safeName || "ai-creative"}.${extension}`;
}

async function generatedMediaToFile(
  mediaUrl: string,
  name: string,
  fallbackMimeType?: string,
): Promise<File> {
  // fetch supports data URLs and same-origin blob URLs. Remote URLs require
  // the media host to permit browser CORS access.
  const response = await fetch(mediaUrl);
  if (!response.ok) {
    throw new Error("Unable to read generated media. Please regenerate or retry.");
  }

  const blob = await response.blob();
  const declaredMimeType = blob.type || fallbackMimeType || "image/png";
  const mimeType = declaredMimeType.split(";")[0]?.trim().toLowerCase();
  if (!mimeType) {
    throw new Error("The generated media has an invalid MIME type.");
  }
  const extensionByMimeType: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
  };
  const extension = extensionByMimeType[mimeType.toLowerCase()];
  if (!extension) {
    throw new Error(`Unsupported generated media type: ${mimeType}`);
  }

  return new File([blob], sanitizeAssetFileName(name, extension), {
    type: mimeType,
  });
}


function toMotionVideoAspectRatio(
  ratio: CreativeAspectRatio,
): "16:9" | "9:16" | "1:1" | "4:5" {
  return ratio === "16:9" || ratio === "9:16" || ratio === "1:1" || ratio === "4:5"
    ? ratio
    : "16:9";
}

async function renderVariationMotionVideo(
  variation: CreativeVariation,
  durationSeconds: 10 | 15 | 20 = 10,
): Promise<CreativeVariation> {
  const source = variation.motionSourceMedia;
  const sceneMedia = (variation.motionSceneMedia ?? [])
    .filter((item) => Boolean(item?.url) && !item.isPlaceholder)
    .slice(0, 3);
  const imageUrls = sceneMedia.length
    ? sceneMedia.map((item) => item.url)
    : source?.url && !source.isPlaceholder
      ? [source.url]
      : [];
  if (imageUrls.length === 0) {
    throw new Error("The campaign-matched storyboard images are missing. Regenerate the source scenes or upload a real product image.");
  }

  const media = await renderMotionVideo({
    imageUrl: imageUrls[0],
    imageUrls,
    aspectRatio: toMotionVideoAspectRatio(variation.aspectRatio),
    headline: variation.headline,
    callToAction: variation.callToAction,
    durationSeconds,
    showTextOverlay: !variation.mediaOnly,
  });
  const validationWarnings = (variation.metaPack?.validationWarnings ?? []).filter(
    (warning) => !warning.toLowerCase().includes("no generated video is attached"),
  );

  return {
    ...variation,
    media,
    mediaGenerationError: undefined,
    metaPack: variation.metaPack
      ? { ...variation.metaPack, validationWarnings }
      : variation.metaPack,
  };
}

function buildWebsiteCreativeBrief(input: {
  research: WebsiteContextResponse;
  businessName: string;
  websiteUrl: string;
  productHint: string;
  businessDescription: string;
  industry: string;
  targetAudience: string;
  differentiator: string;
  campaignObjective: CreativeCampaignObjective | "";
  creativeStyle: string;
  creativeKind: "IMAGE" | "VIDEO";
  offerDetails: string;
  keyMessage: string;
  selectedWebsiteImageCount: number;
}): string {
  const products = input.research.productCandidates
    .slice(0, 3)
    .map((item) => [item.name, item.description, item.category ? `Category: ${item.category}` : ""]
      .filter(Boolean).join(" — "));
  const product = input.productHint.trim() || input.research.suggestedProductOrService || products[0] || "the business's main offering";
  const sections = [
    `Create a ${input.creativeKind === "VIDEO" ? "short-form advertising video concept" : "high-quality advertising image"} for ${input.businessName.trim() || input.research.siteTitle || "this business"}.`,
    `Website: ${input.websiteUrl}. Use the website analysis below as the source of truth for the brand and what is actually being sold.`,
    `Product or service to feature: ${product}.`,
    products.length > 1 ? `Other verified website offerings: ${products.slice(1).join("; ")}.` : "",
    input.businessDescription.trim() || input.research.siteDescription
      ? `Business context: ${input.businessDescription.trim() || input.research.siteDescription}.` : "",
    input.industry.trim() ? `Industry: ${input.industry}.` : "",
    input.targetAudience.trim() ? `Intended audience: ${input.targetAudience}.` : "",
    input.differentiator.trim() ? `Distinctive value: ${input.differentiator}.` : "",
    input.campaignObjective ? `Campaign objective: ${input.campaignObjective.replace(/_/g, " ").toLowerCase()}.` : "",
    input.keyMessage.trim() ? `Main message to communicate: ${input.keyMessage}.` : "",
    input.offerDetails.trim() ? `Advertiser-provided offer (use exactly as written): ${input.offerDetails}.` : "",
    `Visual direction: ${input.creativeStyle}. Match the real product/service, brand character and visual language shown on the website. Make the featured offering immediately recognizable, with a clear focal point and an intentional ad-ready composition.`,
    input.selectedWebsiteImageCount > 0
      ? `Use the ${input.selectedWebsiteImageCount} selected website image(s) as visual references. Preserve the real product's appearance; do not substitute an unrelated stock product.`
      : "Do not use unrelated generic stock imagery; depict the actual offering described by the website evidence.",
    "Keep the design polished, legible at the selected ad placement, and focused on one clear message. Do not invent product features, prices, discounts, guarantees, ratings, certifications or results. Avoid fabricated logos, UI, badges and unsupported claims.",
  ].filter(Boolean);
  return sections.join("\n\n").slice(0, 2000);
}


function selectDefaultWebsiteReferenceImages(
  candidates: WebsiteImageCandidate[],
  productHint: string,
  suggestedProductOrService: string | null,
): string[] {
  const safeCandidates = candidates.filter((candidate) => /^https:\/\//i.test(candidate.url));
  const structuredCandidates = safeCandidates.filter((candidate) => candidate.source === "STRUCTURED_DATA");
  const openGraphCandidates = safeCandidates.filter((candidate) => candidate.source === "OPEN_GRAPH");
  const preferredCandidates = structuredCandidates.length
    ? structuredCandidates
    : openGraphCandidates.length
      ? openGraphCandidates
      : safeCandidates;

  if (preferredCandidates.length === 0) return [];

  const searchTerms = [...new Set(
    `${productHint} ${suggestedProductOrService ?? ""}`
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g) ?? [],
  )];

  const score = (candidate: WebsiteImageCandidate): number => {
    const alt = (candidate.alt ?? "").toLowerCase();
    const title = (candidate.pageTitle ?? "").toLowerCase();
    const matches = searchTerms.reduce(
      (total, term) => total + (alt.includes(term) ? 4 : title.includes(term) ? 1 : 0),
      0,
    );
    return matches + (candidate.source === "STRUCTURED_DATA" ? 2 : 0);
  };

  const rankedCandidates = [...preferredCandidates].sort((left, right) => score(right) - score(left));
  const primary = rankedCandidates[0];
  const primaryIdentity = (primary.alt ?? "").trim().toLowerCase();
  const sameProductCandidates = primaryIdentity
    ? rankedCandidates.filter((candidate) =>
        candidate.url !== primary.url &&
        (candidate.alt ?? "").trim().toLowerCase() === primaryIdentity,
      )
    : [];

  // Keep references for one product together. Mixing several different
  // products in one image-reference request can make the generated storyboard
  // combine their shapes, colours or packaging.
  return [primary, ...sameProductCandidates]
    .slice(0, 3)
    .map((candidate) => candidate.url);
}

function Page() {
  const { getToken, isLoaded, isSignedIn, userId } = useAuth();
  const aiDraftRootRef = useRef<HTMLElement | null>(null);
  const aiDraftPersistenceIdRef = useRef("");
  const aiDraftHydratedRef = useRef(false);
  const aiDraftSaveTimerRef = useRef<number | null>(null);
  const [aiDraftPersistenceId, setAiDraftPersistenceId] = useState("");
  const [aiDraftPersistenceState, setAiDraftPersistenceState] = useState<"loading" | "saved" | "restored" | "idle">("loading");

  const [connections, setConnections] = useState<Record<ProviderName, ConnectionState>>({
    googleAds: DEFAULT_CONNECTION,
    metaAds: DEFAULT_CONNECTION,
  });
  const [selectedPlatforms, setSelectedPlatforms] = useState<ProviderName[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(true);
  const [connectionError, setConnectionError] = useState("");
  const [creativeCapabilityRegistry, setCreativeCapabilityRegistry] =
    useState<StudioCreativeCapabilityRegistry | null>(null);
  const [loadingCreativeCapabilityRegistry, setLoadingCreativeCapabilityRegistry] = useState(true);
  const [creativeCapabilityRegistryError, setCreativeCapabilityRegistryError] = useState("");

  const [creativePrompt, setCreativePrompt] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [productHint, setProductHint] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [businessDescription, setBusinessDescription] = useState("");
  const [industry, setIndustry] = useState("");
  const [businessModel, setBusinessModel] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [differentiator, setDifferentiator] = useState("");
  const [customerWorkflow, setCustomerWorkflow] = useState("");
  const [offerDetails, setOfferDetails] = useState("");
  const [keyMessage, setKeyMessage] = useState("");
  const [serviceAreas, setServiceAreas] = useState<string[]>([]);
  const [campaignObjective, setCampaignObjective] = useState<CreativeCampaignObjective | "">("");
  const [savedBusinessContextNotice, setSavedBusinessContextNotice] = useState("");
  const [websiteResearchLoading, setWebsiteResearchLoading] = useState(false);
  const [websiteResearchError, setWebsiteResearchError] = useState("");
  const [websiteResearch, setWebsiteResearch] = useState<WebsiteContextResponse | null>(null);
  const [brokenWebsiteImageUrls, setBrokenWebsiteImageUrls] = useState<string[]>([]);
  const websiteGeneratedCreativePromptRef = useRef("");
  const creativePromptManuallyEditedRef = useRef(false);
  const [selectedReferenceImageUrls, setSelectedReferenceImageUrls] = useState<string[]>([]);
  const [selectedReferenceAssetIds, setSelectedReferenceAssetIds] = useState<string[]>([]);
  const [savedReferenceImages, setSavedReferenceImages] = useState<SavedReferenceImage[]>([]);
  const [isLoadingLibraryReferences, setIsLoadingLibraryReferences] = useState(false);
  const [libraryReferenceError, setLibraryReferenceError] = useState("");
  const [useDiscoveredBrandColors, setUseDiscoveredBrandColors] = useState(false);
  const [metaCreativeFormat, setMetaCreativeFormat] = useState<MetaCreativeFormat>("SINGLE_IMAGE");
  const [metaCarouselCardCount, setMetaCarouselCardCount] = useState(3);
  const manualBusinessContextEditsRef = useRef<Set<string>>(new Set());
  const businessContextHydratedRef = useRef(false);
  const [creativeStyle, setCreativeStyle] = useState("Premium lifestyle");
  const [creativeKind, setCreativeKind] = useState<"IMAGE" | "VIDEO">("IMAGE");
  const [creativeAspectRatio, setCreativeAspectRatio] =
    useState<CreativeAspectRatio>("1:1");
  const [googleCreativeAspectRatio, setGoogleCreativeAspectRatio] =
    useState<CreativeAspectRatio>("1.91:1");
  const [googleCampaignType, setGoogleCampaignType] =
    useState<GoogleCampaignType>("SEARCH");
  const [googleDemandGenFormat, setGoogleDemandGenFormat] =
    useState<GoogleDemandGenFormat>("MULTI_ASSET");
  const [demandGenCarouselCardCount, setDemandGenCarouselCardCount] = useState(3);
  const [demandGenCarouselAspectRatio, setDemandGenCarouselAspectRatio] =
    useState<"1:1" | "1.91:1" | "4:5">("1:1");
  const [generatePmaxLogoConcepts, setGeneratePmaxLogoConcepts] =
    useState(false);
  const [numberOfVariations, setNumberOfVariations] = useState<1 | 2 | 3>(2);
  const [copyOptionCount, setCopyOptionCount] = useState<4 | 5 | 8 | 10 | 15>(5);
  const [videoDurationSeconds, setVideoDurationSeconds] = useState<10 | 15 | 20>(10);
  const [textOnly, setTextOnly] = useState(false);
  const [mediaOnly, setMediaOnly] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [generationNotice, setGenerationNotice] = useState("");
  const [generationMeta, setGenerationMeta] = useState<{
    generationId?: string;
    model?: string;
    imageProvider?: string;
    generatedAt?: string;
    requestedCount?: number;
    generatedCount?: number;
    failedCount?: number;
    failedMediaCount?: number;
  } | null>(null);

  const [creativeVariations, setCreativeVariations] = useState<CreativeVariation[]>([]);
  const [generatedAssets, setGeneratedAssets] = useState<GeneratedCreativeAsset[]>([]);
  const [generatedCapabilityCopies, setGeneratedCapabilityCopies] =
    useState<GeneratedCapabilityCopy[]>([]);
  const lastCampaignGenerationRequestRef = useRef<Record<string, unknown> | null>(null);
  const lastGenerationFingerprintRef = useRef<string | null>(null);
  const [regeneratingStoryboardFrameIds, setRegeneratingStoryboardFrameIds] = useState<string[]>([]);
  const [regeneratingCampaignAssetIds, setRegeneratingCampaignAssetIds] = useState<string[]>([]);
  const [renderingStoryboardAssetIds, setRenderingStoryboardAssetIds] = useState<string[]>([]);
  const [brandIdentity, setBrandIdentity] =
    useState<CreativeBrandIdentity | null>(null);
  const [assetErrors, setAssetErrors] = useState<NonNullable<GenerateCreativeResponse["assetErrors"]>>([]);
  const [selectedCreativeId, setSelectedCreativeId] = useState<string | null>(null);
  const [savingAsset, setSavingAsset] = useState(false);
  const [renderingMotionIds, setRenderingMotionIds] = useState<string[]>([]);
  const generationLockRef = useRef(false);
  const motionObjectUrlsRef = useRef<Set<string>>(new Set());
  const assetSaveLockRef = useRef(false);
  const [savedVariationIds, setSavedVariationIds] = useState<string[]>([]);
  const [savedVariationMediaIds, setSavedVariationMediaIds] = useState<string[]>([]);
  const [savedVariationCopyIds, setSavedVariationCopyIds] = useState<string[]>([]);
  const [savedVariationExtensionIds, setSavedVariationExtensionIds] = useState<string[]>([]);
  const [savedCapabilityExtensionIds, setSavedCapabilityExtensionIds] = useState<string[]>([]);
  const [savedCapabilityCopyIds, setSavedCapabilityCopyIds] = useState<string[]>([]);
  const [savedGeneratedAssetIds, setSavedGeneratedAssetIds] = useState<string[]>([]);
  const [assetSaveMessage, setAssetSaveMessage] = useState("");
  const aiDraftSnapshotRef = useRef<Record<string, unknown> | null>(null);
  aiDraftSnapshotRef.current = {
    manualFormState: {
      selectedPlatforms,
      creativePrompt,
      creativePromptManuallyEdited: creativePromptManuallyEditedRef.current,
      websiteGeneratedCreativePrompt: websiteGeneratedCreativePromptRef.current,
      websiteResearch,
      businessName,
      productHint,
      websiteUrl,
      businessDescription,
      industry,
      businessModel,
      targetAudience,
      differentiator,
      customerWorkflow,
      offerDetails,
      keyMessage,
      serviceAreas,
      campaignObjective,
      selectedReferenceImageUrls,
      selectedReferenceAssetIds,
      useDiscoveredBrandColors,
      metaCreativeFormat,
      metaCarouselCardCount,
      creativeStyle,
      creativeKind,
      creativeAspectRatio,
      googleCreativeAspectRatio,
      googleCampaignType,
      googleDemandGenFormat,
      demandGenCarouselCardCount,
      demandGenCarouselAspectRatio,
      generatePmaxLogoConcepts,
      numberOfVariations,
      copyOptionCount,
      videoDurationSeconds,
      textOnly,
      mediaOnly,
    },
    creativeVariations,
    generatedAssets,
    generatedCapabilityCopies,
    generationMeta,
    lastGenerationRequest: lastCampaignGenerationRequestRef.current,
    lastGenerationFingerprint: lastGenerationFingerprintRef.current,
    brandIdentity,
    assetErrors,
    selectedCreativeId,
    savedVariationIds,
    savedVariationMediaIds,
    savedVariationCopyIds,
    savedVariationExtensionIds,
    savedCapabilityExtensionIds,
    savedCapabilityCopyIds,
    savedGeneratedAssetIds,
  };

  useEffect(() => {
    if (!userId) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const explicitDraftId =
        params.get("campaignDraftId") ||
        params.get("draftId") ||
        params.get("campaignId") ||
        params.get("aiDraftRunId");
      const workspaceStorageKey = "adsyntra:ai-creation:" + userId + ":workspace-id";
      let persistenceId = explicitDraftId
        ? "user:" + userId + ":campaign:" + explicitDraftId.trim()
        : window.localStorage.getItem(workspaceStorageKey) || "";
      if (!persistenceId) {
        persistenceId = "user:" + userId + ":workspace:" + (window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));
        window.localStorage.setItem(workspaceStorageKey, persistenceId);
      }
      aiDraftPersistenceIdRef.current = persistenceId;
      setAiDraftPersistenceId(persistenceId);
    } catch {
      const fallback = "user:" + userId + ":workspace:ai-creative-studio";
      aiDraftPersistenceIdRef.current = fallback;
      setAiDraftPersistenceId(fallback);
    }
  }, [userId]);

  useEffect(() => {
    if (!aiDraftPersistenceId) return;
    let cancelled = false;
    aiDraftHydratedRef.current = false;
    setAiDraftPersistenceState("loading");
    void (async () => {
      try {
        const snapshot = await loadAiCreationDraft<{
          manualFormState?: Record<string, unknown>;
          controls?: CampaignBuilderControlSnapshot[];
          websiteResearch?: WebsiteContextResponse | null;
          creativeVariations?: CreativeVariation[];
          generatedAssets?: GeneratedCreativeAsset[];
          generatedCapabilityCopies?: GeneratedCapabilityCopy[];
          generationMeta?: typeof generationMeta;
          lastGenerationRequest?: Record<string, unknown> | null;
          lastGenerationFingerprint?: string | null;
          brandIdentity?: CreativeBrandIdentity | null;
          assetErrors?: NonNullable<GenerateCreativeResponse["assetErrors"]>;
          selectedCreativeId?: string | null;
          savedVariationIds?: string[];
          savedVariationMediaIds?: string[];
          savedVariationCopyIds?: string[];
          savedVariationExtensionIds?: string[];
          savedCapabilityExtensionIds?: string[];
          savedCapabilityCopyIds?: string[];
          savedGeneratedAssetIds?: string[];
        }>(aiDraftPersistenceId);
        if (cancelled) return;
        if (snapshot) {
          const manual = snapshot.manualFormState ?? {};
          [
            "businessName",
            "productHint",
            "websiteUrl",
            "businessDescription",
            "targetAudience",
            "differentiator",
            "customerWorkflow",
            "offerDetails",
            "industry",
            "businessModel",
            "serviceAreas",
          ].forEach((field) => manualBusinessContextEditsRef.current.add(field));
          if (Array.isArray(manual.selectedPlatforms)) {
            setSelectedPlatforms(manual.selectedPlatforms.filter((value): value is ProviderName => value === "googleAds" || value === "metaAds"));
          }
          if (typeof manual.creativePrompt === "string") setCreativePrompt(manual.creativePrompt);
          if (typeof manual.creativePromptManuallyEdited === "boolean") {
            creativePromptManuallyEditedRef.current = manual.creativePromptManuallyEdited;
          }
          if (typeof manual.websiteGeneratedCreativePrompt === "string") {
            websiteGeneratedCreativePromptRef.current = manual.websiteGeneratedCreativePrompt;
          }
          setWebsiteResearch(snapshot.websiteResearch ?? null);
          if (typeof manual.businessName === "string") setBusinessName(manual.businessName);
          if (typeof manual.productHint === "string") setProductHint(manual.productHint);
          if (typeof manual.websiteUrl === "string") setWebsiteUrl(manual.websiteUrl);
          if (typeof manual.businessDescription === "string") setBusinessDescription(manual.businessDescription);
          if (typeof manual.industry === "string") setIndustry(manual.industry);
          if (typeof manual.businessModel === "string") setBusinessModel(manual.businessModel);
          if (typeof manual.targetAudience === "string") setTargetAudience(manual.targetAudience);
          if (typeof manual.differentiator === "string") setDifferentiator(manual.differentiator);
          if (typeof manual.customerWorkflow === "string") setCustomerWorkflow(manual.customerWorkflow);
          if (typeof manual.offerDetails === "string") setOfferDetails(manual.offerDetails);
          if (typeof manual.keyMessage === "string") setKeyMessage(manual.keyMessage);
          if (Array.isArray(manual.serviceAreas)) setServiceAreas(manual.serviceAreas.filter((value): value is string => typeof value === "string"));
          if (typeof manual.campaignObjective === "string") setCampaignObjective(manual.campaignObjective as CreativeCampaignObjective | "");
          if (Array.isArray(manual.selectedReferenceImageUrls)) setSelectedReferenceImageUrls(manual.selectedReferenceImageUrls.filter((value): value is string => typeof value === "string"));
          if (Array.isArray(manual.selectedReferenceAssetIds)) setSelectedReferenceAssetIds(manual.selectedReferenceAssetIds.filter((value): value is string => typeof value === "string"));
          if (typeof manual.useDiscoveredBrandColors === "boolean") setUseDiscoveredBrandColors(manual.useDiscoveredBrandColors);
          if (manual.metaCreativeFormat === "SINGLE_IMAGE" || manual.metaCreativeFormat === "SINGLE_VIDEO" || manual.metaCreativeFormat === "CAROUSEL") setMetaCreativeFormat(manual.metaCreativeFormat);
          if (typeof manual.metaCarouselCardCount === "number") setMetaCarouselCardCount(manual.metaCarouselCardCount);
          if (typeof manual.creativeStyle === "string") setCreativeStyle(manual.creativeStyle);
          if (manual.creativeKind === "IMAGE" || manual.creativeKind === "VIDEO") setCreativeKind(manual.creativeKind);
          if (typeof manual.creativeAspectRatio === "string") setCreativeAspectRatio(manual.creativeAspectRatio as CreativeAspectRatio);
          if (typeof manual.googleCreativeAspectRatio === "string") setGoogleCreativeAspectRatio(manual.googleCreativeAspectRatio as CreativeAspectRatio);
          if (typeof manual.googleCampaignType === "string") setGoogleCampaignType(manual.googleCampaignType as GoogleCampaignType);
          if (typeof manual.googleDemandGenFormat === "string") setGoogleDemandGenFormat(manual.googleDemandGenFormat as GoogleDemandGenFormat);
          if (typeof manual.demandGenCarouselCardCount === "number") setDemandGenCarouselCardCount(manual.demandGenCarouselCardCount);
          if (manual.demandGenCarouselAspectRatio === "1:1" || manual.demandGenCarouselAspectRatio === "1.91:1" || manual.demandGenCarouselAspectRatio === "4:5") setDemandGenCarouselAspectRatio(manual.demandGenCarouselAspectRatio);
          if (typeof manual.generatePmaxLogoConcepts === "boolean") setGeneratePmaxLogoConcepts(manual.generatePmaxLogoConcepts);
          if (manual.numberOfVariations === 1 || manual.numberOfVariations === 2 || manual.numberOfVariations === 3) setNumberOfVariations(manual.numberOfVariations);
          if (manual.copyOptionCount === 4 || manual.copyOptionCount === 5 || manual.copyOptionCount === 8 || manual.copyOptionCount === 10 || manual.copyOptionCount === 15) setCopyOptionCount(manual.copyOptionCount);
          if (manual.videoDurationSeconds === 10 || manual.videoDurationSeconds === 15 || manual.videoDurationSeconds === 20) setVideoDurationSeconds(manual.videoDurationSeconds);
          if (typeof manual.textOnly === "boolean") setTextOnly(manual.textOnly);
          if (typeof manual.mediaOnly === "boolean") setMediaOnly(manual.mediaOnly);
          if (snapshot.controls && aiDraftRootRef.current) {
            restoreCampaignBuilderControls(aiDraftRootRef.current, snapshot.controls);
          }
          setCreativeVariations(snapshot.creativeVariations ?? []);
          setGeneratedAssets(snapshot.generatedAssets ?? []);
          setGeneratedCapabilityCopies(snapshot.generatedCapabilityCopies ?? []);
          setGenerationMeta(snapshot.generationMeta ?? null);
          lastCampaignGenerationRequestRef.current = snapshot.lastGenerationRequest ?? null;
          lastGenerationFingerprintRef.current = snapshot.lastGenerationFingerprint ?? null;
          setBrandIdentity(snapshot.brandIdentity ?? null);
          setAssetErrors(snapshot.assetErrors ?? []);
          setSelectedCreativeId(snapshot.selectedCreativeId ?? snapshot.creativeVariations?.[0]?.id ?? null);
          setSavedVariationIds(snapshot.savedVariationIds ?? []);
          setSavedVariationMediaIds(snapshot.savedVariationMediaIds ?? []);
          setSavedVariationCopyIds(snapshot.savedVariationCopyIds ?? []);
          setSavedVariationExtensionIds(snapshot.savedVariationExtensionIds ?? []);
          setSavedCapabilityExtensionIds(snapshot.savedCapabilityExtensionIds ?? []);
          setSavedCapabilityCopyIds(snapshot.savedCapabilityCopyIds ?? []);
          setSavedGeneratedAssetIds(snapshot.savedGeneratedAssetIds ?? []);
          (snapshot.generatedAssets ?? []).forEach((asset) => {
            registerMotionObjectUrl(asset.media?.url);
            (asset.motionSceneMedia ?? []).forEach((media) => registerMotionObjectUrl(media.url));
          });
          (snapshot.creativeVariations ?? []).forEach((variation) => {
            registerMotionObjectUrl(variation.media?.url);
            registerMotionObjectUrl(variation.motionSourceMedia?.url);
            (variation.motionSceneMedia ?? []).forEach((media) => registerMotionObjectUrl(media.url));
          });
          setAiDraftPersistenceState("restored");
        } else {
          setAiDraftPersistenceState("idle");
        }
        aiDraftHydratedRef.current = true;
      } catch {
        if (!cancelled) {
          aiDraftHydratedRef.current = true;
          setAiDraftPersistenceState("idle");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [aiDraftPersistenceId]);

  const scheduleAiDraftPersistence = () => {
    if (!aiDraftHydratedRef.current || !aiDraftPersistenceIdRef.current || !aiDraftRootRef.current) return;
    if (aiDraftSaveTimerRef.current) window.clearTimeout(aiDraftSaveTimerRef.current);
    aiDraftSaveTimerRef.current = window.setTimeout(() => {
      const current = aiDraftSnapshotRef.current;
      const root = aiDraftRootRef.current;
      const draftId = aiDraftPersistenceIdRef.current;
      if (!current || !root || !draftId || !aiDraftHydratedRef.current) return;
      void saveAiCreationDraft(draftId, {
        ...current,
        controls: captureCampaignBuilderControls(root),
      }).then(() => {
        setAiDraftPersistenceState("saved");
      }).catch(() => {
        setAiDraftPersistenceState("idle");
      });
    }, 500);
  };

  useEffect(() => {
    scheduleAiDraftPersistence();
  }, [
    selectedPlatforms,
    creativePrompt,
    websiteResearch,
    businessName,
    productHint,
    websiteUrl,
    businessDescription,
    industry,
    businessModel,
    targetAudience,
    differentiator,
    customerWorkflow,
    offerDetails,
    keyMessage,
    serviceAreas,
    campaignObjective,
    selectedReferenceImageUrls,
    selectedReferenceAssetIds,
    useDiscoveredBrandColors,
    metaCreativeFormat,
    metaCarouselCardCount,
    creativeStyle,
    creativeKind,
    creativeAspectRatio,
    googleCreativeAspectRatio,
    googleCampaignType,
    googleDemandGenFormat,
    demandGenCarouselCardCount,
    demandGenCarouselAspectRatio,
    generatePmaxLogoConcepts,
    numberOfVariations,
    copyOptionCount,
    videoDurationSeconds,
    textOnly,
    mediaOnly,
    creativeVariations,
    generatedAssets,
    generatedCapabilityCopies,
    generationMeta,
    brandIdentity,
    assetErrors,
    selectedCreativeId,
    savedVariationIds,
    savedVariationMediaIds,
    savedVariationCopyIds,
    savedVariationExtensionIds,
    savedCapabilityExtensionIds,
    savedCapabilityCopyIds,
    savedGeneratedAssetIds,
  ]);

  useEffect(() => {
    const flush = () => {
      if (!aiDraftHydratedRef.current || !aiDraftPersistenceIdRef.current || !aiDraftRootRef.current) return;
      const current = aiDraftSnapshotRef.current;
      if (!current) return;
      void saveAiCreationDraft(aiDraftPersistenceIdRef.current, {
        ...current,
        controls: captureCampaignBuilderControls(aiDraftRootRef.current),
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      if (aiDraftSaveTimerRef.current) window.clearTimeout(aiDraftSaveTimerRef.current);
    };
  }, []);

  const handleAiDraftControlChange = () => scheduleAiDraftPersistence();


  const registerMotionObjectUrl = (url?: string | null) => {
    if (url && url.startsWith("blob:")) {
      motionObjectUrlsRef.current.add(url);
    }
  };

  const revokeMotionObjectUrl = (url?: string | null) => {
    if (url && url.startsWith("blob:") && motionObjectUrlsRef.current.has(url)) {
      URL.revokeObjectURL(url);
      motionObjectUrlsRef.current.delete(url);
    }
  };

  const revokeAllMotionObjectUrls = () => {
    motionObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    motionObjectUrlsRef.current.clear();
  };

  useEffect(() => {
    return () => {
      motionObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      motionObjectUrlsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) {
      setLoadingCreativeCapabilityRegistry(false);
      return;
    }

    let cancelled = false;
    const loadCreativeCapabilityRegistry = async () => {
      setLoadingCreativeCapabilityRegistry(true);
      setCreativeCapabilityRegistryError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("Sign in again to load creative format requirements.");

        const response = await fetch(`${API_BASE_URL}/api/ai-creative/capabilities`, {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        });
        const payload: unknown = await response.json().catch(() => null);
        if (
          !response.ok ||
          !isRecord(payload) ||
          payload.success !== true ||
          !isRecord(payload.data) ||
          typeof payload.data.registryVersion !== "string" ||
          !Array.isArray(payload.data.capabilities)
        ) {
          const message = isRecord(payload) && typeof payload.message === "string"
            ? payload.message
            : `Creative capability registry request failed (HTTP ${response.status}).`;
          throw new Error(message);
        }

        const capabilities = payload.data.capabilities.filter((item): item is StudioCreativeCapability =>
          isRecord(item) &&
          typeof item.id === "string" &&
          (item.provider === "googleAds" || item.provider === "metaAds") &&
          typeof item.campaignType === "string" &&
          typeof item.adFormat === "string" &&
          typeof item.label === "string" &&
          typeof item.status === "string" &&
          typeof item.generationEnabled === "boolean" &&
          isRecord(item.assetRequirements) &&
          Array.isArray(item.textFields) &&
          item.textFields.every((field) =>
            isRecord(field) &&
            typeof field.id === "string" &&
            typeof field.label === "string" &&
            (field.source === "AI_GENERATED" || field.source === "USER_SUPPLIED" || field.source === "PROVIDER_OWNED") &&
            typeof field.required === "boolean" &&
            (field.minCount === undefined || typeof field.minCount === "number") &&
            (field.maxCount === undefined || typeof field.maxCount === "number") &&
            (field.maxCharacters === undefined || typeof field.maxCharacters === "number"),
          ) &&
          Array.isArray(item.requiredResources) &&
          item.requiredResources.every((resource) => typeof resource === "string") &&
          Array.isArray(item.limitations) &&
          item.limitations.every((limitation) => typeof limitation === "string") &&
          Object.values(item.assetRequirements).every((requirement) =>
            isRecord(requirement) &&
            typeof requirement.role === "string" &&
            Array.isArray(requirement.allowedAspectRatios) &&
            requirement.allowedAspectRatios.every((ratio) => typeof ratio === "string") &&
            typeof requirement.minCount === "number" &&
            typeof requirement.maxCount === "number",
          ),
        );
        if (capabilities.length === 0) {
          throw new Error("The creative capability registry returned no usable provider formats.");
        }

        if (!cancelled) {
          setCreativeCapabilityRegistry({
            registryVersion: payload.data.registryVersion,
            capabilities,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setCreativeCapabilityRegistry(null);
          setCreativeCapabilityRegistryError(
            error instanceof Error ? error.message : "Unable to load creative format requirements.",
          );
        }
      } finally {
        if (!cancelled) setLoadingCreativeCapabilityRegistry(false);
      }
    };

    void loadCreativeCapabilityRegistry();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn]);

  const selectedVariation = useMemo(
    () => creativeVariations.find((item) => item.id === selectedCreativeId) ?? null,
    [creativeVariations, selectedCreativeId],
  );

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    const objectUrls: string[] = [];

    const loadAllKind = async (token: string, kind: "IMAGE" | "LOGO") => {
      const firstPage = await listAssets(token, {
        page: 1,
        pageSize: 100,
        kind,
      });
      const pages = Array.from(
        { length: Math.max(0, firstPage.pagination.totalPages - 1) },
        (_, index) => index + 2,
      );
      const remaining = await Promise.all(pages.map((page) =>
        listAssets(token, { page, pageSize: 100, kind }),
      ));
      return [
        ...firstPage.assets,
        ...remaining.flatMap((pageResult) => pageResult.assets),
      ];
    };

    const loadSavedReferenceImages = async () => {
      setIsLoadingLibraryReferences(true);
      setLibraryReferenceError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("Sign in again to load saved image references.");
        const [images, logos] = await Promise.all([
          loadAllKind(token, "IMAGE"),
          loadAllKind(token, "LOGO"),
        ]);
        const uniqueAssets = [...new Map([...images, ...logos].map((asset) => [asset.id, asset])).values()];
        const reusableAssets = uniqueAssets.filter((asset) =>
          Boolean(asset.contentUrl) &&
          Boolean(asset.mimeType) &&
          asset.reviewStatus !== "DRAFT" &&
          asset.reviewStatus !== "REJECTED",
        );
        const previews = await Promise.all(reusableAssets.map(async (asset) => {
          try {
            const previewUrl = await createAssetObjectUrl(token, asset);
            objectUrls.push(previewUrl);
            return { asset, previewUrl } satisfies SavedReferenceImage;
          } catch {
            return null;
          }
        }));
        if (!cancelled) {
          setSavedReferenceImages(
            previews.filter((item): item is SavedReferenceImage => item !== null),
          );
        }
      } catch (error) {
        if (!cancelled) {
          setLibraryReferenceError(
            error instanceof Error
              ? error.message
              : "Unable to load saved Asset Library image references.",
          );
        }
      } finally {
        if (!cancelled) setIsLoadingLibraryReferences(false);
      }
    };

    void loadSavedReferenceImages();
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [getToken, isLoaded, isSignedIn]);

  const saveSelectedVariationToAssets = async () => {
    if (!selectedVariation || assetSaveLockRef.current || savedVariationIds.includes(selectedVariation.id)) {
      return;
    }

    const validationErrors = getCreativeVariationCopyValidationErrors(selectedVariation);
    if (validationErrors.length > 0) {
      setAssetSaveMessage(`Please fix the copy limits before saving: ${validationErrors.join(" ")}`);
      return;
    }

    assetSaveLockRef.current = true;
    setSavingAsset(true);
    setAssetSaveMessage("");

    try {
      if (typeof getToken !== "function") {
        throw new Error("Authentication is not ready. Please sign in again.");
      }
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to save assets.");

      const variationGenerationId =
        selectedVariation.generationId || generationMeta?.generationId || selectedVariation.id;
      const mediaUrl = selectedVariation.media?.url || selectedVariation.url;
      const hasSaveableMedia = Boolean(mediaUrl && !selectedVariation.media?.isPlaceholder);
      const copySections = [
        selectedVariation.headline.trim()
          ? `Headline:\n${selectedVariation.headline.trim()}`
          : "",
        selectedVariation.primaryText.trim()
          ? `Primary text:\n${selectedVariation.primaryText.trim()}`
          : "",
        selectedVariation.callToAction.trim()
          ? `Call to action:\n${selectedVariation.callToAction.trim()}`
          : "",
        ...(selectedVariation.googlePack
          ? [
              selectedVariation.googlePack.headlines.length
                ? `Google headlines:\n${selectedVariation.googlePack.headlines.join("\n")}`
                : "",
              selectedVariation.googlePack.longHeadlines.length
                ? `Google long headlines:\n${selectedVariation.googlePack.longHeadlines.join("\n")}`
                : "",
              selectedVariation.googlePack.descriptions.length
                ? `Google descriptions:\n${selectedVariation.googlePack.descriptions.join("\n")}`
                : "",
            ]
          : []),
        ...(selectedVariation.metaPack
          ? [
              selectedVariation.metaPack.primaryTexts.length
                ? `Meta primary texts:\n${selectedVariation.metaPack.primaryTexts.join("\n")}`
                : "",
              selectedVariation.metaPack.headlines.length
                ? `Meta headlines:\n${selectedVariation.metaPack.headlines.join("\n")}`
                : "",
              selectedVariation.metaPack.descriptions.length
                ? `Meta descriptions:\n${selectedVariation.metaPack.descriptions.join("\n")}`
                : "",
            ]
          : []),
        ...generatedCapabilityCopies.flatMap((copy) =>
          copy.texts
            .map((item) => item.text.trim())
            .filter(Boolean)
            .map((value) => `${copy.platform} · ${copy.adFormat} copy:\n${value}`),
        ),
      ].filter(Boolean);

      const textContent = copySections.join("\n\n").trim();
      const googleExtensions = selectedVariation.googleExtensions ?? [];
      if (!hasSaveableMedia && !textContent && googleExtensions.length === 0) {
        throw new Error("This variation has no media or copy to save.");
      }

      const saveErrors: string[] = [];
      const savedParts: string[] = [];

      // Save media independently. A codec MIME parameter must not prevent copy from saving.
      const needsMediaSave =
        hasSaveableMedia && !savedVariationMediaIds.includes(selectedVariation.id);
      let mediaSaved = !needsMediaSave;
      if (needsMediaSave && mediaUrl) {
        try {
          const variationCreativeProvenance = {
            generationId: variationGenerationId,
            campaignType: selectedPlatforms.includes("googleAds") ? googleCampaignType : undefined,
            adFormat: selectedPlatforms.includes("metaAds")
              ? metaCreativeFormat
              : selectedPlatforms.includes("googleAds") && googleCampaignType === "DEMAND_GEN"
                ? googleDemandGenFormat
                : undefined,
            campaignObjective: campaignObjective || undefined,
            demandGenFormat: selectedPlatforms.includes("googleAds") && googleCampaignType === "DEMAND_GEN"
              ? googleDemandGenFormat
              : undefined,
            creativeKind: selectedVariation.kind,
            aspectRatio: selectedVariation.media?.aspectRatio ?? selectedVariation.aspectRatio,
            mediaProvider: selectedVariation.media?.provider ?? selectedVariation.imageProvider,
            businessName: businessName.trim() || undefined,
            productHint: productHint.trim() || undefined,
            websiteUrl: normalizeSafeHttpUrl(websiteUrl),
            industry: industry.trim() || undefined,
            businessModel: businessModel.trim() || undefined,
            targetAudience: targetAudience.trim() || undefined,
            differentiator: differentiator.trim() || undefined,
            workflow: customerWorkflow.trim() || undefined,
            offer: offerDetails.trim() || undefined,
            keyMessage: keyMessage.trim() || undefined,
            serviceAreas,
            referenceImageUrls: selectedReferenceImageUrls.filter((url) => {
              try {
                const parsed = new URL(url);
                return parsed.protocol === "https:" && !parsed.username && !parsed.password;
              } catch {
                return false;
              }
            }).slice(0, 12),
            referenceAssetIds: selectedReferenceAssetIds,
          };
          const file = await generatedMediaToFile(
            mediaUrl,
            selectedVariation.name,
            selectedVariation.media?.mimeType,
          );
          await uploadAsset(token, {
            name: selectedVariation.name,
            kind: selectedVariation.kind === "VIDEO" ? "VIDEO" : "IMAGE",
            file,
            origin: "AI_STUDIO",
            prompt: selectedVariation.prompt,
            platformTargets: selectedVariation.mediaOnly ? [] : selectedPlatforms,
            creativeProvenance: variationCreativeProvenance,
            durationSeconds: selectedVariation.kind === "VIDEO"
              ? selectedVariation.media?.durationSeconds
              : undefined,
            idempotencyKey: `ai-studio:${variationGenerationId}:${selectedVariation.id}:media`,
          });
          mediaSaved = true;
          savedParts.push(selectedVariation.kind === "VIDEO" ? "Video" : "Image");
          setSavedVariationMediaIds((current) =>
            current.includes(selectedVariation.id) ? current : [...current, selectedVariation.id],
          );
        } catch (error) {
          saveErrors.push(
            `Media upload failed: ${error instanceof Error ? error.message : "Unable to upload media."}`,
          );
        }
      }

      // Copy is its own Asset Library record, so continue even when media upload failed.
      const needsCopySave = Boolean(textContent) && !savedVariationCopyIds.includes(selectedVariation.id);
      let copySaved = !needsCopySave;
      if (needsCopySave) {
        try {
          await createTextAsset(token, {
            name: `${selectedVariation.name} - Creative Copy`,
            textContent,
            origin: "AI_STUDIO",
            prompt: selectedVariation.prompt,
            platformTargets: selectedPlatforms,
            googlePack: selectedVariation.googlePack ?? null,
            idempotencyKey: `ai-studio:${variationGenerationId}:${selectedVariation.id}:copy`,
          });
          copySaved = true;
          savedParts.push("Ad copy");
          setSavedVariationCopyIds((current) =>
            current.includes(selectedVariation.id) ? current : [...current, selectedVariation.id],
          );
        } catch (error) {
          saveErrors.push(
            `Copy save failed: ${error instanceof Error ? error.message : "Unable to save creative copy."}`,
          );
        }
      }

      // Each callout is independent too; a single failure must not stop the remaining saves.
      const savedExtensionIds = new Set(savedVariationExtensionIds);
      for (const [index, extension] of googleExtensions.entries()) {
        if (savedExtensionIds.has(extension.id)) continue;
        try {
          await createExtensionAsset(token, {
            name: `${selectedVariation.name} - Google Callout ${index + 1}`,
            providerExtension: {
              extensionType: "CALLOUT",
              text: extension.text,
              linkText: null,
              description1: null,
              description2: null,
              header: null,
              values: [],
              phoneNumber: null,
              promotionTarget: null,
              promotionCode: null,
              discountType: null,
              discountValue: null,
              occasion: null,
              currencyCode: null,
              priceAmount: null,
              priceQualifier: null,
              businessName: null,
              headline: null,
              description: null,
              privacyPolicyUrl: null,
              finalUrl: null,
              fieldNames: [],
            },
            origin: "AI_STUDIO",
            prompt: selectedVariation.prompt,
            platformTargets: ["googleAds"],
            idempotencyKey: `ai-studio:${variationGenerationId}:${selectedVariation.id}:${extension.id}:extension`,
          });
          savedExtensionIds.add(extension.id);
          setSavedVariationExtensionIds((current) =>
            current.includes(extension.id) ? current : [...current, extension.id],
          );
        } catch (error) {
          saveErrors.push(
            `Google Callout ${index + 1} failed: ${error instanceof Error ? error.message : "Unable to save extension."}`,
          );
        }
      }

      const extensionsSaved = googleExtensions.every((extension) =>
        savedExtensionIds.has(extension.id),
      );
      if (mediaSaved && copySaved && extensionsSaved) {
        setSavedVariationIds((current) =>
          current.includes(selectedVariation.id) ? current : [...current, selectedVariation.id],
        );
        setAssetSaveMessage(
          selectedVariation.mediaOnly
            ? (selectedVariation.kind === "VIDEO" ? "Video saved to your Asset Library." : "Image saved to your Asset Library.")
            : googleExtensions.length
              ? "Video/media, creative copy and Google Callout extensions saved to your Asset Library."
              : "Video/media and all available creative copy saved to your Asset Library.",
        );
      } else {
        const savedSummary = savedParts.length
          ? `Saved: ${savedParts.join(", ")}. `
          : "";
        setAssetSaveMessage(
          `${savedSummary}Some items could not be saved. ${saveErrors.join(" ")} Retry Save to Assets to save the remaining items.`,
        );
      }
    } catch (error) {
      setAssetSaveMessage(
        error instanceof Error ? error.message : "Unable to save this creative.",
      );
    } finally {
      assetSaveLockRef.current = false;
      setSavingAsset(false);
    }
  };

  const updateCapabilityCopyText = (
    copyKey: string,
    editedItem: GeneratedCapabilityText,
    text: string,
  ) => {
    setGeneratedCapabilityCopies((current) =>
      current.map((copy) =>
        (copy.targetId ?? copy.capabilityId) !== copyKey
          ? copy
          : {
              ...copy,
              texts: copy.texts.map((item) =>
                item.requirementId === editedItem.requirementId &&
                item.field === editedItem.field &&
                item.textIndex === editedItem.textIndex
                  ? { ...item, text }
                  : item,
              ),
            },
      ),
    );
  };

  const updateCapabilityCopyExtension = (
    copyKey: string,
    extensionIndex: number,
    text: string,
  ) => {
    setGeneratedCapabilityCopies((current) =>
      current.map((copy) =>
        (copy.targetId ?? copy.capabilityId) !== copyKey
          ? copy
          : {
              ...copy,
              googleExtensions: (copy.googleExtensions ?? []).map((extension, index) =>
                index === extensionIndex ? { ...extension, text } : extension,
              ),
            },
      ),
    );
  };

  const saveCapabilityCopyToAssets = async (copy: GeneratedCapabilityCopy) => {
    const copyKey = copy.targetId ?? copy.capabilityId;
    if (assetSaveLockRef.current || savedCapabilityCopyIds.includes(copyKey)) return;

    const capability = creativeCapabilityRegistry?.capabilities.find(
      (item) => item.id === copy.capabilityId,
    );
    const validationErrors = getCapabilityCopyValidationErrors(copy, capability);
    if (validationErrors.length > 0) {
      setAssetSaveMessage(`Please fix the registered copy limits before saving: ${validationErrors.join(" ")}`);
      return;
    }
    const fieldLabels = new Map(
      (capability?.textFields ?? []).map((field) => [field.id.toUpperCase(), field.label]),
    );
    const grouped = new Map<string, string[]>();
    for (const item of copy.texts) {
      const value = item.text.trim();
      if (!value) continue;
      const key = item.field.toUpperCase();
      const existing = grouped.get(key) ?? [];
      existing.push(value);
      grouped.set(key, existing);
    }

    const textSections: string[] = [];
    for (const [fieldKey, values] of grouped.entries()) {
      const label = fieldLabels.get(fieldKey) ?? fieldKey.replaceAll("_", " ");
      textSections.push(`${label}:\n${values.join("\n")}`);
    }
    const textContent = textSections.join("\n\n").trim();
    if (!textContent) {
      setAssetSaveMessage("This format pack has no generated copy to save.");
      return;
    }

    assetSaveLockRef.current = true;
    setSavingAsset(true);
    setAssetSaveMessage("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to save assets.");
      const generationId = generationMeta?.generationId || "ai-creative-studio";
      // The website used for brand research is not automatically an approved
      // ad destination. Campaign Builder must collect the advertiser-confirmed URL.

      await createTextAsset(token, {
        name: `${copy.platform === "googleAds" ? "Google Ads" : "Meta Ads"} · ${copy.campaignType.replaceAll("_", " ")} · ${copy.adFormat.replaceAll("_", " ")} - Ad Copy`.slice(0, 150),
        textContent,
        origin: "AI_STUDIO",
        prompt: creativePrompt.trim() || undefined,
        platformTargets: [copy.platform],
        idempotencyKey: `ai-studio:${generationId}:${copyKey}:copy`,
      });

      setSavedCapabilityCopyIds((current) =>
        current.includes(copyKey) ? current : [...current, copyKey],
      );
      setAssetSaveMessage(
        `${capability?.label ?? copy.adFormat.replaceAll("_", " ")} ad copy saved to your Asset Library.`,
      );
    } catch (error) {
      setAssetSaveMessage(error instanceof Error ? error.message : "Unable to save generated ad copy.");
    } finally {
      assetSaveLockRef.current = false;
      setSavingAsset(false);
    }
  };

  const saveCapabilityExtensionsToAssets = async (copy: GeneratedCapabilityCopy) => {
    const extensions = copy.googleExtensions ?? [];
    if (!extensions.length || assetSaveLockRef.current) return;
    if (extensions.every((extension) => savedCapabilityExtensionIds.includes(extension.id))) return;

    assetSaveLockRef.current = true;
    setSavingAsset(true);
    setAssetSaveMessage("");

    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to save assets.");
      const generationId = generationMeta?.generationId || "ai-creative-studio";

      for (const [index, extension] of extensions.entries()) {
        if (savedCapabilityExtensionIds.includes(extension.id)) continue;
        await createExtensionAsset(token, {
          name: `Google Callout - ${copy.capabilityId} - ${index + 1}`.slice(0, 150),
          providerExtension: {
            extensionType: "CALLOUT",
            text: extension.text,
            linkText: null,
            description1: null,
            description2: null,
            header: null,
            values: [],
            phoneNumber: null,
            promotionTarget: null,
            promotionCode: null,
            discountType: null,
            discountValue: null,
            occasion: null,
            currencyCode: null,
            priceAmount: null,
            priceQualifier: null,
            businessName: null,
            headline: null,
            description: null,
            privacyPolicyUrl: null,
            finalUrl: null,
            fieldNames: [],
          },
          origin: "AI_STUDIO",
          prompt: creativePrompt.trim() || undefined,
          platformTargets: ["googleAds"],
          idempotencyKey: `ai-studio:${generationId}:${copy.targetId ?? copy.capabilityId}:${extension.id}:extension`,
        });
        setSavedCapabilityExtensionIds((current) =>
          current.includes(extension.id) ? current : [...current, extension.id],
        );
      }

      setAssetSaveMessage(`${extensions.length} Google Callout extension(s) saved to your Asset Library.`);
    } catch (error) {
      setAssetSaveMessage(error instanceof Error ? error.message : "Unable to save Google extensions.");
    } finally {
      assetSaveLockRef.current = false;
      setSavingAsset(false);
    }
  };

  const saveGeneratedAssetToAssets = async (asset: GeneratedCreativeAsset) => {
    if (
      assetSaveLockRef.current ||
      savedGeneratedAssetIds.includes(asset.id) ||
      asset.media.isPlaceholder ||
      !asset.media.url ||
      (asset.mediaType === "VIDEO" && asset.media.type !== "VIDEO")
    ) {
      return;
    }

    assetSaveLockRef.current = true;
    setSavingAsset(true);
    setAssetSaveMessage("");

    try {
      if (typeof getToken !== "function") {
        throw new Error("Authentication is not ready. Please sign in again.");
      }
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to save assets.");

      const generationRequest = lastCampaignGenerationRequestRef.current ?? {};
      const brandContext = isRecord(generationRequest.brandContext)
        ? generationRequest.brandContext
        : {};
      const readContextText = (value: unknown): string | undefined =>
        typeof value === "string" && value.trim() ? value.trim() : undefined;
      const readContextList = (value: unknown): string[] | undefined =>
        Array.isArray(value)
          ? value.filter((item): item is string =>
              typeof item === "string" && item.trim().length > 0,
            ).map((item) => item.trim()).slice(0, 20)
          : undefined;
      const capability = creativeCapabilityRegistry?.capabilities.find(
        (item) => item.id === asset.capabilityId,
      );
      const assetPlatform: ProviderName | undefined =
        capability?.provider ??
        (asset.capabilityId.startsWith("google-")
          ? "googleAds"
          : asset.capabilityId.startsWith("meta-")
            ? "metaAds"
            : undefined);
      if (!assetPlatform) {
        throw new Error("The owning platform for this generated asset could not be verified. Refresh the capability list and try again.");
      }
      const referenceImageUrls = (readContextList(brandContext.referenceImageUrls) ?? [])
        .filter((url) => {
          try {
            const parsed = new URL(url);
            return parsed.protocol === "https:" && !parsed.username && !parsed.password;
          } catch {
            return false;
          }
        })
        .slice(0, 12);
      const creativeProvenance = {
        generationId: asset.generationId,
        capabilityId: asset.capabilityId,
        requirementId: asset.requirementId,
        targetId: asset.targetId,
        role: asset.role,
        assetIndex: asset.assetIndex,
        campaignType: capability?.campaignType ??
          (assetPlatform === "googleAds" ? readContextText(generationRequest.campaignType) : undefined),
        adFormat: capability?.adFormat ??
          (assetPlatform === "metaAds"
            ? metaCreativeFormat
            : assetPlatform === "googleAds" && generationRequest.campaignType === "DEMAND_GEN"
              ? readContextText(generationRequest.demandGenFormat)
              : undefined),
        campaignObjective: readContextText(generationRequest.campaignObjective),
        demandGenFormat: assetPlatform === "googleAds" &&
          (capability?.campaignType ?? generationRequest.campaignType) === "DEMAND_GEN"
            ? capability?.adFormat ?? readContextText(generationRequest.demandGenFormat)
            : undefined,
        creativeKind: asset.mediaType ?? asset.media.type,
        aspectRatio: asset.media.aspectRatio,
        mediaProvider: asset.media.provider,
        businessName: readContextText(brandContext.businessName),
        productHint: readContextText(brandContext.productHint),
        websiteUrl: normalizeSafeHttpUrl(brandContext.websiteUrl),
        industry: readContextText(brandContext.industry),
        businessModel: readContextText(brandContext.businessModel),
        targetAudience: readContextText(brandContext.targetCustomer),
        differentiator: readContextText(brandContext.differentiator),
        workflow: readContextText(brandContext.workflow),
        offer: readContextText(brandContext.offer),
        keyMessage: readContextText(brandContext.keyMessage),
        serviceAreas: readContextList(brandContext.serviceAreas),
        referenceImageUrls,
        referenceAssetIds: readContextList(brandContext.referenceAssetIds),
      };
      const file = await generatedMediaToFile(
        asset.media.url,
        asset.name,
        asset.media.mimeType,
      );
      const isLogo = asset.role === "LOGO" ||
        asset.role === "SQUARE_LOGO" ||
        asset.role === "LANDSCAPE_LOGO";

      await uploadAsset(token, {
        name: asset.name,
        kind: isLogo ? "LOGO" : asset.mediaType === "VIDEO" ? "VIDEO" : asset.media.type,
        file,
        origin: "AI_STUDIO",
        prompt: asset.prompt,
        platformTargets: [assetPlatform],
        creativeProvenance,
        durationSeconds: asset.mediaType === "VIDEO" && "durationSeconds" in asset.media &&
          typeof asset.media.durationSeconds === "number"
          ? asset.media.durationSeconds
          : undefined,
        idempotencyKey: `ai-studio:${asset.generationId}:${asset.id}:${asset.mediaRevisionId ?? "media"}`,
      });

      setSavedGeneratedAssetIds((current) =>
        current.includes(asset.id) ? current : [...current, asset.id],
      );
      setAssetSaveMessage(`"${asset.name}" saved to your Asset Library.`);
    } catch (error) {
      setAssetSaveMessage(
        error instanceof Error ? error.message : "Unable to save this asset.",
      );
    } finally {
      assetSaveLockRef.current = false;
      setSavingAsset(false);
    }
  };


  const regenerateCampaignImageAsset = async (asset: GeneratedCreativeAsset) => {
    const originalRequest = lastCampaignGenerationRequestRef.current;
    if (!originalRequest || asset.mediaType !== "IMAGE") {
      setAssetSaveMessage("This campaign image can no longer be regenerated. Generate a new creative set and try again.");
      return;
    }
    if (regeneratingCampaignAssetIds.includes(asset.id)) return;

    const originalTargets = Array.isArray(originalRequest.creativeTargets)
      ? originalRequest.creativeTargets as Array<Record<string, unknown>>
      : [];
    const originalAssetRequests = Array.isArray(originalRequest.assetRequests)
      ? originalRequest.assetRequests as Array<Record<string, unknown>>
      : [];
    const creativeTargets = originalTargets.filter((target) =>
      target.capabilityId === asset.capabilityId &&
      (asset.targetId ? target.targetId === asset.targetId : !target.targetId),
    );
    const assetRequests = originalAssetRequests
      .filter((item) =>
        item.capabilityId === asset.capabilityId &&
        item.requirementId === asset.requirementId &&
        (asset.targetId ? item.targetId === asset.targetId : !item.targetId),
      )
      .map((item) => ({
        ...item,
        requestedCount: 1,
        assetIndexStart: asset.assetIndex,
      }));

    if (creativeTargets.length !== 1 || assetRequests.length !== 1) {
      setAssetSaveMessage("The original campaign image requirement could not be restored. Generate a fresh creative set to continue.");
      return;
    }

    setRegeneratingCampaignAssetIds((current) => [...current, asset.id]);
    setAssetSaveMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to regenerate this image.");

      const requestBody = {
        ...originalRequest,
        creativeKind: "IMAGE",
        numberOfVariations: 1,
        textOnly: false,
        mediaOnly: false,
        includeGoogleExtensions: false,
        targetedAssetRegeneration: true,
        creativeTargets,
        assetRequests,
      };
      const response = await fetch(`${API_BASE_URL}/api/ai-creative/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });
      const responseData: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(responseData) || responseData.success !== true || !Array.isArray(responseData.generatedAssets)) {
        const message = isRecord(responseData) && typeof responseData.message === "string"
          ? responseData.message
          : `Image regeneration failed (HTTP ${response.status}).`;
        throw new Error(message);
      }

      const replacementAsset = (responseData.generatedAssets as GeneratedCreativeAsset[]).find((candidate) =>
        candidate.capabilityId === asset.capabilityId &&
        candidate.requirementId === asset.requirementId &&
        candidate.assetIndex === asset.assetIndex &&
        (asset.targetId ? candidate.targetId === asset.targetId : !candidate.targetId),
      );
      const replacementMedia = replacementAsset?.media;
      if (!replacementMedia?.url || replacementMedia.isPlaceholder || replacementMedia.type === "VIDEO") {
        throw new Error("The AI provider did not return a usable replacement image for this asset slot.");
      }

      setGeneratedAssets((current) => current.map((item) =>
        item.id === asset.id
          ? {
              ...item,
              media: replacementMedia,
              prompt: replacementAsset.prompt,
              mediaGenerationError: undefined,
              mediaRevisionId: crypto.randomUUID(),
            }
          : item,
      ));
      setSavedGeneratedAssetIds((current) => current.filter((id) => id !== asset.id));
      setAssetSaveMessage(
        savedGeneratedAssetIds.includes(asset.id)
          ? `A new version of "${asset.name}" is ready. The previously approved Asset Library version remains unchanged; approve and save this version separately.`
          : `"${asset.name}" was regenerated. Review it before approving and saving.`,
      );
    } catch (error) {
      setAssetSaveMessage(error instanceof Error ? error.message : "Unable to regenerate this campaign image.");
    } finally {
      setRegeneratingCampaignAssetIds((current) => current.filter((id) => id !== asset.id));
    }
  };

  const regenerateStoryboardFrame = async (
    asset: GeneratedCreativeAsset,
    frameIndex: number,
  ) => {
    const originalRequest = lastCampaignGenerationRequestRef.current;
    if (
      !originalRequest ||
      asset.mediaType !== "VIDEO" ||
      frameIndex < 0 ||
      frameIndex >= STORYBOARD_FRAME_LABELS.length
    ) {
      setAssetSaveMessage("This storyboard is no longer available for regeneration. Generate a new video draft and try again.");
      return;
    }

    const lockId = `${asset.id}:${frameIndex}`;
    if (
      regeneratingStoryboardFrameIds.includes(lockId) ||
      regeneratingStoryboardFrameIds.some((id) => id.startsWith(`${asset.id}:`))
    ) return;

    const originalTargets = Array.isArray(originalRequest.creativeTargets)
      ? originalRequest.creativeTargets as Array<Record<string, unknown>>
      : [];
    const originalAssetRequests = Array.isArray(originalRequest.assetRequests)
      ? originalRequest.assetRequests as Array<Record<string, unknown>>
      : [];
    const creativeTargets = originalTargets.filter((target) =>
      target.capabilityId === asset.capabilityId &&
      (asset.targetId ? target.targetId === asset.targetId : !target.targetId),
    );
    const assetRequests = originalAssetRequests
      .filter((item) =>
        item.capabilityId === asset.capabilityId &&
        item.requirementId === asset.requirementId &&
        (asset.targetId ? item.targetId === asset.targetId : !item.targetId),
      )
      .map((item) => ({ ...item, requestedCount: 1 }));

    if (!creativeTargets.length || !assetRequests.length) {
      setAssetSaveMessage("The original campaign asset requirement could not be restored. Generate a new video draft to continue.");
      return;
    }

    setRegeneratingStoryboardFrameIds((current) => [...current, lockId]);
    setAssetSaveMessage("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again to regenerate this storyboard frame.");

      const requestBody = {
        ...originalRequest,
        creativeKind: "VIDEO",
        numberOfVariations: 1,
        textOnly: false,
        mediaOnly: false,
        includeGoogleExtensions: false,
        creativeTargets,
        assetRequests,
      };
      const response = await fetch(`${API_BASE_URL}/api/ai-creative/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });
      const responseData: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(responseData) || responseData.success !== true || !Array.isArray(responseData.generatedAssets)) {
        const message = isRecord(responseData) && typeof responseData.message === "string"
          ? responseData.message
          : `Storyboard regeneration failed (HTTP ${response.status}).`;
        throw new Error(message);
      }

      const replacementAsset = (responseData.generatedAssets as GeneratedCreativeAsset[]).find((candidate) =>
        candidate.capabilityId === asset.capabilityId &&
        candidate.requirementId === asset.requirementId &&
        (asset.targetId ? candidate.targetId === asset.targetId : !candidate.targetId),
      );
      const replacementFrame = replacementAsset
        ? getStoryboardFrameMedia(replacementAsset, frameIndex)
        : undefined;
      if (!replacementFrame?.url || replacementFrame.isPlaceholder) {
        throw new Error(`The AI provider did not return a usable replacement for the ${STORYBOARD_FRAME_LABELS[frameIndex].toLowerCase()} frame.`);
      }

      const indexedFrames = new Map<number, GeneratedMedia>();
      const previousFrames = asset.motionSceneMedia ?? [];
      const previousIndexes = asset.motionSceneIndexes ??
        previousFrames.map((_, index) => index);
      previousIndexes.forEach((index, position) => {
        const frame = previousFrames[position];
        if (frame?.url && !frame.isPlaceholder) indexedFrames.set(index, frame);
      });
      indexedFrames.set(frameIndex, replacementFrame);
      const orderedFrames = [...indexedFrames.entries()]
        .sort(([left], [right]) => left - right);
      const usableOrderedFrames = orderedFrames
        .filter(([index, frame]) =>
          index >= 0 &&
          index < STORYBOARD_FRAME_LABELS.length &&
          Boolean(frame.url) &&
          !frame.isPlaceholder,
        );
      const firstFrame = indexedFrames.get(0) ?? usableOrderedFrames[0]?.[1];
      const updatedStoryboard: GeneratedCreativeAsset = {
        ...asset,
        ...(firstFrame ? { media: firstFrame } : {}),
        motionSceneMedia: orderedFrames.map(([, frame]) => frame),
        motionSceneIndexes: orderedFrames.map(([index]) => index),
        mediaRevisionId: crypto.randomUUID(),
        mediaGenerationError: undefined,
      };

      let updatedAsset = updatedStoryboard;
      if (usableOrderedFrames.length > 0) {
        setRenderingStoryboardAssetIds((current) =>
          current.includes(asset.id) ? current : [...current, asset.id],
        );
        try {
          const media = await renderMotionVideo({
            imageUrl: usableOrderedFrames[0][1].url,
            imageUrls: usableOrderedFrames.map(([, frame]) => frame.url),
            aspectRatio: toMotionVideoAspectRatio(usableOrderedFrames[0][1].aspectRatio),
            headline: "",
            callToAction: "",
            durationSeconds: videoDurationSeconds,
            showTextOverlay: false,
          });
          registerMotionObjectUrl(media.url);
          if (asset.media.type === "VIDEO") {
            revokeMotionObjectUrl(asset.media.url);
          }
          updatedAsset = {
            ...updatedStoryboard,
            media,
            mediaGenerationError: undefined,
            mediaRevisionId: crypto.randomUUID(),
          };
        } catch (renderError) {
          updatedAsset = {
            ...updatedStoryboard,
            mediaGenerationError: renderError instanceof Error
              ? `The storyboard frame was updated, but automatic video rebuilding failed: ${renderError.message.slice(0, 350)}`
              : "The storyboard frame was updated, but automatic video rebuilding failed. Retry the video render before approval.",
          };
        } finally {
          setRenderingStoryboardAssetIds((current) => current.filter((id) => id !== asset.id));
        }
      }

      setGeneratedAssets((current) => current.map((item) =>
        item.id === asset.id ? updatedAsset : item,
      ));
      setSavedGeneratedAssetIds((current) => current.filter((id) => id !== asset.id));
      setAssetSaveMessage(
        updatedAsset.media.type === "VIDEO"
          ? savedGeneratedAssetIds.includes(asset.id)
            ? `The ${STORYBOARD_FRAME_LABELS[frameIndex].toLowerCase()} frame was regenerated and the updated silent video was rebuilt. Other frames were preserved; approve and save this version to update the Asset Library draft.`
            : `The ${STORYBOARD_FRAME_LABELS[frameIndex].toLowerCase()} frame was regenerated and the updated silent video was rebuilt automatically.`
          : "The storyboard frame was regenerated, but automatic video rebuilding failed. Use Retry video render before approval.",
      );
    } catch (error) {
      setAssetSaveMessage(error instanceof Error ? error.message : "Unable to regenerate this storyboard frame.");
    } finally {
      setRegeneratingStoryboardFrameIds((current) => current.filter((id) => id !== lockId));
    }
  };

  const renderReviewedStoryboard = async (asset: GeneratedCreativeAsset) => {
    if (asset.mediaType !== "VIDEO" || renderingStoryboardAssetIds.includes(asset.id)) return;
    const frames = STORYBOARD_FRAME_LABELS.map((_, index) =>
      getStoryboardFrameMedia(asset, index),
    ).filter((frame): frame is GeneratedMedia =>
      Boolean(frame?.url) && !frame.isPlaceholder,
    );
    if (frames.length === 0) {
      setAssetSaveMessage("Generate at least one usable storyboard frame before rendering the video.");
      return;
    }

    setRenderingStoryboardAssetIds((current) => [...current, asset.id]);
    setAssetSaveMessage("");
    try {
      const media = await renderMotionVideo({
        imageUrl: frames[0].url,
        imageUrls: frames.map((frame) => frame.url),
        aspectRatio: toMotionVideoAspectRatio(frames[0].aspectRatio),
        headline: "",
        callToAction: "",
        durationSeconds: videoDurationSeconds,
        showTextOverlay: false,
      });
      registerMotionObjectUrl(media.url);
      if (asset.media.type === "VIDEO") {
        revokeMotionObjectUrl(asset.media.url);
      }
      setGeneratedAssets((current) => current.map((item) =>
        item.id === asset.id
          ? { ...item, media, mediaGenerationError: undefined, mediaRevisionId: crypto.randomUUID() }
          : item,
      ));
      setSavedGeneratedAssetIds((current) => current.filter((id) => id !== asset.id));
      setAssetSaveMessage(
        frames.length < STORYBOARD_FRAME_LABELS.length
          ? `Rendered silent ${media.mimeType} video from ${frames.length} available storyboard frame(s). Preview it before approving and saving.`
          : `The reviewed storyboard rendered as silent ${media.mimeType}. Preview it before approving and saving this new version to your Asset Library.`,
      );
    } catch (error) {
      setAssetSaveMessage(error instanceof Error ? error.message : "The reviewed storyboard could not be rendered.");
    } finally {
      setRenderingStoryboardAssetIds((current) => current.filter((id) => id !== asset.id));
    }
  };                                                
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      setLoadingConnections(false);
      setConnectionError("Please sign in to use AI Creative Studio.");
      setConnections({
        googleAds: DEFAULT_CONNECTION,
        metaAds: DEFAULT_CONNECTION,
      });
      setSelectedPlatforms([]);
      return;
    }

    let cancelled = false;

    const loadConnections = async () => {
      try {
        setLoadingConnections(true);
        setConnectionError("");

        const token = await getToken();
        if (!token) throw new Error("Unable to get authentication token.");

        const response = await fetch(`${API_BASE_URL}/api/connections/me`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        const data = (await response.json().catch(() => null)) as
          | ConnectionResponse
          | null;

        if (!response.ok) {
          throw new Error(data?.message || "Failed to load connected providers.");
        }

        if (cancelled) return;

        const google = normalizeConnection(data?.providers?.googleAds);
        const meta = normalizeConnection(data?.providers?.metaAds);

        setConnections({ googleAds: google, metaAds: meta });

        const available: ProviderName[] = [];
        if (google.connected && google.selectedAccountId) available.push("googleAds");
        if (meta.connected && meta.selectedAccountId) available.push("metaAds");
        setSelectedPlatforms(available);
      } catch (error) {
        if (!cancelled) {
          setConnectionError(
            error instanceof Error ? error.message : "Unable to load provider connections.",
          );
        }
      } finally {
        if (!cancelled) setLoadingConnections(false);
      }
    };

    void loadConnections();
    return () => {
      cancelled = true;
    };
  }, [getToken, isLoaded, isSignedIn]);

  /* ------------------------------------------------------------------------ */
  /* Load the authenticated business profile and saved Template Finder brief  */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setSavedBusinessContextNotice("Sign in to load your saved business details.");
      return;
    }
    if (businessContextHydratedRef.current) return;

    let cancelled = false;
    const loadSavedBusinessContext = async () => {
      const profileRequest = fetch("/api/onboarding/business-profile", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then(async (response) => {
        const payload = await response.json().catch(() => null) as SavedBusinessProfileResponse | null;
        if (!response.ok || !payload) {
          throw new Error(payload?.message || "Unable to load your saved business profile.");
        }
        return payload.profile ?? null;
      });

      const templateContextRequest = fetch("/api/campaign-templates/context", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }).then(async (response) => {
        const payload = await response.json().catch(() => null) as SavedTemplateFinderContextResponse | null;
        if (!response.ok || !payload?.success) {
          throw new Error(payload?.message || "Unable to load saved campaign context.");
        }
        return payload.context ?? null;
      });

      const [profileResult, templateContextResult] = await Promise.allSettled([
        profileRequest,
        templateContextRequest,
      ]);
      if (cancelled) return;

      const profile = profileResult.status === "fulfilled" ? profileResult.value : null;
      const templateContext = templateContextResult.status === "fulfilled"
        ? templateContextResult.value
        : null;

      if (!profile && !templateContext) {
        const messages = [
          profileResult.status === "rejected" && profileResult.reason instanceof Error
            ? profileResult.reason.message
            : "",
          templateContextResult.status === "rejected" && templateContextResult.reason instanceof Error
            ? templateContextResult.reason.message
            : "",
        ].filter(Boolean);
        setSavedBusinessContextNotice(
          messages.length
            ? "Saved business details could not be loaded. You can still fill the fields manually."
            : "No saved business details found yet. Add the business facts below before generating.",
        );
        businessContextHydratedRef.current = true;
        return;
      }

      const personalization = templateContext?.personalization;
      const values: Record<string, string> = {
        businessName: templateContext?.businessName || profile?.businessName || "",
        productHint: personalization?.productOrService || profile?.marketingContext?.productOrService || "",
        websiteUrl: templateContext?.websiteUrl || profile?.websiteUrl || "",
        businessDescription: templateContext?.businessDescription || profile?.description || "",
        targetAudience: personalization?.targetCustomer || profile?.marketingContext?.targetCustomer || "",
        differentiator: personalization?.differentiator || profile?.marketingContext?.differentiator || "",
        customerWorkflow: personalization?.workflow || profile?.marketingContext?.workflow || "",
        offerDetails: personalization?.offer || "",
        industry: profile?.industry?.label || profile?.industry?.code || "",
        businessModel: profile?.businessModel || "",
      };
      const setters: Record<string, (value: string) => void> = {
        businessName: setBusinessName,
        productHint: setProductHint,
        websiteUrl: setWebsiteUrl,
        businessDescription: setBusinessDescription,
        targetAudience: setTargetAudience,
        differentiator: setDifferentiator,
        customerWorkflow: setCustomerWorkflow,
        offerDetails: setOfferDetails,
        industry: setIndustry,
        businessModel: setBusinessModel,
      };
      for (const [field, value] of Object.entries(values)) {
        if (value.trim() && !manualBusinessContextEditsRef.current.has(field)) {
          setters[field]?.(value);
        }
      }
      const areas = Array.isArray(profile?.serviceAreas)
        ? profile.serviceAreas.map((area) => area.trim()).filter(Boolean).slice(0, 8)
        : [];
      if (areas.length && !manualBusinessContextEditsRef.current.has("serviceAreas")) setServiceAreas(areas);
      setSavedBusinessContextNotice(
        "Saved business profile and campaign details are included in the AI brief. Review or edit them before generating.",
      );
      businessContextHydratedRef.current = true;
    };

    void loadSavedBusinessContext().catch(() => {
      if (!cancelled) {
        businessContextHydratedRef.current = true;
        setSavedBusinessContextNotice("Saved business details could not be loaded. You can still fill the fields manually.");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn]);

  /* ------------------------------------------------------------------------ */
  /* Provider selection                                                       */
  /* ------------------------------------------------------------------------ */

  const togglePlatform = (provider: ProviderName) => {
    if (!connections[provider].connected || !connections[provider].selectedAccountId) {
      return;
    }

    setSelectedPlatforms((current) =>
      current.includes(provider)
        ? current.filter((item) => item !== provider)
        : [...current, provider],
    );
  };

  /* ------------------------------------------------------------------------ */
  /* Website-grounded business context                                        */
  /* ------------------------------------------------------------------------ */

  const analyzeBusinessWebsite = async () => {
    setWebsiteResearchError("");
    setWebsiteResearch(null);
    setBrokenWebsiteImageUrls([]);
    setSelectedReferenceImageUrls([]);
    setUseDiscoveredBrandColors(false);

    if (!isLoaded || !isSignedIn) {
      setWebsiteResearchError("Please sign in before analyzing a website.");
      return;
    }
    if (!websiteUrl.trim() || !isValidHttpUrl(websiteUrl)) {
      setWebsiteResearchError("Enter a valid HTTP or HTTPS website URL first.");
      return;
    }

    try {
      setWebsiteResearchLoading(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to get authentication token.");
      const response = await fetch(`${API_BASE_URL}/api/ai-creative/website-context`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ websiteUrl: websiteUrl.trim() }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null) as WebsiteContextResponse | null;
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || `Website analysis failed (HTTP ${response.status}).`);
      }
      const defaultReferenceImageUrls = selectDefaultWebsiteReferenceImages(
        payload.imageCandidates,
        productHint,
        payload.suggestedProductOrService,
      );
      setWebsiteResearch(payload);
      setSelectedReferenceImageUrls(defaultReferenceImageUrls);
      if (
        !creativePromptManuallyEditedRef.current ||
        !creativePrompt.trim() ||
        creativePrompt.trim() === websiteGeneratedCreativePromptRef.current
      ) {
        const generatedBrief = buildWebsiteCreativeBrief({
          research: payload,
          businessName,
          websiteUrl: websiteUrl.trim(),
          productHint,
          businessDescription,
          industry,
          targetAudience,
          differentiator,
          campaignObjective,
          creativeStyle,
          creativeKind,
          offerDetails,
          keyMessage,
          selectedWebsiteImageCount: defaultReferenceImageUrls.length,
        });
        setCreativePrompt(generatedBrief);
        websiteGeneratedCreativePromptRef.current = generatedBrief;
        creativePromptManuallyEditedRef.current = false;
      }
    } catch (error) {
      setWebsiteResearchError(error instanceof Error ? error.message : "Website analysis failed.");
    } finally {
      setWebsiteResearchLoading(false);
    }
  };

  const applyWebsiteFindings = () => {
    if (!websiteResearch) return;
    if (!productHint.trim() && websiteResearch.suggestedProductOrService) {
      setProductHint(websiteResearch.suggestedProductOrService.slice(0, 300));
    }
    if (!businessDescription.trim() && websiteResearch.siteDescription) {
      setBusinessDescription(websiteResearch.siteDescription.slice(0, 800));
    }
  };

  const generateCreativeVariations = async () => {
    if (generationLockRef.current) return;
    const prompt = creativePrompt.trim();

    setGenerationError("");
    setGenerationNotice("");

    if (prompt.length < 8) {
      setGenerationError("Enter a creative brief with at least 8 characters.");
      return;
    }

    if (prompt.length > 2000) {
      setGenerationError("The creative brief must not exceed 2000 characters.");
      return;
    }

    if (!isLoaded || !isSignedIn) {
      setGenerationError("Please sign in before generating creatives.");
      return;
    }

    if (!mediaOnly && selectedPlatforms.length === 0) {
      setGenerationError("Connect and select at least one advertising platform.");
      return;
    }

    if (websiteUrl.trim() && !isValidHttpUrl(websiteUrl)) {
      setGenerationError("Enter a valid HTTP or HTTPS website URL.");
      return;
    }

    if ((!mediaOnly || (creativeKind === "VIDEO" && selectedPlatforms.length > 0)) && !creativeCapabilityRegistry) {
      setGenerationError(
        creativeCapabilityRegistryError ||
          "Creative format requirements are not available yet. Refresh the page and retry.",
      );
      return;
    }

    if (!mediaOnly && selectedPlatforms.includes("googleAds")) {
      if (["APP", "SHOPPING", "HOTEL"].includes(googleCampaignType)) {
        const capId =
          googleCampaignType === "APP"
            ? "google-app"
            : googleCampaignType === "SHOPPING"
              ? "google-shopping-product-feed"
              : "google-hotel";
        const cap = creativeCapabilityRegistry?.capabilities.find((item) => item.id === capId);
        setGenerationError(
          `${cap?.label ?? `Google ${googleCampaignType}`} is ${cap?.status.replace(/_/g, " ").toLowerCase() ?? "not enabled"} and is not enabled for AI generation in this release.${cap?.requiredResources.length ? ` Requires: ${cap.requiredResources.join(", ")}.` : ""}`,
        );
        return;
      }
      if (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "PRODUCT_FEED") {
        setGenerationError(
          "Google Demand Gen Product Feed requires a linked Merchant Center product feed and is not enabled for AI generation in this release.",
        );
        return;
      }
      if (
        creativeKind === "VIDEO" &&
        googleCampaignType !== "PERFORMANCE_MAX" &&
        !(googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "VIDEO_RESPONSIVE")
      ) {
        setGenerationError(
          "In Video mode, Google Ads AI Studio supports Performance Max and Demand Gen (Video Responsive) only. Switch Google campaign type or change Generation mode to Image / Copy.",
        );
        return;
      }
    }

    if (
      mediaOnly &&
      creativeKind === "VIDEO" &&
      selectedPlatforms.includes("googleAds") &&
      !(
        googleCampaignType === "PERFORMANCE_MAX" ||
        (googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "VIDEO_RESPONSIVE")
      )
    ) {
      setGenerationError(
        `The selected Google Ads campaign type (${googleCampaignType}) does not support video-only generation. Choose Performance Max or Demand Gen (Video Responsive), or deselect Google Ads to generate a Meta video only.`,
      );
      return;
    }

    const generationFingerprint = JSON.stringify({
      prompt,
      creativeKind,
      creativeStyle,
      creativeAspectRatio,
      googleCreativeAspectRatio,
      googleCampaignType,
      googleDemandGenFormat,
      campaignObjective,
      selectedPlatforms,
      numberOfVariations,
      copyOptionCount,
      videoDurationSeconds,
      textOnly,
      mediaOnly,
      metaCreativeFormat,
      metaCarouselCardCount,
      demandGenCarouselCardCount,
      demandGenCarouselAspectRatio,
      generatePmaxLogoConcepts,
      businessName: businessName.trim(),
      productHint: productHint.trim(),
      websiteUrl: websiteUrl.trim(),
      businessDescription: businessDescription.trim(),
      industry: industry.trim(),
      businessModel: businessModel.trim(),
      targetAudience: targetAudience.trim(),
      differentiator: differentiator.trim(),
      customerWorkflow: customerWorkflow.trim(),
      offerDetails: offerDetails.trim(),
      keyMessage: keyMessage.trim(),
      serviceAreas,
      selectedReferenceImageUrls,
      selectedReferenceAssetIds,
      useDiscoveredBrandColors,
      brandColors: useDiscoveredBrandColors ? websiteResearch?.brandColors ?? [] : [],
    });
    if (
      lastGenerationFingerprintRef.current === generationFingerprint &&
      (creativeVariations.length > 0 || generatedAssets.length > 0 || generatedCapabilityCopies.length > 0)
    ) {
      setGenerationNotice("These exact inputs already have a saved generation. Use Regenerate on an asset to request a new version, or change the brief/settings to generate a different set.");
      return;
    }

    generationLockRef.current = true;
    revokeAllMotionObjectUrls();
    setCreativeVariations([]);
    setSelectedCreativeId(null);
    setGeneratedAssets([]);
    setGeneratedCapabilityCopies([]);
    setBrandIdentity(null);
    setAssetErrors([]);
    setAssetSaveMessage("");
    setSavedVariationIds([]);
    setSavedVariationMediaIds([]);
    setSavedVariationCopyIds([]);
    setSavedVariationExtensionIds([]);
    setSavedCapabilityExtensionIds([]);
    setSavedCapabilityCopyIds([]);
    setSavedGeneratedAssetIds([]);

    try {
      setIsGenerating(true);
      const token = await getToken();
      if (!token) throw new Error("Unable to get authentication token.");

      // Build requests from the backend capability registry. Unsupported
      // formats deliberately stay on the legacy generation path; do not invent
      // a capability ID that the backend has not registered.
      const creativeTargets: Array<{
        capabilityId: string;
        platform: ProviderName;
        campaignType: string;
        adFormat: string;
      }> = [];
      const assetRequests: Array<{
        capabilityId: string;
        requirementId: string;
        requestedCount: number;
        mediaType: "IMAGE" | "VIDEO";
        aspectRatio: CreativeAspectRatio;
      }> = [];
      const resolveGenerationCapability = (capabilityId: string) => {
        const capability = creativeCapabilityRegistry?.capabilities.find((item) => item.id === capabilityId);
        if (!capability || !capability.generationEnabled) {
          throw new Error(`The selected format (${capabilityId}) is not enabled for AI generation in this release.`);
        }
        return capability;
      };
      const addTarget = (capabilityId: string) => {
        const capability = resolveGenerationCapability(capabilityId);
        creativeTargets.push({
          capabilityId,
          platform: capability.provider,
          campaignType: capability.campaignType,
          adFormat: capability.adFormat,
        });
      };
      const addImageRequest = (
        capabilityId: string,
        requirementId: string,
        requestedCount: number,
        aspectRatio: CreativeAspectRatio,
      ) => {
        const capability = resolveGenerationCapability(capabilityId);
        const requirement = capability.assetRequirements[requirementId];
        if (!requirement || (requirement.mediaType ?? "IMAGE") !== "IMAGE") {
          throw new Error(`The selected format does not declare an image requirement for ${requirementId}.`);
        }
        if (!requirement.allowedAspectRatios.includes(aspectRatio)) {
          throw new Error(`The ${requirementId} asset does not support the ${aspectRatio} aspect ratio.`);
        }
        if (requestedCount < requirement.minCount || requestedCount > requirement.maxCount) {
          throw new Error(`${requirementId} requires between ${requirement.minCount} and ${requirement.maxCount} image asset(s).`);
        }
        assetRequests.push({ capabilityId, requirementId, requestedCount, mediaType: "IMAGE", aspectRatio });
      };
      const addVideoRequest = (
        capabilityId: string,
        requirementId: string,
        aspectRatio: CreativeAspectRatio,
      ) => {
        const capability = resolveGenerationCapability(capabilityId);
        const requirement = capability.assetRequirements[requirementId];
        if (!requirement || requirement.mediaType !== "VIDEO") {
          throw new Error(`The selected format does not declare a motion-video requirement for ${requirementId}.`);
        }
        if (!requirement.allowedAspectRatios.includes(aspectRatio)) {
          throw new Error(`The ${requirementId} video does not support the ${aspectRatio} aspect ratio.`);
        }
        assetRequests.push({ capabilityId, requirementId, requestedCount: 1, mediaType: "VIDEO", aspectRatio });
      };

      if (creativeKind === "VIDEO" && selectedPlatforms.includes("googleAds")) {
        if (googleCampaignType === "PERFORMANCE_MAX") {
          const capabilityId = "google-performance-max-video-assets";
          addTarget(capabilityId);
          addVideoRequest(capabilityId, "google-pmax-horizontal-video", "16:9");
          addVideoRequest(capabilityId, "google-pmax-square-video", "1:1");
          addVideoRequest(capabilityId, "google-pmax-vertical-video", "9:16");
        } else if (
          googleCampaignType === "DEMAND_GEN" &&
          googleDemandGenFormat === "VIDEO_RESPONSIVE"
        ) {
          const capabilityId = "google-demand-gen-video-responsive";
          addTarget(capabilityId);
          addVideoRequest(capabilityId, "google-demand-gen-horizontal-video", "16:9");
          addVideoRequest(capabilityId, "google-demand-gen-square-video", "1:1");
          addVideoRequest(capabilityId, "google-demand-gen-vertical-video", "4:5");
          addVideoRequest(capabilityId, "google-demand-gen-vertical-shorts-video", "9:16");
        }
      }

      if (!mediaOnly && creativeKind === "IMAGE" && selectedPlatforms.includes("googleAds")) {
        if (googleCampaignType === "SEARCH") {
          addTarget("google-search-responsive-search");
        } else if (googleCampaignType === "DISPLAY") {
          const capabilityId = "google-display-responsive-display";
          addTarget(capabilityId);
          if (!textOnly) {
            addImageRequest(capabilityId, "google-display-landscape-images", 1, "1.91:1");
            addImageRequest(capabilityId, "google-display-square-images", 1, "1:1");
          }
        } else if (googleCampaignType === "PERFORMANCE_MAX") {
          const capabilityId = "google-performance-max-asset-group";
          addTarget(capabilityId);
          if (!textOnly) {
            addImageRequest(capabilityId, "google-pmax-landscape-images", 1, "1.91:1");
            addImageRequest(capabilityId, "google-pmax-square-images", 1, "1:1");
            addImageRequest(capabilityId, "google-pmax-portrait-images", 1, "4:5");
            // Optional logo concepts are requested only after explicit opt-in.
            if (generatePmaxLogoConcepts && businessName.trim()) {
              addImageRequest(capabilityId, "google-pmax-square-logo", 1, "1:1");
              addImageRequest(capabilityId, "google-pmax-landscape-logo", 1, "4:1");
            }
          }
        } else if (googleCampaignType === "DEMAND_GEN") {
          if (googleDemandGenFormat === "MULTI_ASSET") {
            const capabilityId = "google-demand-gen-single-image";
            addTarget(capabilityId);
            if (!textOnly) {
              addImageRequest(capabilityId, "google-demand-gen-landscape-images", 1, "1.91:1");
              addImageRequest(capabilityId, "google-demand-gen-square-images", 1, "1:1");
              addImageRequest(capabilityId, "google-demand-gen-portrait-images", 1, "4:5");
            }
          } else if (googleDemandGenFormat === "CAROUSEL") {
            const capabilityId = "google-demand-gen-carousel";
            addTarget(capabilityId);
            if (!textOnly) {
              addImageRequest(
                capabilityId,
                "google-demand-gen-carousel-card-images",
                demandGenCarouselCardCount,
                demandGenCarouselAspectRatio,
              );
            }
          }
        }
      }

      if (
        creativeKind === "VIDEO" &&
        selectedPlatforms.includes("metaAds")
      ) {
        const capabilityId = "meta-single-video";
        addTarget(capabilityId);
        const allowedVideoRatios: CreativeAspectRatio[] = ["1:1", "4:5", "9:16", "16:9"];
        const videoRatio = allowedVideoRatios.includes(creativeAspectRatio)
          ? creativeAspectRatio
          : "9:16";
        addVideoRequest(capabilityId, "meta-single-video-asset", videoRatio);
      }

      // Standalone Meta generation routes Single Image and Carousel through
      // the same backend allowlist used by campaign-aware creative assets.
      if (!mediaOnly && creativeKind === "IMAGE" && selectedPlatforms.includes("metaAds")) {
        const isCarousel = metaCreativeFormat === "CAROUSEL";
        const capabilityId = isCarousel ? "meta-carousel" : "meta-single-image";
        addTarget(capabilityId);
        if (!textOnly) {
          const allowedMetaRatios: CreativeAspectRatio[] = isCarousel
            ? ["1:1", "4:5"]
            : ["1:1", "4:5", "1.91:1", "9:16"];
          const metaRatio = allowedMetaRatios.includes(creativeAspectRatio)
            ? creativeAspectRatio
            : "1:1";
          addImageRequest(
            capabilityId,
            isCarousel ? "meta-carousel-card-images" : "meta-single-primary-image",
            isCarousel ? metaCarouselCardCount : 1,
            metaRatio,
          );
        }
      }

      // Search, Shopping and Hotel do not need a Google display image in the
      // legacy path. Campaign-aware formats use explicit requirement images.
      const googleNeedsVisual =
        selectedPlatforms.includes("googleAds") &&
        !["SEARCH", "SHOPPING", "HOTEL"].includes(googleCampaignType) &&
        !(googleCampaignType === "DEMAND_GEN" && ["VIDEO_RESPONSIVE", "PRODUCT_FEED"].includes(googleDemandGenFormat));

      const requestBody = {
        prompt,
        creativeKind,
        includeGoogleExtensions: !mediaOnly,
        mediaOnly,
        creativeStyle,
        aspectRatio: creativeAspectRatio,
        googleAspectRatio: googleNeedsVisual ? googleCreativeAspectRatio : creativeAspectRatio,
        campaignType: selectedPlatforms.includes("googleAds") ? googleCampaignType : undefined,
        campaignObjective: campaignObjective || undefined,
        demandGenFormat: googleDemandGenFormat,
        platforms: selectedPlatforms,
        numberOfVariations,
        copyOptionCount: mediaOnly ? undefined : copyOptionCount,
        textOnly,
        brandContext: {
          businessName: businessName.trim() || undefined,
          productHint: productHint.trim() || undefined,
          websiteUrl: normalizeSafeHttpUrl(websiteUrl),
          businessDescription: businessDescription.trim() || undefined,
          industry: industry.trim() || undefined,
          businessModel: businessModel.trim() || undefined,
          targetCustomer: targetAudience.trim() || undefined,
          differentiator: differentiator.trim() || undefined,
          workflow: customerWorkflow.trim() || undefined,
          offer: offerDetails.trim() || undefined,
          keyMessage: keyMessage.trim() || undefined,
          serviceAreas: serviceAreas.length ? serviceAreas : undefined,
          referenceImageUrls: selectedReferenceImageUrls.length ? selectedReferenceImageUrls : undefined,
          referenceAssetIds: selectedReferenceAssetIds.length ? selectedReferenceAssetIds : undefined,
          brandColors: useDiscoveredBrandColors && websiteResearch?.brandColors.length
            ? websiteResearch.brandColors.slice(0, 6)
            : undefined,
        },
        creativeTargets,
        assetRequests,
      };
      lastCampaignGenerationRequestRef.current = requestBody as unknown as Record<string, unknown>;

      const response = await fetch(`${API_BASE_URL}/api/ai-creative/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });

      const responseData: unknown = await response.json().catch(() => null);

      if (!isRecord(responseData)) {
        throw new Error(`AI generation returned an invalid response (HTTP ${response.status}).`);
      }

      if (!response.ok || responseData.success !== true) {
        throw new Error(
          typeof responseData.message === "string"
            ? responseData.message
            : `AI generation failed (HTTP ${response.status}).`,
        );
      }

      const data = responseData as unknown as GenerateCreativeResponse;

      const validVariations = Array.isArray(data.variations)
        ? data.variations.filter(
            (item) =>
              item &&
              typeof item.id === "string" &&
              typeof item.name === "string" &&
              typeof item.headline === "string" &&
              typeof item.primaryText === "string" &&
              typeof item.url === "string",
          )
        : [];
      const validAssets = Array.isArray(data.generatedAssets)
        ? data.generatedAssets.filter(
            (item) =>
              item &&
              typeof item.id === "string" &&
              typeof item.capabilityId === "string" &&
              typeof item.requirementId === "string" &&
              item.media &&
              typeof item.media.url === "string",
          )
        : [];

      // Prepare campaign video assets as immediately reviewable videos:
      // keep the still storyboard for frame-level edits, but render the silent
      // motion file automatically before presenting the approval controls.
      const readyAssets: GeneratedCreativeAsset[] = validAssets.map((asset) => {
        if (asset.mediaType !== "VIDEO") return asset;
        const frames = STORYBOARD_FRAME_LABELS.map((_, index) =>
          getStoryboardFrameMedia(asset, index),
        ).filter((frame): frame is GeneratedMedia =>
          Boolean(frame?.url) && !frame.isPlaceholder,
        );
        const firstFrame = getStoryboardFrameMedia(asset, 0) ?? frames[0];
        return {
          ...asset,
          ...(firstFrame ? { media: firstFrame } : {}),
          ...(frames.length < STORYBOARD_FRAME_LABELS.length
            ? {
                mediaGenerationError: asset.mediaGenerationError ||
                  `Generated ${frames.length} of 3 storyboard frames. Regenerate the missing frame(s) before rendering.`,
              }
            : {}),
        };
      });
      setGenerationNotice(
        "Storyboard frames are ready. Automatically assembling the silent video previews…",
      );
      const readyCampaignAssets: GeneratedCreativeAsset[] = [];
      for (const asset of readyAssets) {
        if (asset.mediaType !== "VIDEO") {
          readyCampaignAssets.push(asset);
          continue;
        }
        const frames = STORYBOARD_FRAME_LABELS.map((_, index) =>
          getStoryboardFrameMedia(asset, index),
        ).filter((frame): frame is GeneratedMedia =>
          Boolean(frame?.url) && !frame.isPlaceholder,
        );
        if (frames.length === 0) {
          readyCampaignAssets.push({
            ...asset,
            mediaGenerationError:
              asset.mediaGenerationError || "No usable storyboard frame was generated, so the video could not be assembled.",
          });
          continue;
        }

        try {
          // Render videos sequentially so multi-ratio formats do not launch
          // several memory-intensive MediaRecorder/Canvas sessions at once.
          const media = await renderMotionVideo({
            imageUrl: frames[0].url,
            imageUrls: frames.map((frame) => frame.url),
            aspectRatio: toMotionVideoAspectRatio(frames[0].aspectRatio),
            headline: "",
            callToAction: "",
            durationSeconds: videoDurationSeconds,
            showTextOverlay: false,
          });
          registerMotionObjectUrl(media.url);
          readyCampaignAssets.push({
            ...asset,
            media,
            mediaGenerationError: undefined,
            mediaRevisionId: crypto.randomUUID(),
          });
        } catch (error) {
          readyCampaignAssets.push({
            ...asset,
            mediaGenerationError: error instanceof Error
              ? `Automatic video rendering failed: ${error.message.slice(0, 400)}`
              : "Automatic video rendering failed. Retry the render before approval.",
          });
        }
      }

      const validCapabilityCopies = Array.isArray(data.generatedCapabilityCopies)
        ? data.generatedCapabilityCopies.filter(
            (item) =>
              item &&
              typeof item.capabilityId === "string" &&
              typeof item.platform === "string" &&
              Array.isArray(item.texts),
          )
        : [];

      if (!validVariations.length && !validAssets.length && !validCapabilityCopies.length) {
        throw new Error("AI generation completed without creative copy, variations, or campaign assets.");
      }

      let readyVariations = validVariations;
      if (creativeKind === "VIDEO") {
        setGenerationNotice("Campaign-matched storyboard frames ready. Assembling the multi-scene video preview in your browser...");
        readyVariations = await Promise.all(validVariations.map(async (variation) => {
          const hasUsableStoryboard = (variation.motionSceneMedia ?? [])
            .some((scene) => Boolean(scene?.url) && !scene.isPlaceholder);
          const hasUsableLegacySource = Boolean(
            variation.motionSourceMedia?.url && !variation.motionSourceMedia.isPlaceholder,
          );
          if (!hasUsableStoryboard && !hasUsableLegacySource) {
            return variation;
          }
          try {
            const rendered = await renderVariationMotionVideo(
              variation,
              videoDurationSeconds,
            );
            registerMotionObjectUrl(rendered.media?.url);
            return rendered;
          } catch (error) {
            return {
              ...variation,
              mediaGenerationError: {
                provider: "motion-video-builder",
                code: "MOTION_VIDEO_RENDER_FAILED",
                message: error instanceof Error ? error.message.slice(0, 450) : "Motion-video rendering failed.",
              },
            };
          }
        }));
      }

      setCreativeVariations(readyVariations);
      setSelectedCreativeId(readyVariations[0]?.id ?? null);
      setGeneratedAssets(readyCampaignAssets);
      setGeneratedCapabilityCopies(validCapabilityCopies);
      setBrandIdentity(data.brandIdentity ?? null);
      setAssetErrors(Array.isArray(data.assetErrors) ? data.assetErrors : []);
      lastGenerationFingerprintRef.current = generationFingerprint;
      setGenerationMeta({
        generationId: data.generationId,
        model: data.model,
        imageProvider: data.imageProvider,
        generatedAt: data.generatedAt,
        requestedCount: data.requestedCount ?? numberOfVariations,
        generatedCount: data.generatedCount ?? readyVariations.length,
        failedCount: data.failedCount ?? 0,
        failedMediaCount: (data.failedMediaCount ?? 0) +
          readyVariations.filter((item) => item.kind === "VIDEO" && item.media?.type !== "VIDEO").length +
          readyCampaignAssets.filter((item) => item.mediaType === "VIDEO" && item.media.type !== "VIDEO").length,
      });

      const baseNotice = data.message ||
        `Generated ${readyVariations.length} variation(s), ${readyCampaignAssets.length} media asset(s), and copy for ${validCapabilityCopies.length} campaign format(s).`;
      const videoReferenceNotice = creativeKind === "VIDEO" &&
        selectedReferenceImageUrls.length + selectedReferenceAssetIds.length === 0
        ? " No real website image was selected, so product appearance is an AI interpretation of the written brief."
        : "";
      const renderedVideoMedia = [
        ...readyVariations.map((variation) => variation.media).filter((media) => media?.type === "VIDEO"),
        ...readyCampaignAssets
          .filter((asset) => asset.mediaType === "VIDEO" && asset.media.type === "VIDEO")
          .map((asset) => asset.media),
      ];
      const nonMp4VideoCount = renderedVideoMedia.filter(
        (media) => media.mimeType.toLowerCase() !== "video/mp4",
      ).length;
      const videoFormatNotice = nonMp4VideoCount > 0
        ? ` ${nonMp4VideoCount} video(s) were rendered in a non-MP4 format by this browser; preview is available, but convert them to MP4 before uploading to Meta or Google Ads.`
        : "";
      if (mediaOnly) {
        const campaignVideoCount = readyCampaignAssets.filter((asset) =>
          asset.mediaType === "VIDEO" && asset.media.type === "VIDEO",
        ).length;
        const failedCampaignVideoCount = readyCampaignAssets.filter((asset) =>
          asset.mediaType === "VIDEO" && asset.media.type !== "VIDEO",
        ).length;
        const readyStandaloneVideoCount = readyVariations.filter((variation) => variation.media?.type === "VIDEO").length;
        setGenerationNotice(creativeKind === "VIDEO"
          ? campaignVideoCount
            ? `Automatically rendered ${campaignVideoCount} silent campaign video(s) without ad copy. Preview each video, then approve & save it to attach the rendered file to your Asset Library record.${failedCampaignVideoCount ? ` ${failedCampaignVideoCount} video(s) could not be rendered automatically; use Retry video render on those items.` : ""}${videoReferenceNotice}${videoFormatNotice}`
            : failedCampaignVideoCount
              ? `${failedCampaignVideoCount} campaign video storyboard(s) are ready, but automatic rendering failed. Retry the render before approving and saving.${videoReferenceNotice}`
              : `Generated ${readyStandaloneVideoCount} silent motion-video asset(s) without ad copy.${videoReferenceNotice}${videoFormatNotice}`
          : "Generated " + readyVariations.length + " image asset(s) without ad copy.");
      } else if (creativeKind === "VIDEO") {
        const readyVideoCount = readyVariations.filter((item) => item.media?.type === "VIDEO").length + readyCampaignAssets.filter((item) => item.mediaType === "VIDEO" && item.media.type === "VIDEO").length;
        setGenerationNotice(
          readyVideoCount
            ? `${baseNotice}${videoReferenceNotice}${videoFormatNotice} Automatically assembled ${readyVideoCount} silent multi-scene motion video(s) locally from campaign-matched storyboard frames; no text-to-video API was used. Preview them, then approve & save the video files to your Asset Library.`
            : `${baseNotice}${videoReferenceNotice}${videoFormatNotice} The copy is ready, but no video finished rendering. Review the storyboard frames and retry.`,
        );
      } else {
        setGenerationNotice(baseNotice);
      }

      if (data.errors?.length) {
        setGenerationError(
          data.errors
            .map((item) =>
              item.variationIndex
                ? `Variation ${item.variationIndex}: ${item.message}`
                : item.message,
            )
            .join("\n"),
        );
      }
    } catch (error) {
      setGenerationError(
        error instanceof Error ? error.message : "AI creative generation failed.",
      );
    } finally {
      generationLockRef.current = false;
      setIsGenerating(false);
    }
  };


  const retryMotionVideo = async (variation: CreativeVariation) => {
    if (renderingMotionIds.includes(variation.id)) return;
    setRenderingMotionIds((current) => [...current, variation.id]);
    try {
      const updated = await renderVariationMotionVideo(
        variation,
        videoDurationSeconds,
      );
      registerMotionObjectUrl(updated.media?.url);
      if (variation.media?.type === "VIDEO") {
        revokeMotionObjectUrl(variation.media.url);
      }
      setCreativeVariations((current) => current.map((item) => item.id === variation.id ? updated : item));
      setGenerationNotice("Multi-scene silent motion video rendered. Preview and save it to your Asset Library.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Motion-video rendering failed.";
      setCreativeVariations((current) => current.map((item) => item.id === variation.id
        ? { ...item, mediaGenerationError: { provider: "motion-video-builder", code: "MOTION_VIDEO_RENDER_FAILED", message: message.slice(0, 450) } }
        : item));
    } finally {
      setRenderingMotionIds((current) => current.filter((id) => id !== variation.id));
    }
  };
  const updateSelectedVariation = (updates: Partial<CreativeVariation>) => {
    if (!selectedCreativeId) return;
    setCreativeVariations((current) =>
      current.map((variation) =>
        variation.id === selectedCreativeId
          ? { ...variation, ...updates }
          : variation,
      ),
    );
  };

  const updateSelectedGooglePack = (updates: Partial<GoogleCreativePack>) => {
    if (!selectedVariation?.googlePack) return;
    updateSelectedVariation({
      googlePack: { ...selectedVariation.googlePack, ...updates },
    });
  };

  const updateSelectedGooglePackText = (
    field: "headlines" | "longHeadlines" | "descriptions",
    index: number,
    value: string,
  ) => {
    const pack = selectedVariation?.googlePack;
    if (!pack) return;
    const next = [...pack[field]];
    next[index] = value;
    updateSelectedGooglePack({ [field]: next });
  };

  const updateSelectedMetaPack = (updates: Partial<MetaCreativePack>) => {
    if (!selectedVariation?.metaPack) return;
    updateSelectedVariation({
      metaPack: { ...selectedVariation.metaPack, ...updates },
    });
  };

  const updateSelectedMetaPackText = (
    field: "primaryTexts" | "headlines" | "descriptions",
    index: number,
    value: string,
  ) => {
    const pack = selectedVariation?.metaPack;
    if (!pack) return;
    const next = [...pack[field]];
    next[index] = value;
    updateSelectedMetaPack({ [field]: next });
  };

  const updateSelectedGoogleCallout = (index: number, text: string) => {
    const extensions = selectedVariation?.googleExtensions ?? [];
    updateSelectedVariation({
      googleExtensions: extensions.map((extension, extensionIndex) =>
        extensionIndex === index ? { ...extension, text } : extension,
      ),
    });
  };

  const selectedVariationCopyErrors = selectedVariation
    ? getCreativeVariationCopyValidationErrors(selectedVariation)
    : [];

  /* ------------------------------------------------------------------------ */
  /* UI                                                                       */
  /* ------------------------------------------------------------------------ */

  return (
    <main
      ref={aiDraftRootRef}
      onInputCapture={handleAiDraftControlChange}
      onChangeCapture={handleAiDraftControlChange}
      onClickCapture={handleAiDraftControlChange}
      className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8"
    >
      <section className="space-y-6">
        <header>
          <p className="text-sm font-semibold text-violet-700">Creative workspace</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">AI Creative Studio</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Generate advertising copy, image concepts and short motion-video concepts, review the results,
            and prepare platform-specific creative packs.
          </p>
        </header>

        <AiProcessingDisclosure compact />
        <div className="flex items-center gap-2 text-[11px] text-slate-500" aria-live="polite">
          <span className={aiDraftPersistenceState === "saved" || aiDraftPersistenceState === "restored" ? "h-2 w-2 rounded-full bg-emerald-500" : "h-2 w-2 rounded-full bg-slate-300"} />
          {aiDraftPersistenceState === "loading"
            ? "Restoring your saved creative draft…"
            : aiDraftPersistenceState === "restored"
              ? "Saved creative draft restored. No AI generation was triggered."
              : aiDraftPersistenceState === "saved"
                ? "Draft changes saved automatically."
                : "Draft autosave is available in this browser."}
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs leading-5 text-blue-900">
          <strong>Standalone mode:</strong> Generated media and copy remain drafts until you save them.
          Saving adds reusable items to the Asset Library; it does not attach them to a campaign or publish ads.
          Motion videos are rendered locally in your browser from three campaign-matched storyboard frames. No text-to-video API is used; the browser records MP4 when supported and WebM otherwise.
        </div>

        {!mediaOnly && (
          <>
            {/* Provider connections */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-slate-900">Advertising platforms</h2>
              <p className="mt-1 text-xs text-slate-500">
                Select which platform formats you want the AI to prepare.
              </p>
            </div>
            {loadingConnections && (
              <span className="text-xs text-slate-500">Checking connections…</span>
            )}
          </div>

          {connectionError && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              {connectionError}
            </p>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(["googleAds", "metaAds"] as ProviderName[]).map((provider) => {
              const connection = connections[provider];
              const connected = connection.connected && Boolean(connection.selectedAccountId);
              const selected = selectedPlatforms.includes(provider);
              const label = provider === "googleAds" ? "Google Ads" : "Meta Ads";

              return (
                <label
                  key={provider}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-4 transition ${
                    selected
                      ? "border-violet-400 bg-violet-50"
                      : "border-slate-200 bg-white"
                  } ${!connected ? "cursor-not-allowed opacity-60" : ""}`}
                >
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">{label}</span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {connected ? "Connected account selected" : "Connect and select an account first"}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={!connected || loadingConnections}
                    onChange={() => togglePlatform(provider)}
                    className="h-4 w-4 accent-violet-700"
                  />
                </label>
              );
            })}
          </div>
            </section>
          </>
        )}

        {creativeCapabilityRegistry && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">First-release asset coverage</h2>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  View which provider formats can generate assets now and which still need implementation or connected provider resources.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-semibold text-slate-600">
                Registry v{creativeCapabilityRegistry.registryVersion}
              </span>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {(["googleAds", "metaAds"] as ProviderName[]).map((provider) => {
                const entries = creativeCapabilityRegistry.capabilities.filter((item) => item.provider === provider);
                const enabled = entries.filter((item) => item.generationEnabled);
                const resourceRequired = entries.filter((item) => !item.generationEnabled && ["RESOURCE_REQUIRED", "FEED_DRIVEN"].includes(item.status));
                const pending = entries.filter((item) => !item.generationEnabled && !["RESOURCE_REQUIRED", "FEED_DRIVEN"].includes(item.status));
                return (
                  <div key={provider} className="rounded-xl border border-slate-200 p-3">
                    <p className="text-xs font-semibold text-slate-900">{provider === "googleAds" ? "Google Ads" : "Meta Ads"}</p>
                    <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{enabled.length}</p>
                    <p className="text-[10px] text-slate-500">generation-enabled formats</p>
                    <p className="mt-2 text-[10px] text-slate-500">
                      {resourceRequired.length} need provider resources · {pending.length} not ready yet
                    </p>
                  </div>
                );
              })}
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-900">Total inventory</p>
                <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{creativeCapabilityRegistry.capabilities.length}</p>
                <p className="text-[10px] text-slate-500">registered Meta + Google formats</p>
                <p className="mt-2 text-[10px] text-slate-500">Registry presence does not mean upload or campaign creation is ready.</p>
              </div>
            </div>
            <details className="mt-4 rounded-lg border border-slate-200 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-slate-700">View format-by-format implementation status</summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {(["googleAds", "metaAds"] as ProviderName[]).map((provider) => (
                  <div key={provider} className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-900">{provider === "googleAds" ? "Google Ads" : "Meta Ads"}</h3>
                    {creativeCapabilityRegistry.capabilities.filter((item) => item.provider === provider).map((capability) => (
                      <div key={capability.id} className="rounded-lg bg-slate-50 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-800">{capability.label}</span>
                          <span className="rounded bg-white px-2 py-1 text-[9px] font-semibold text-slate-600">
                            {capability.generationEnabled ? (capability.status === "PARTIAL" ? "Partial generation" : "Generation enabled") : capability.status.replace(/_/g, " ").toLowerCase()}
                          </span>
                        </div>
                        {capability.requiredResources.length > 0 && (
                          <p className="mt-1 text-[10px] leading-4 text-slate-500">Requires: {capability.requiredResources.join(", ")}.</p>
                        )}
                        {capability.limitations.length > 0 && (
                          <p className="mt-1 text-[10px] leading-4 text-slate-500">{capability.limitations.join(" ")}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          </section>
        )}

        {/* Creative brief */}
        <section className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-bold text-slate-900">Creative brief</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Describe the product, audience, key message and visual direction.
            </p>

            <div className="mt-4 space-y-3">
              <TextField
                label="Creative brief *"
                multiline
                minRows={5}
                maxRows={10}
                value={creativePrompt}
                onChange={(event) => {
                  creativePromptManuallyEditedRef.current = true;
                  setCreativePrompt(event.target.value);
                }}
                placeholder="Example: Create a premium summer campaign visual for a sustainable clothing collection…"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 2000 }}
              />

              <TextField
                label="Business / brand name"
                value={businessName}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("businessName");
                  setBusinessName(event.target.value);
                }}
                placeholder="Enter your business name"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 120 }}
              />

              <TextField
                label="Product or service"
                value={productHint}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("productHint");
                  setProductHint(event.target.value);
                }}
                placeholder="What exactly are you advertising?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Business description"
                multiline
                minRows={2}
                maxRows={4}
                value={businessDescription}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("businessDescription");
                  setBusinessDescription(event.target.value);
                }}
                placeholder="What does the business do, and what products or services does it provide?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 800 }}
              />

              <TextField
                label="Target customer / audience"
                value={targetAudience}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("targetAudience");
                  setTargetAudience(event.target.value);
                }}
                placeholder="Who should this campaign speak to?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Key differentiator"
                value={differentiator}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("differentiator");
                  setDifferentiator(event.target.value);
                }}
                placeholder="What makes the product or service different?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Customer workflow"
                value={customerWorkflow}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("customerWorkflow");
                  setCustomerWorkflow(event.target.value);
                }}
                placeholder="How does a customer buy, book or enquire?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Offer / promotion (optional)"
                value={offerDetails}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("offerDetails");
                  setOfferDetails(event.target.value);
                }}
                placeholder="Only enter a real offer that you want advertised"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Key campaign message (optional)"
                value={keyMessage}
                onChange={(event) => setKeyMessage(event.target.value)}
                placeholder="What should the viewer remember?"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 300 }}
              />

              <TextField
                label="Business website / final URL"
                value={websiteUrl}
                onChange={(event) => {
                  manualBusinessContextEditsRef.current.add("websiteUrl");
                  if (event.target.value.trim() !== websiteUrl.trim()) {
                    setWebsiteResearch(null);
                    setSelectedReferenceImageUrls([]);
                    setUseDiscoveredBrandColors(false);
                    setWebsiteResearchError("");
                  }
                  setWebsiteUrl(event.target.value);
                }}
                placeholder="https://yourwebsite.com"
                size="small"
                fullWidth
                sx={MUI_FIELD_SX}
                inputProps={{ maxLength: 2048 }}
                helperText="Optional, but required before using the generated pack in a real campaign."
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={analyzeBusinessWebsite}
                  disabled={websiteResearchLoading || !websiteUrl.trim()}
                  className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {websiteResearchLoading ? "Analyzing website…" : "Analyze website"}
                </button>
                <span className="text-[11px] text-slate-500">
                  Finds public product details, site images and brand-color suggestions.
                </span>
              </div>
              {websiteResearchError && (
                <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {websiteResearchError}
                </p>
              )}
              {websiteResearch && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">Website findings</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {websiteResearch.pagesAnalyzed} page(s) analyzed · {websiteResearch.status.toLowerCase().replace(/_/g, " ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={applyWebsiteFindings}
                      className="rounded-md border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Use findings in empty fields
                    </button>
                  </div>
                  {websiteResearch.siteTitle && (
                    <p className="mt-2 text-xs font-medium text-slate-800">{websiteResearch.siteTitle}</p>
                  )}
                  {websiteResearch.siteDescription && (
                    <p className="mt-1 text-xs leading-5 text-slate-600">{websiteResearch.siteDescription}</p>
                  )}
                  {websiteResearch.productCandidates.length > 0 && (
                    <div className="mt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Products and services discovered</p>
                      <div className="mt-1 space-y-2">
                        {websiteResearch.productCandidates.slice(0, 6).map((item, index) => (
                          <div key={item.url || `${item.type}-${item.name}-${index}`} className="rounded-lg bg-slate-50 px-2.5 py-2">
                            <p className="text-xs font-semibold text-slate-800">{item.name}</p>
                            {item.description && <p className="mt-0.5 text-[11px] leading-4 text-slate-600">{item.description}</p>}
                            {(item.price || item.brand || item.category) && (
                              <p className="mt-1 text-[10px] text-slate-500">
                                {[item.price ? `${item.price} ${item.currency || ""}`.trim() : "", item.brand || "", item.category || ""].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="mt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Use actual website images as references</p>
                      <p className="mt-1 text-[10px] leading-4 text-slate-500">We preselect the strongest product/brand reference we found. Review it and remove anything unrelated; selected images help keep generated video frames closer to the real offering.</p>
                      <span className="text-[10px] text-slate-500">{selectedReferenceImageUrls.length + selectedReferenceAssetIds.length}/3 selected</span>
                    </div>
                    {websiteResearch.imageCandidates.length > 0 ? (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {websiteResearch.imageCandidates.slice(0, 18).map((candidate) => {
                          const selected = selectedReferenceImageUrls.includes(candidate.url);
                          const isBroken = brokenWebsiteImageUrls.includes(candidate.url);
                          const sourceLabel = candidate.source === "STRUCTURED_DATA" ? "Product data" : candidate.source === "OPEN_GRAPH" ? "Website preview" : "Page image";
                          return (
                            <label key={candidate.url} className={`cursor-pointer overflow-hidden rounded-lg border ${selected ? "border-sky-500 ring-1 ring-sky-300" : "border-slate-200"} ${isBroken ? "opacity-60" : ""}`}>
                              {isBroken ? (
                                <div className="flex h-24 w-full items-center justify-center bg-slate-100 px-2 text-center text-[10px] text-slate-500">
                                  Image preview unavailable
                                </div>
                              ) : (
                                <img
                                  src={candidate.url}
                                  alt={candidate.alt || candidate.pageTitle || "Website image candidate"}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={() => {
                                    setBrokenWebsiteImageUrls((current) =>
                                      current.includes(candidate.url) ? current : [...current, candidate.url],
                                    );
                                    setSelectedReferenceImageUrls((current) =>
                                      current.filter((url) => url !== candidate.url),
                                    );
                                  }}
                                  className="h-24 w-full bg-slate-100 object-cover"
                                />
                              )}
                              <span className="flex items-start gap-2 p-2">
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  disabled={isBroken}
                                  onChange={(event) => {
                                    if (event.currentTarget.checked) {
                                      if (selectedReferenceImageUrls.length + selectedReferenceAssetIds.length >= 3) {
                                        setWebsiteResearchError("Select up to 3 total website and saved Library reference images.");
                                        return;
                                      }
                                      setWebsiteResearchError("");
                                      setSelectedReferenceImageUrls((current) => [...current, candidate.url]);
                                    } else {
                                      setSelectedReferenceImageUrls((current) => current.filter((url) => url !== candidate.url));
                                    }
                                  }}
                                  className="mt-0.5"
                                />
                                <span className="min-w-0">
                                  <span className="block text-[10px] font-medium text-slate-700">{candidate.alt || candidate.pageTitle || "Website image"}</span>
                                  <span className="mt-0.5 block text-[9px] text-slate-500">{sourceLabel}</span>
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-slate-500">No public HTTPS product or brand images were found in the pages that could be analyzed.</p>
                    )}
                  </div>
                  {websiteResearch.brandColors.length > 0 && (
                    <div className="mt-3">
                      <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={useDiscoveredBrandColors}
                          onChange={(event) => setUseDiscoveredBrandColors(event.currentTarget.checked)}
                        />
                        Use discovered brand colors in generated creatives
                      </label>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {websiteResearch.brandColors.map((color) => (
                          <span key={color} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-2 py-1 text-[10px] text-slate-600">
                            <span className="h-3 w-3 rounded-full border border-black/10" style={{ backgroundColor: /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color) ? color : "#FFFFFF" }} />
                            {color}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {websiteResearch.limitations.length > 0 && (
                    <p className="mt-3 text-[10px] leading-4 text-slate-500">{websiteResearch.limitations.slice(0, 2).join(" ")}</p>
                  )}
                </div>
              )}
              <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Reuse saved Asset Library images
                    </p>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500">
                      Select approved private images or logos from your Library as visual references.
                    </p>
                  </div>
                  <span className="text-[10px] text-slate-500">
                    {selectedReferenceAssetIds.length} saved reference(s) selected
                  </span>
                </div>
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[10px] leading-4 text-amber-900">
                  When you generate, each selected file is copied to Pollinations as an unlisted, privacy-scrubbed reference. Anyone with its temporary URL can access that copy until it expires after 30 days. Your original AdSyntra Asset Library file stays private and unchanged. Only select files you approve sending to the image provider.
                </p>
                {libraryReferenceError && (
                  <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[10px] text-rose-700">
                    {libraryReferenceError}
                  </p>
                )}
                {isLoadingLibraryReferences ? (
                  <p className="mt-2 text-[10px] text-slate-500">Loading saved images and logos…</p>
                ) : savedReferenceImages.length > 0 ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {savedReferenceImages.map(({ asset, previewUrl }) => {
                      const selected = selectedReferenceAssetIds.includes(asset.id);
                      return (
                        <label
                          key={asset.id}
                          className={`cursor-pointer overflow-hidden rounded-lg border ${selected ? "border-violet-500 ring-1 ring-violet-300" : "border-slate-200"}`}
                        >
                          <img
                            src={previewUrl}
                            alt={asset.name}
                            loading="lazy"
                            className="h-24 w-full bg-slate-100 object-cover"
                          />
                          <span className="flex items-start gap-2 p-2">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={(event) => {
                                if (event.currentTarget.checked) {
                                  if (selectedReferenceImageUrls.length + selectedReferenceAssetIds.length >= 3) {
                                    setWebsiteResearchError("Select up to 3 total website and saved Library reference images.");
                                    return;
                                  }
                                  setWebsiteResearchError("");
                                  setSelectedReferenceAssetIds((current) => [...current, asset.id]);
                                } else {
                                  setSelectedReferenceAssetIds((current) => current.filter((id) => id !== asset.id));
                                }
                              }}
                              className="mt-0.5"
                            />
                            <span className="min-w-0">
                              <span className="block truncate text-[10px] font-medium text-slate-700">{asset.name}</span>
                              <span className="mt-0.5 block text-[9px] text-slate-500">
                                {asset.kind} · {asset.mimeType}
                              </span>
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-[10px] text-slate-500">
                    No approved private image or logo assets are available in your Asset Library yet.
                  </p>
                )}
              </div>
              {savedBusinessContextNotice && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[10px] leading-4 text-slate-600">
                  {savedBusinessContextNotice}
                  {industry ? ` Industry: ${industry}.` : ""}
                  {businessModel ? ` Business model: ${businessModel.toLowerCase().replace(/_/g, " ")}.` : ""}
                </p>
              )}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className={LABEL_CLASS}>Campaign objective</label>
                <select
                  value={campaignObjective}
                  onChange={(event) => setCampaignObjective(event.target.value as CreativeCampaignObjective | "")}
                  className={INPUT_CLASS}
                >
                  <option value="">Not specified</option>
                  <option value="AWARENESS">Brand awareness</option>
                  <option value="TRAFFIC">Website traffic</option>
                  <option value="ENGAGEMENT">Engagement</option>
                  <option value="LEADS">Leads / enquiries</option>
                  <option value="SALES">Sales / purchases</option>
                  <option value="APP_PROMOTION">App promotion</option>
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS}>Visual style</label>
                <select
                  value={creativeStyle}
                  onChange={(event) => setCreativeStyle(event.target.value)}
                  className={INPUT_CLASS}
                >
                  <option>Premium lifestyle</option>
                  <option>Minimal product focus</option>
                  <option>Bold promotional</option>
                  <option>Editorial / magazine</option>
                  <option>Playful and energetic</option>
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS}>Number of variations</label>
                <select
                  value={numberOfVariations}
                  disabled={creativeKind === "VIDEO"}
                  onChange={(event) =>
                    setNumberOfVariations(Number(event.target.value) as 1 | 2 | 3)
                  }
                  className={INPUT_CLASS}
                >
                  <option value={1}>1 variation</option>
                  <option value={2}>2 variations</option>
                  <option value={3}>3 variations</option>
                </select>
                {creativeKind === "VIDEO" && (
                  <p className="mt-1 text-[10px] leading-4 text-amber-700">
                    Renders a silent multi-scene motion video in your browser from up to three generated storyboard frames. It is not a generated live-action scene.
                  </p>
                )}
              </div>

              {!mediaOnly && (
              <div>
                <label className={LABEL_CLASS}>Copy options per field</label>
                <select
                  value={copyOptionCount}
                  onChange={(event) =>
                    setCopyOptionCount(Number(event.target.value) as 4 | 5 | 8 | 10 | 15)
                  }
                  className={INPUT_CLASS}
                >
                  <option value={4}>4 options</option>
                  <option value={5}>5 options (recommended)</option>
                  <option value={8}>8 options</option>
                  <option value={10}>10 options</option>
                  <option value={15}>15 options</option>
                </select>
                <p className="mt-1 text-[10px] leading-4 text-slate-500">
                  The selected count is capped by the campaign format. Google Search supports up to 15 headlines and 4 descriptions; Meta fields are capped at 5.
                </p>
              </div>
              )}

              {creativeKind === "VIDEO" && (
                <div>
                  <label className={LABEL_CLASS}>Video duration</label>
                  <select
                    value={videoDurationSeconds}
                    onChange={(event) => setVideoDurationSeconds(Number(event.target.value) as 10 | 15 | 20)}
                    className={INPUT_CLASS}
                  >
                    <option value={10}>10 seconds</option>
                    <option value={15}>15 seconds</option>
                    <option value={20}>20 seconds</option>
                  </select>
                  <p className="mt-1 text-[10px] leading-4 text-slate-500">
                    The rendered video is at least 10 seconds. Longer options create a slower motion sequence.
                  </p>

                </div>
              )}

              <div>
                <label className={LABEL_CLASS}>{creativeKind === "VIDEO" ? "Video aspect ratio" : "Image aspect ratio"}</label>
                <select
                  value={creativeAspectRatio}
                  onChange={(event) =>
                    setCreativeAspectRatio(event.target.value as CreativeAspectRatio)
                  }
                  disabled={textOnly}
                  className={INPUT_CLASS}
                >
                  {(creativeKind === "VIDEO"
                    ? (["16:9", "9:16", "1:1", "4:5"] as CreativeAspectRatio[])
                    : (["1:1", "4:5", "9:16", "16:9", "1.91:1"] as CreativeAspectRatio[])
                  ).map((ratio) => (
                    <option key={ratio} value={ratio}>
                      {ratio === "1:1" ? "Square" : ratio === "4:5" ? "Portrait feed" : ratio === "9:16" ? "Stories / Reels" : "Landscape"} · {ratio}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={LABEL_CLASS}>Generation mode</label>
                <select
                  value={textOnly ? "TEXT" : mediaOnly ? (creativeKind === "VIDEO" ? "VIDEO_ONLY" : "IMAGE_ONLY") : creativeKind}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "TEXT") {
                      setTextOnly(true);
                      setMediaOnly(false);
                      setCreativeKind("IMAGE");
                      return;
                    }
                    const nextKind = value === "VIDEO" || value === "VIDEO_ONLY" ? "VIDEO" : "IMAGE";
                    setTextOnly(false);
                    setMediaOnly(value === "IMAGE_ONLY" || value === "VIDEO_ONLY");
                    setCreativeKind(nextKind);
                    if (selectedPlatforms.includes("metaAds")) {
                      setMetaCreativeFormat(nextKind === "VIDEO" ? "SINGLE_VIDEO" : "SINGLE_IMAGE");
                    }
                    if (nextKind === "VIDEO") {
                      setNumberOfVariations(1);
                      if (!["16:9", "9:16", "1:1", "4:5"].includes(creativeAspectRatio)) {
                        setCreativeAspectRatio("16:9");
                      }
                    }
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="IMAGE">Copy + image</option>
                  <option value="IMAGE_ONLY">Image only</option>
                  <option value="VIDEO">Copy + Motion video (free)</option>
                  <option value="VIDEO_ONLY">Video only</option>
                  <option value="TEXT">Copy only</option>
                </select>
                {mediaOnly && (
                  <p className="mt-1 text-[10px] leading-4 text-emerald-700">
                    Only the media is generated. The selected platform's video requirements shape the storyboard; no ad copy or platform copy pack is created.
                  </p>
                )}
              </div>
            </div>

            {(!mediaOnly || creativeKind === "VIDEO") && selectedPlatforms.includes("metaAds") && (
              <div className="mt-5 space-y-3 rounded-xl border border-fuchsia-100 bg-fuchsia-50/50 p-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Meta Ads creative format</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {creativeKind === "VIDEO"
                      ? "A single Meta video asset will be generated as a business-specific storyboard."
                      : "Choose a single image or create a set of carousel card images for a Meta ad."}
                  </p>
                </div>
                {creativeKind === "VIDEO" ? (
                  <p className="rounded-lg border border-fuchsia-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                    Meta format: Single video
                  </p>
                ) : (
                  <div>
                    <label className={LABEL_CLASS}>Meta format</label>
                    <select
                      value={metaCreativeFormat === "SINGLE_VIDEO" ? "SINGLE_IMAGE" : metaCreativeFormat}
                      onChange={(event) => setMetaCreativeFormat(event.target.value as MetaCreativeFormat)}
                      className={INPUT_CLASS}
                    >
                      <option value="SINGLE_IMAGE">Single image</option>
                      <option value="CAROUSEL">Carousel (2–10 cards)</option>
                    </select>
                  </div>
                )}
                {creativeKind === "IMAGE" && metaCreativeFormat === "CAROUSEL" && (
                  <div>
                    <label className={LABEL_CLASS}>Carousel card count</label>
                    <select
                      value={metaCarouselCardCount}
                      onChange={(event) => setMetaCarouselCardCount(Number(event.target.value))}
                      className={INPUT_CLASS}
                    >
                      {Array.from({ length: 9 }, (_, index) => index + 2).map((count) => (
                        <option key={count} value={count}>{count} cards</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500">
                      Each card is generated as a separate image asset. Review and save them individually before building the live carousel.
                    </p>
                  </div>
                )}
              </div>
            )}

            {(!mediaOnly || creativeKind === "VIDEO") && selectedPlatforms.includes("googleAds") && (
              <div className="mt-5 space-y-4 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Google Ads output</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {mediaOnly
                      ? "Select the Google video format for which the storyboard asset is being prepared. No ad copy will be generated."
                      : "The generated copy pack will match the selected Google campaign format."}
                  </p>
                </div>

                <div>
                  <label className={LABEL_CLASS}>Google campaign type</label>
                  <select
                    value={googleCampaignType}
                    onChange={(event) =>
                      setGoogleCampaignType(event.target.value as GoogleCampaignType)
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="SEARCH">Search</option>
                    <option value="PERFORMANCE_MAX">Performance Max</option>
                    <option value="DISPLAY">Display</option>
                    <option value="DEMAND_GEN">Demand Gen</option>
                    <option value="APP">App (Not yet implemented)</option>
                    <option value="SHOPPING">Shopping (Feed-driven · unsupported)</option>
                    <option value="HOTEL">Hotel (Feed-driven · unsupported)</option>
                  </select>
                </div>

                {googleCampaignType === "DEMAND_GEN" && (
                  <div className="space-y-3">
                    <div>
                      <label className={LABEL_CLASS}>Demand Gen format</label>
                      <select
                        value={googleDemandGenFormat}
                        onChange={(event) =>
                          setGoogleDemandGenFormat(event.target.value as GoogleDemandGenFormat)
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="MULTI_ASSET">Multi asset</option>
                        <option value="CAROUSEL">Carousel (2–10 cards)</option>
                        <option value="VIDEO_RESPONSIVE">Video responsive</option>
                        <option value="PRODUCT_FEED">Product feed (Feed-driven · unsupported)</option>
                      </select>
                    </div>
                    {creativeKind === "IMAGE" && googleDemandGenFormat === "CAROUSEL" && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className={LABEL_CLASS}>Carousel card count</label>
                          <select
                            value={demandGenCarouselCardCount}
                            onChange={(event) => setDemandGenCarouselCardCount(Number(event.target.value))}
                            className={INPUT_CLASS}
                          >
                            {Array.from({ length: 9 }, (_, index) => index + 2).map((count) => (
                              <option key={count} value={count}>{count} cards</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>Carousel card aspect ratio</label>
                          <select
                            value={demandGenCarouselAspectRatio}
                            onChange={(event) => setDemandGenCarouselAspectRatio(event.target.value as "1:1" | "1.91:1" | "4:5")}
                            className={INPUT_CLASS}
                          >
                            <option value="1:1">Square · 1:1</option>
                            <option value="1.91:1">Landscape · 1.91:1</option>
                            <option value="4:5">Portrait · 4:5</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {googleCampaignType === "PERFORMANCE_MAX" && businessName.trim() && !textOnly && (
                  <label className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <input
                      type="checkbox"
                      checked={generatePmaxLogoConcepts}
                      onChange={(event) => setGeneratePmaxLogoConcepts(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-violet-700"
                    />
                    <span>
                      <span className="block text-xs font-semibold text-amber-900">Generate optional PMax logo concepts</span>
                      <span className="mt-1 block text-[10px] leading-4 text-amber-800">Creates square and landscape draft concepts only. They are not verified brand logos.</span>
                    </span>
                  </label>
                )}

                {googleCampaignType === "SEARCH" && creativeKind === "IMAGE" && (
                  <p className="text-xs leading-5 text-slate-600">
                    Search Responsive Search Ads generate headlines, descriptions and display paths only (no image assets).
                  </p>
                )}

                {!textOnly && creativeKind === "IMAGE" && ["DISPLAY", "PERFORMANCE_MAX"].includes(googleCampaignType) && (
                  <p className="text-xs leading-5 text-slate-600">
                    Generates the registry-required Google image aspect ratios automatically (
                    {googleCampaignType === "DISPLAY" ? "1.91:1 landscape and 1:1 square" : "1.91:1 landscape, 1:1 square and 4:5 portrait"}
                    ).
                  </p>
                )}

                {creativeKind === "VIDEO" &&
                  googleCampaignType !== "PERFORMANCE_MAX" &&
                  !(googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "VIDEO_RESPONSIVE") && (
                    <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                      Video generation for Google Ads only supports Performance Max or Demand Gen (Video Responsive) in this release.
                    </p>
                  )}

                {["APP", "SHOPPING", "HOTEL"].includes(googleCampaignType) && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                    {googleCampaignType === "APP"
                      ? "Google App creatives are not implemented in AI Studio yet (an authenticated app listing and store destination are required)."
                      : "This format is feed/listing-driven (Merchant Center or Hotel Center required) and is disabled for AI generation in this release."}
                  </p>
                )}

                {googleCampaignType === "DEMAND_GEN" && googleDemandGenFormat === "PRODUCT_FEED" && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                    Demand Gen Product Feed requires linked Merchant Center inventory and is not enabled for AI generation in this release.
                  </p>
                )}
              </div>
            )}


            <button
              type="button"
              onClick={generateCreativeVariations}
              disabled={isGenerating || loadingConnections || ((!mediaOnly || (creativeKind === "VIDEO" && selectedPlatforms.length > 0)) && loadingCreativeCapabilityRegistry) || !isLoaded || !isSignedIn}
              className={`mt-5 w-full rounded-xl px-5 py-3 text-sm font-semibold text-white transition ${
                isGenerating || loadingConnections || !isLoaded || !isSignedIn
                  ? "cursor-not-allowed bg-violet-400"
                  : "bg-violet-700 hover:bg-violet-800"
              }`}
            >
              {isGenerating ? "Generating creatives…" : "✦ Generate AI creatives"}
            </button>

            {(!mediaOnly || (creativeKind === "VIDEO" && selectedPlatforms.length > 0)) && loadingCreativeCapabilityRegistry && (
              <p className="mt-3 text-xs text-slate-500">Loading supported Google Ads and Meta Ads creative formats…</p>
            )}
            {(!mediaOnly || (creativeKind === "VIDEO" && selectedPlatforms.length > 0)) && creativeCapabilityRegistryError && (
              <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                Creative format requirements could not be loaded: {creativeCapabilityRegistryError}
              </p>
            )}
            {generationError && (
              <p className="mt-3 whitespace-pre-line rounded-xl bg-red-50 p-3 text-xs leading-5 text-red-800">
                {generationError}
              </p>
            )}
            {generationNotice && (
              <p className="mt-3 rounded-xl bg-violet-50 p-3 text-xs leading-5 text-violet-800">
                {generationNotice}
              </p>
            )}
          </div>

          {/* Generation result summary */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">Generated concepts</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Select a variation to inspect its image and platform-specific copy.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                {creativeVariations.length} variation(s) · {generatedAssets.length} media asset(s) · {generatedCapabilityCopies.length} format pack(s)
              </span>
            </div>

            {!creativeVariations.length ? (
              <div className="mt-5 flex min-h-72 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                <span className="text-4xl text-violet-400">✦</span>
                <p className="mt-3 font-semibold text-slate-800">
                  {generatedAssets.length || generatedCapabilityCopies.length
                    ? "No generic variation was returned"
                    : "Your concepts will appear here"}
                </p>
                <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
                  {generatedAssets.length || generatedCapabilityCopies.length
                    ? "Your capability-specific media and copy are shown in the sections below."
                    : "Add a brief, select one or both connected platforms, and generate your first set of concepts."}
                </p>
              </div>
            ) : (
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {creativeVariations.map((variation) => {
                  const selected = selectedCreativeId === variation.id;
                  const mediaUrl = variation.media?.url || variation.url;
                  const isVideo = variation.kind === "VIDEO";
                  const isPlaceholder = variation.media?.isPlaceholder === true;

                  return (
                    <button
                      key={variation.id}
                      type="button"
                      onClick={() => setSelectedCreativeId(variation.id)}
                      className={`overflow-hidden rounded-xl border text-left transition ${
                        selected
                          ? "border-violet-600 ring-2 ring-violet-200"
                          : "border-slate-200 hover:border-violet-300"
                      }`}
                    >
                      <div className={`${getAspectClass(variation.aspectRatio)} relative overflow-hidden bg-slate-100`}>
                        {mediaUrl && !isVideo ? (
                          <img
                            src={mediaUrl}
                            alt={variation.name}
                            className="h-full w-full object-cover"
                          />
                        ) : isVideo && variation.media?.url ? (
                          <video src={variation.media.url} muted loop autoPlay playsInline preload="metadata" className="h-full w-full object-cover" />
                        ) : isVideo && variation.motionSourceMedia?.url ? (
                          <div className="relative h-full w-full">
                            <img src={variation.motionSourceMedia.url} alt={`${variation.name} motion source`} className="h-full w-full object-cover" />
                            <span className="absolute bottom-2 left-2 rounded-full bg-slate-950/80 px-2 py-1 text-[10px] font-semibold text-white">
                              {variation.mediaGenerationError ? "Motion render needs attention" : "Building motion video"}
                            </span>
                          </div>
                        ) : (
                          <div className="flex h-full min-h-40 items-center justify-center p-5 text-center text-xs text-slate-500">
                            Text-only creative · No image generated
                          </div>
                        )}
                        {isPlaceholder && (
                          <span className="absolute left-2 top-2 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900">
                            Demo placeholder
                          </span>
                        )}
                      </div>
                      <div className="p-3">
                        <p className="text-xs font-bold text-slate-900">{variation.name}</p>
                        <p className="mt-1 text-[10px] text-slate-500">
                          {variation.styleLabel} · {variation.aspectRatio}
                        </p>
                        {variation.mediaGenerationError && (
                          <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[10px] leading-4 text-amber-800">
                            Motion video needs attention. Copy remains ready to save.
                          </p>
                        )}
                        <p className="mt-2 line-clamp-2 text-[11px] leading-4 text-slate-600">
                          {variation.headline}
                        </p>
                        <p className={`mt-3 text-[10px] font-bold ${selected ? "text-violet-700" : "text-slate-400"}`}>
                          {selected ? "Selected for review" : "Select concept"}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {generationMeta && (
              <div className="mt-5 grid gap-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600 sm:grid-cols-2">
                <p><strong>Text model:</strong> {generationMeta.model || "Not reported"}</p>
                <p><strong>Media provider:</strong> {generationMeta.imageProvider || "Not reported"}</p>
                <p><strong>Generated:</strong> {generationMeta.generatedCount ?? creativeVariations.length} / {generationMeta.requestedCount ?? creativeVariations.length}</p>
                <p><strong>Failed variations:</strong> {generationMeta.failedCount ?? 0}</p>
                <p><strong>Failed video renders:</strong> {generationMeta.failedMediaCount ?? 0}</p>
                {generationMeta.generationId && (
                  <p className="break-all sm:col-span-2"><strong>Generation ID:</strong> {generationMeta.generationId}</p>
                )}
              </div>
            )}
          </div>
        </section>


        {generatedAssets.length > 0 && (
          <section className="space-y-4 rounded-2xl border border-violet-200 bg-white p-6">
            <div>
              <h2 className="font-bold text-slate-900">Campaign-format media previews</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Save individual generated media concepts to your Asset Library. Saving does not attach them to a campaign.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {generatedAssets.map((asset) => {
                const isLogoConcept = asset.role === "SQUARE_LOGO" || asset.role === "LANDSCAPE_LOGO";
                const previewMedia =
                  asset.mediaType === "VIDEO" && asset.media.type === "VIDEO"
                    ? asset.media
                    : asset.mediaType === "VIDEO"
                      ? getStoryboardFrameMedia(asset, 0)
                      : asset.media;
                const usableFrames = STORYBOARD_FRAME_LABELS.map((_, index) =>
                  getStoryboardFrameMedia(asset, index),
                ).filter((frame): frame is GeneratedMedia =>
                  Boolean(frame?.url) && !frame.isPlaceholder,
                );
                const storyboardReady = usableFrames.length >= 1;
                return (
                  <article key={asset.id} className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="flex aspect-[4/3] items-center justify-center bg-slate-50 p-3">
                      {previewMedia?.url ? (
                        previewMedia.type === "VIDEO" ? (
                          <video src={previewMedia.url} controls playsInline className="max-h-full max-w-full" />
                        ) : (
                          <img src={previewMedia.url} alt={asset.name} className="max-h-full max-w-full object-contain" />
                        )
                      ) : (
                        <span className="text-xs text-slate-500">Preview unavailable</span>
                      )}
                    </div>
                    <div className="space-y-1 p-3">
                      <p className="text-sm font-semibold text-slate-900">{asset.name}</p>
                      <p className="text-xs text-slate-600">{asset.role.replaceAll("_", " ")} · {asset.media.aspectRatio}</p>
                      <p className="break-all text-[10px] text-slate-400">{asset.capabilityId} / {asset.requirementId}</p>
                      {isLogoConcept && (
                        <p className="rounded-lg bg-amber-50 p-2 text-[10px] leading-4 text-amber-800">
                          AI logo concept — draft only. It is not the advertiser's verified or approved brand logo.
                        </p>
                      )}
                      {asset.media.isPlaceholder && (
                        <p className="text-[10px] font-semibold text-amber-700">Development placeholder — not for production use</p>
                      )}
                      {asset.mediaGenerationError && (
                        <p className="rounded-lg bg-amber-50 p-2 text-[10px] leading-4 text-amber-800">{asset.mediaGenerationError} This item cannot be saved as a video until rendering succeeds.</p>
                      )}
                      {asset.mediaType === "IMAGE" && (
                        <div className="mt-3 rounded-lg bg-slate-50 p-3">
                          <p className="text-[10px] leading-4 text-slate-600">
                            Regenerate only this image slot. Other campaign images and any previously saved version remain unchanged.
                          </p>
                          <button
                            type="button"
                            onClick={() => void regenerateCampaignImageAsset(asset)}
                            disabled={savingAsset || regeneratingCampaignAssetIds.includes(asset.id)}
                            className="mt-2 w-full rounded-md border border-violet-200 bg-white px-2 py-2 text-[10px] font-semibold text-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {regeneratingCampaignAssetIds.includes(asset.id) ? "Regenerating image…" : "Regenerate image"}
                          </button>
                        </div>
                      )}
                      {asset.mediaType === "VIDEO" && (
                        <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
                          <div>
                            <p className="text-xs font-semibold text-slate-800">Review rendered video</p>
                            <p className="mt-1 text-[10px] leading-4 text-slate-500">
                              The silent video is assembled automatically. Preview it here and regenerate any storyboard frame; AdSyntra automatically rebuilds the video after a frame is changed. Approve & save the rendered file to attach it to your Asset Library.
                            </p>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {STORYBOARD_FRAME_LABELS.map((label, index) => {
                              const frame = getStoryboardFrameMedia(asset, index);
                              const frameReady = Boolean(frame?.url) && !frame?.isPlaceholder;
                              const lockId = `${asset.id}:${index}`;
                              const isRegenerating = regeneratingStoryboardFrameIds.includes(lockId);
                              return (
                                <div key={label} className="min-w-0 space-y-1">
                                  <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-white">
                                    {frameReady ? (
                                      <img
                                        src={frame!.url}
                                        alt={`${asset.name} — ${label}`}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <span className="px-1 text-center text-[9px] text-slate-400">Frame missing</span>
                                    )}
                                  </div>
                                  <p className="min-h-8 text-[9px] font-medium leading-3 text-slate-600">{label}</p>
                                  <button
                                    type="button"
                                    onClick={() => void regenerateStoryboardFrame(asset, index)}
                                    disabled={isRegenerating || savingAsset || renderingStoryboardAssetIds.includes(asset.id)}
                                    className="w-full rounded-md border border-violet-200 bg-white px-1.5 py-1.5 text-[9px] font-semibold text-violet-700 disabled:opacity-50"
                                  >
                                    {isRegenerating ? "Regenerating…" : frameReady ? "Regenerate" : "Generate frame"}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                          {asset.media.type !== "VIDEO" && (
                            <button
                              type="button"
                              onClick={() => void renderReviewedStoryboard(asset)}
                              disabled={
                                renderingStoryboardAssetIds.includes(asset.id) ||
                                regeneratingStoryboardFrameIds.some((id) => id.startsWith(`${asset.id}:`)) ||
                                regeneratingCampaignAssetIds.includes(asset.id) ||
                                !storyboardReady
                              }
                              className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {renderingStoryboardAssetIds.includes(asset.id)
                                ? "Retrying video render…"
                                : "Retry video render"}
                            </button>
                          )}
                          {asset.media.type === "VIDEO" && (
                            <p className="text-[10px] text-emerald-700">
                              Rendered preview ready · {asset.media.mimeType}
                            </p>
                          )}
                          {usableFrames.length > 0 && usableFrames.length < STORYBOARD_FRAME_LABELS.length && (
                            <p className="text-[10px] text-amber-700">
                              {usableFrames.length} of 3 storyboard frames available. The current preview was assembled from the available frames; regenerate missing frames to improve the video.
                            </p>
                          )}
                        </div>
                      )}
                      {asset.capabilityId === "google-performance-max-video-assets" || asset.capabilityId === "google-demand-gen-video-responsive" ? (
                        <p className="text-[10px] leading-4 text-amber-700">Google Ads requires this video to be uploaded to YouTube before it can be selected as a YouTube video asset.</p>
                      ) : null}
                      {asset.capabilityId === "meta-single-video" && (
                        <p className="text-[10px] leading-4 text-slate-500">Save this video to the Asset Library, then upload it to the selected Meta Ad Account during campaign review. Provider live creation remains separately gated.</p>
                      )}
                      <button
                        type="button"
                        onClick={() => void saveGeneratedAssetToAssets(asset)}
                        disabled={
                          savingAsset ||
                          savedGeneratedAssetIds.includes(asset.id) ||
                          asset.media.isPlaceholder ||
                          !asset.media.url ||
                          (asset.mediaType === "VIDEO" && asset.media.type !== "VIDEO")
                        }
                        className="mt-3 w-full rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savedGeneratedAssetIds.includes(asset.id)
                          ? "Saved to Assets"
                          : savingAsset
                            ? "Saving..."
                            : asset.mediaType === "VIDEO" && asset.media.type !== "VIDEO"
                              ? "Render video before saving"
                              : "Approve & save to Assets"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            {assetSaveMessage && generatedCapabilityCopies.length === 0 && !selectedVariation && (
              <p className="rounded-lg bg-violet-50 p-3 text-xs text-violet-800" role="status">
                {assetSaveMessage}
              </p>
            )}
          </section>
        )}

        {(generatedCapabilityCopies.length > 0 || brandIdentity || assetErrors.length > 0) && (
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="font-bold text-slate-900">Capability-specific copy & brand context</h2>
              <p className="mt-1 text-xs text-slate-500">Text is grouped by the selected platform capability and its registered field requirements.</p>
            </div>
            {brandIdentity && (
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Supplied brand identity</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{brandIdentity.businessName}</p>
                {brandIdentity.websiteUrl && <p className="mt-1 break-all text-xs text-slate-500">{brandIdentity.websiteUrl}</p>}
                <p className="mt-1 text-[10px] text-slate-400">Source: user input · not independently verified</p>
              </div>
            )}
            {generatedCapabilityCopies.map((copy) => {
              const copyKey = copy.targetId ?? copy.capabilityId;
              const capability = creativeCapabilityRegistry?.capabilities.find(
                (item) => item.id === copy.capabilityId,
              );
              const maxCharsByField = new Map(
                (capability?.textFields ?? [])
                  .filter((field) => typeof field.maxCharacters === "number")
                  .map((field) => [field.id.toUpperCase(), field.maxCharacters!]),
              );
              const maxCountByField = new Map(
                (capability?.textFields ?? [])
                  .filter((field) => typeof field.maxCount === "number")
                  .map((field) => [field.id.toUpperCase(), field.maxCount!]),
              );
              const copyValidationErrors = getCapabilityCopyValidationErrors(copy, capability);
              const copySaved = savedCapabilityCopyIds.includes(copyKey);
              return (
              <div key={copyKey} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{copy.platform === "googleAds" ? "Google Ads" : "Meta Ads"} · {copy.campaignType.replaceAll("_", " ")} · {copy.adFormat.replaceAll("_", " ")}</p>
                    <span className="text-[10px] text-slate-500">{copy.capabilityId}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void saveCapabilityCopyToAssets(copy)}
                    disabled={savingAsset || copySaved || copy.texts.length === 0 || copyValidationErrors.length > 0}
                    className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {copySaved ? "Copy saved to Assets" : savingAsset ? "Saving..." : "Approve & save copy"}
                  </button>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {copy.texts.map((item) => {
                    const maxChars = maxCharsByField.get(item.field.toUpperCase());
                    const maxCount = maxCountByField.get(item.field.toUpperCase());
                    return (
                    <label key={`${item.requirementId}-${item.field}-${item.textIndex}`} className="block rounded-lg bg-slate-50 p-3">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        {item.field.replaceAll("_", " ")} · {item.textIndex}
                        {maxCount ? ` · up to ${maxCount} values` : ""}
                      </span>
                      <textarea
                        rows={3}
                        value={item.text}
                        maxLength={maxChars}
                        onChange={(event) => updateCapabilityCopyText(copyKey, item, event.target.value)}
                        disabled={savingAsset || copySaved}
                        className="mt-2 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs leading-5 text-slate-800 outline-none focus:border-violet-400 disabled:bg-slate-100"
                      />
                      <span className="mt-1 block text-[10px] text-slate-400">
                        {item.text.length}{maxChars ? `/${maxChars}` : ""} characters · {item.requirementId}
                      </span>
                    </label>
                    );
                  })}
                </div>
                {copyValidationErrors.length > 0 && (
                  <ul className="mt-2 list-disc pl-4 text-[10px] text-amber-800" role="alert">
                    {copyValidationErrors.map((message) => <li key={message}>{message}</li>)}
                  </ul>
                )}
                {!!copy.googleExtensions?.length && (
                  <div className="mt-4 rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                    <p className="text-xs font-bold text-slate-800">
                      Google Callout extensions ({copy.googleExtensions.length})
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {copy.googleExtensions.map((extension, index) => (
                        <label key={extension.id} className="text-[10px] font-semibold text-slate-600">
                          Callout {index + 1} · {extension.text.length}/25
                          <input
                            type="text"
                            maxLength={25}
                            value={extension.text}
                            onChange={(event) => updateCapabilityCopyExtension(copyKey, index, event.target.value)}
                            disabled={savingAsset || savedCapabilityExtensionIds.includes(extension.id)}
                            className="mt-1 w-full rounded-md border border-blue-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                          />
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => void saveCapabilityExtensionsToAssets(copy)}
                      disabled={
                        savingAsset ||
                        copy.googleExtensions.every((extension) => savedCapabilityExtensionIds.includes(extension.id)) ||
                        copy.googleExtensions.some((extension) => extension.text.length > 25)
                      }
                      className="mt-3 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {copy.googleExtensions.every((extension) => savedCapabilityExtensionIds.includes(extension.id))
                        ? "Saved to Assets"
                        : savingAsset ? "Saving..." : "Save Callouts to Assets"}
                    </button>
                  </div>
                )}
              </div>
              );
            })}
            {assetSaveMessage && (
              <p className="rounded-lg bg-violet-50 p-3 text-xs text-violet-800" role="status">
                {assetSaveMessage}
              </p>
            )}
            {assetErrors.length > 0 && (
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-xs font-bold text-amber-900">Some media requirements failed</p>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-amber-800">
                  {assetErrors.map((item, index) => <li key={`${item.requirementId}-${item.assetIndex}-${index}`}>{item.requirementId} · asset {item.assetIndex}: {item.message}</li>)}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Selected variation details */}
        {selectedVariation && (
          <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Creative review</p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{selectedVariation.name}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Generated by {selectedVariation.provider} · {selectedVariation.generatedAt ? new Date(selectedVariation.generatedAt).toLocaleString() : "Date unavailable"}
                </p>
                {selectedVariation.brandIdentity && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    Brand context: {selectedVariation.brandIdentity.businessName} · user supplied
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">
                  {selectedVariation.status || "GENERATED"}
                </span>
                <button
                  type="button"
                  onClick={() => void saveSelectedVariationToAssets()}
                  disabled={
                    savingAsset ||
                    savedVariationIds.includes(selectedVariation.id) ||
                    selectedVariationCopyErrors.length > 0
                  }
                  className="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savedVariationIds.includes(selectedVariation.id)
                    ? "Saved to Assets"
                    : savingAsset
                      ? "Saving..."
                      : "Approve & save to Assets"}
                </button>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div>
                {selectedVariation.media?.url || selectedVariation.url ? (
                  <div className={`${getAspectClass(selectedVariation.aspectRatio)} overflow-hidden rounded-xl bg-slate-100`}>
                    {selectedVariation.kind === "VIDEO" ? (
                      <video
                        src={selectedVariation.media?.url || selectedVariation.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <img
                        src={selectedVariation.media?.url || selectedVariation.url}
                        alt={selectedVariation.name}
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>
                ) : selectedVariation.kind === "VIDEO" && selectedVariation.motionSourceMedia?.url ? (
                  <div>
                    <div className={`${getAspectClass(selectedVariation.aspectRatio)} overflow-hidden rounded-xl bg-slate-100`}>
                      <img src={selectedVariation.motionSourceMedia.url} alt={`${selectedVariation.name} source image`} className="h-full w-full object-cover" />
                    </div>
                    <p className="mt-2 text-xs font-medium text-slate-600">Source image for the motion-video builder</p>
                    {selectedVariation.mediaGenerationError && (
                      <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                        {selectedVariation.mediaGenerationError.provider}: {selectedVariation.mediaGenerationError.message}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => void retryMotionVideo(selectedVariation)}
                      disabled={renderingMotionIds.includes(selectedVariation.id)}
                      className="mt-3 rounded-lg border border-violet-200 px-4 py-2 text-xs font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50"
                    >
                      {renderingMotionIds.includes(selectedVariation.id) ? "Rendering motion video..." : "Retry motion video"}
                    </button>
                    <p className="mt-2 text-xs text-slate-500">Your generated copy is preserved and can still be saved.</p>
                  </div>
                ) : (
                  <div className="flex min-h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    {selectedVariation.mediaGenerationError ? (
                      <>
                        <strong className="text-amber-800">Motion video unavailable</strong>
                        <span className="mt-2 max-w-md text-xs leading-5">{selectedVariation.mediaGenerationError.provider}: {selectedVariation.mediaGenerationError.message}</span>
                        <span className="mt-2 text-xs font-semibold text-emerald-700">Your generated copy is preserved and can still be saved.</span>
                      </>
                    ) : (
                      "No media generated. This variation contains copy only."
                    )}
                  </div>
                )}
                <p className="mt-2 text-[11px] text-slate-500">
                  {getRatioDimensions(selectedVariation.media || selectedVariation.motionSourceMedia)}
                  {selectedVariation.media?.fileSizeBytes
                    ? ` · ${(selectedVariation.media.fileSizeBytes / 1024 / 1024).toFixed(2)} MB`
                    : ""}
                </p>
                {selectedVariation.media?.isPlaceholder && (
                  <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                    This is a development placeholder. It must not be treated as a production creative.
                  </p>
                )}
              </div>

              {!selectedVariation.mediaOnly && (
              <div className="space-y-4">
                <label className="block rounded-xl bg-slate-50 p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Main headline · {selectedVariation.headline.length}/40</span>
                  <textarea
                    rows={2}
                    maxLength={40}
                    value={selectedVariation.headline}
                    onChange={(event) => updateSelectedVariation({ headline: event.target.value })}
                    disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                    className="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-sm font-semibold text-slate-900 outline-none focus:border-violet-400 disabled:bg-slate-100"
                  />
                </label>
                <label className="block rounded-xl bg-slate-50 p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Primary text · {selectedVariation.primaryText.length}/500</span>
                  <textarea
                    rows={4}
                    maxLength={500}
                    value={selectedVariation.primaryText}
                    onChange={(event) => updateSelectedVariation({ primaryText: event.target.value })}
                    disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                    className="mt-2 w-full resize-y rounded-lg border border-slate-200 bg-white p-3 text-sm leading-6 text-slate-700 outline-none focus:border-violet-400 disabled:bg-slate-100"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block rounded-xl bg-slate-50 p-3">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Call to action · {selectedVariation.callToAction.length}/25</span>
                    <input
                      type="text"
                      maxLength={25}
                      value={selectedVariation.callToAction}
                      onChange={(event) => updateSelectedVariation({ callToAction: event.target.value })}
                      disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                      className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm font-semibold text-slate-800 outline-none focus:border-violet-400 disabled:bg-slate-100"
                    />
                  </label>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Aspect ratio</p>
                    <p className="mt-1 text-sm font-semibold text-slate-800">{selectedVariation.aspectRatio}</p>
                  </div>
                </div>
              </div>
              )}
            </div>

            {selectedVariationCopyErrors.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3" role="alert">
                <p className="text-xs font-semibold text-amber-900">Copy needs changes before saving</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[10px] text-amber-800">
                  {selectedVariationCopyErrors.map((message) => <li key={message}>{message}</li>)}
                </ul>
              </div>
            )}
            {assetSaveMessage && (
              <p className="rounded-lg bg-violet-50 p-3 text-xs text-violet-800">
                {assetSaveMessage}
              </p>
            )}

            {/* Google Ads pack */}
            {!selectedVariation.mediaOnly && selectedPlatforms.includes("googleAds") && selectedVariation.googlePack && (
              <div className="space-y-4 rounded-xl border border-blue-200 p-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Google Ads creative pack</p>
                  <h3 className="mt-1 font-bold text-slate-900">{selectedVariation.googlePack.formatLabel}</h3>
                  <p className="mt-1 break-all text-xs text-slate-500">Destination: {selectedVariation.googlePack.finalUrl}</p>
                </div>

                {selectedVariation.googlePack.headlines.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-slate-800">Headlines ({selectedVariation.googlePack.headlines.length})</p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {selectedVariation.googlePack.headlines.map((headline, index) => {
                        const maxLength = selectedVariation.googlePack?.campaignType === "DEMAND_GEN" ? 40 : 30;
                        return (
                          <label key={`${index}-${index}`} className="rounded-lg bg-blue-50 p-3">
                            <span className="text-[10px] text-blue-700">Headline {index + 1} · {headline.length}/{maxLength}</span>
                            <textarea
                              rows={2}
                              maxLength={maxLength}
                              value={headline}
                              onChange={(event) => updateSelectedGooglePackText("headlines", index, event.target.value)}
                              disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                              className="mt-1 w-full resize-y rounded-md border border-blue-100 bg-white p-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(selectedVariation.googlePack.campaignType === "SEARCH" ||
                  selectedVariation.googlePack.displayPath1 ||
                  selectedVariation.googlePack.displayPath2) && (
                  <div className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      Display path 1 · {(selectedVariation.googlePack.displayPath1 ?? "").length}/15
                      <input
                        type="text"
                        maxLength={15}
                        value={selectedVariation.googlePack.displayPath1 ?? ""}
                        onChange={(event) => updateSelectedGooglePack({ displayPath1: event.target.value })}
                        disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                      />
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      Display path 2 · {(selectedVariation.googlePack.displayPath2 ?? "").length}/15
                      <input
                        type="text"
                        maxLength={15}
                        value={selectedVariation.googlePack.displayPath2 ?? ""}
                        onChange={(event) => updateSelectedGooglePack({ displayPath2: event.target.value })}
                        disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                      />
                    </label>
                  </div>
                )}

                {selectedVariation.googlePack.longHeadlines.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-slate-800">Long headlines</p>
                    <div className="mt-2 space-y-2">
                      {selectedVariation.googlePack.longHeadlines.map((headline, index) => (
                        <label key={`${index}-${index}`} className="block rounded-lg bg-slate-50 p-3">
                          <span className="text-[10px] text-slate-500">Long headline {index + 1} · {headline.length}/90 characters</span>
                          <textarea
                            rows={2}
                            maxLength={90}
                            value={headline}
                            onChange={(event) => updateSelectedGooglePackText("longHeadlines", index, event.target.value)}
                            disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                            className="mt-1 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {selectedVariation.googlePack.descriptions.length > 0 && (
                  <div>
                    <p className="text-xs font-bold text-slate-800">Descriptions ({selectedVariation.googlePack.descriptions.length})</p>
                    <div className="mt-2 space-y-2">
                      {selectedVariation.googlePack.descriptions.map((description, index) => (
                        <label key={`${index}-${index}`} className="block rounded-lg bg-slate-50 p-3">
                          <span className="text-[10px] text-slate-500">Description {index + 1} · {description.length}/90 characters</span>
                          <textarea
                            rows={2}
                            maxLength={90}
                            value={description}
                            onChange={(event) => updateSelectedGooglePackText("descriptions", index, event.target.value)}
                            disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                            className="mt-1 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {!!selectedVariation.googleExtensions?.length && (
                  <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3">
                    <p className="text-xs font-bold text-slate-800">
                      Google Ads Callout extensions ({selectedVariation.googleExtensions.length})
                    </p>
                    <p className="mt-1 text-[10px] leading-4 text-slate-500">
                      These are separate Asset Library extension records. They are included when you use the Approve & save to Assets action above.
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {selectedVariation.googleExtensions.map((extension, index) => (
                        <label key={extension.id} className="text-[10px] font-semibold text-slate-600">
                          Callout {index + 1} · {extension.text.length}/25
                          <input
                            type="text"
                            maxLength={25}
                            value={extension.text}
                            onChange={(event) => updateSelectedGoogleCallout(index, event.target.value)}
                            disabled={savingAsset || savedVariationIds.includes(selectedVariation.id) || savedVariationExtensionIds.includes(selectedVariation.id)}
                            className="mt-1 w-full rounded-md border border-blue-200 bg-white p-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-400 disabled:bg-slate-100"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {selectedVariation.googlePack.businessName && (
                  <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                    <strong>Business name supplied:</strong> {selectedVariation.googlePack.businessName}
                  </p>
                )}
                {((selectedVariation.googlePack.squareLogoUrls?.length ?? 0) > 0 ||
                  (selectedVariation.googlePack.landscapeLogoUrls?.length ?? 0) > 0) && (
                  <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                    <p className="text-xs font-bold text-amber-900">AI logo concepts · draft only</p>
                    <p className="text-[10px] leading-4 text-amber-800">These generated concepts are not verified brand logos. Review them and use an approved logo from your Asset Library before publishing.</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(selectedVariation.googlePack.squareLogoUrls ?? []).map((url, index) => (
                        <div key={`square-logo-${index}`}>
                          <p className="mb-1 text-[10px] font-semibold text-slate-600">Square logo concept</p>
                          <img src={url} alt={`Square logo concept ${index + 1}`} className="h-32 w-full rounded-lg bg-white object-contain p-2" />
                        </div>
                      ))}
                      {(selectedVariation.googlePack.landscapeLogoUrls ?? []).map((url, index) => (
                        <div key={`landscape-logo-${index}`}>
                          <p className="mb-1 text-[10px] font-semibold text-slate-600">Landscape logo concept</p>
                          <img src={url} alt={`Landscape logo concept ${index + 1}`} className="h-32 w-full rounded-lg bg-white object-contain p-2" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {selectedVariation.googlePack.imageUrl && (
                  <div className="max-w-md">
                    <p className="mb-2 text-xs font-bold text-slate-800">
                      Google-specific image · {selectedVariation.googlePack.imageAspectRatio || selectedVariation.googleAspectRatio}
                    </p>
                    <img
                      src={selectedVariation.googlePack.imageUrl}
                      alt="Google Ads creative"
                      className="max-h-72 w-full rounded-lg border border-slate-200 object-contain"
                    />
                  </div>
                )}

                {!!selectedVariation.googlePack.validationWarnings?.length && (
                  <div className="rounded-lg bg-amber-50 p-3">
                    <p className="text-xs font-bold text-amber-900">Review required</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-amber-800">
                      {selectedVariation.googlePack.validationWarnings.map((warning, index) => (
                        <li key={`${index}-${warning}`}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {googleCampaignType === "DEMAND_GEN" &&
                  googleDemandGenFormat === "CAROUSEL" &&
                  !generatedAssets.some((asset) => asset.capabilityId === "google-demand-gen-carousel") && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                    This response does not contain individual carousel card media. Add and review each card image and destination separately before using a carousel campaign.
                  </p>
                )}
              </div>
            )}

            {/* Meta Ads pack */}
            {!selectedVariation.mediaOnly && selectedPlatforms.includes("metaAds") && selectedVariation.metaPack && (
              <div className="space-y-4 rounded-xl border border-fuchsia-200 p-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-fuchsia-700">Meta Ads creative pack</p>
                  <h3 className="mt-1 font-bold text-slate-900">{selectedVariation.metaPack.format.replaceAll("_", " ")}</h3>
                  <label className="mt-2 block text-[10px] font-semibold text-slate-600">
                    Meta call to action
                    <input
                      type="text"
                      maxLength={25}
                      value={selectedVariation.metaPack.callToAction}
                      onChange={(event) => updateSelectedMetaPack({ callToAction: event.target.value })}
                      disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                      className="mt-1 w-full max-w-sm rounded-md border border-fuchsia-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-fuchsia-400 disabled:bg-slate-100"
                    />
                  </label>
                  {selectedVariation.metaPack.destinationUrl && (
                    <p className="mt-1 break-all text-xs text-slate-500">Advertiser-supplied destination: {selectedVariation.metaPack.destinationUrl}</p>
                  )}
                  {selectedVariation.metaPack.format === "CAROUSEL" && (
                    <p className="mt-2 rounded-lg bg-amber-50 p-3 text-[10px] leading-4 text-amber-800">
                      Carousel card destination URLs are not generated by AI Studio. Supply and verify a destination URL for every card during campaign setup.
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-xs font-bold text-slate-800">Primary text variations</p>
                  <div className="mt-2 space-y-2">
                    {selectedVariation.metaPack.primaryTexts.map((text, index) => (
                      <label key={`${index}-${index}`} className="block rounded-lg bg-fuchsia-50 p-3">
                        <span className="text-[10px] text-fuchsia-700">Primary text {index + 1} · {text.length}/500</span>
                        <textarea
                          rows={3}
                          maxLength={500}
                          value={text}
                          onChange={(event) => updateSelectedMetaPackText("primaryTexts", index, event.target.value)}
                          disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                          className="mt-1 w-full resize-y rounded-md border border-fuchsia-100 bg-white p-2 text-xs leading-5 text-slate-800 outline-none focus:border-fuchsia-400 disabled:bg-slate-100"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Headlines</p>
                    {selectedVariation.metaPack.headlines.map((headline, index) => (
                      <label key={`${index}-${index}`} className="mt-2 block text-[10px] text-slate-500">
                        Headline {index + 1} · {headline.length}/40
                        <textarea
                          rows={2}
                          maxLength={40}
                          value={headline}
                          onChange={(event) => updateSelectedMetaPackText("headlines", index, event.target.value)}
                          disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                          className="mt-1 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-fuchsia-400 disabled:bg-slate-100"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Descriptions</p>
                    {selectedVariation.metaPack.descriptions.map((description, index) => (
                      <label key={`${index}-${index}`} className="mt-2 block text-[10px] text-slate-500">
                        Description {index + 1} · {description.length}/30
                        <textarea
                          rows={2}
                          maxLength={30}
                          value={description}
                          onChange={(event) => updateSelectedMetaPackText("descriptions", index, event.target.value)}
                          disabled={savingAsset || savedVariationIds.includes(selectedVariation.id)}
                          className="mt-1 w-full resize-y rounded-md border border-slate-200 bg-white p-2 text-xs text-slate-800 outline-none focus:border-fuchsia-400 disabled:bg-slate-100"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {!!selectedVariation.metaPack.validationWarnings?.length && (
                  <div className="rounded-lg bg-amber-50 p-3">
                    <p className="text-xs font-bold text-amber-900">Review required</p>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-amber-800">
                      {selectedVariation.metaPack.validationWarnings.map((warning, index) => (
                        <li key={`${index}-${warning}`}>{warning}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {assetSaveMessage && (
              <p className="rounded-lg bg-violet-50 p-3 text-xs text-violet-800" role="status">
                {assetSaveMessage}
              </p>
            )}
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <strong>Standalone review only:</strong> Saving adds reusable media and copy to your Asset Library. It does not attach assets to a campaign or publish ads.
            </div>
          </section>
        )}
      </section>
    </main>
  );
}

export default Page;
