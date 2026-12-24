export type OnboardingCampaignAssetReference = {
  assetId: string;
  platform: "googleAds" | "metaAds";
  capabilityId: string;
  requirementId: string;
  role:
    | "PRIMARY_IMAGE"
    | "LANDSCAPE_IMAGE"
    | "SQUARE_IMAGE"
    | "PORTRAIT_IMAGE"
    | "CAROUSEL_CARD_IMAGE"
    | "LOGO";
  assetIndex: number;
  targetId?: string;
};

export type OnboardingAssetLibraryEntry = {
  id: string;
  name: string;
  kind: string;
  contentUrl?: string | null;
  platformTargets?: string[];
  aspectRatio?: string;
  width?: number | null;
  height?: number | null;
  mimeType?: string | null;
  origin?: string;
  reviewStatus?: string;
};

const requirementSpecs: Record<
  string,
  { role: OnboardingCampaignAssetReference["role"]; ratios: number[] }
> = {
  "googleAds:google-performance-max-asset-group:google-pmax-logo-images": {
    role: "LOGO",
    ratios: [1],
  },
  "googleAds:google-performance-max-asset-group:google-pmax-landscape-images": {
    role: "LANDSCAPE_IMAGE",
    ratios: [1.91],
  },
  "googleAds:google-performance-max-asset-group:google-pmax-square-images": {
    role: "SQUARE_IMAGE",
    ratios: [1],
  },
  "googleAds:google-display-responsive-display:google-display-landscape-images": {
    role: "LANDSCAPE_IMAGE",
    ratios: [1.91],
  },
  "googleAds:google-display-responsive-display:google-display-square-images": {
    role: "SQUARE_IMAGE",
    ratios: [1],
  },
  "googleAds:google-demand-gen-single-image:google-demand-gen-landscape-images": {
    role: "LANDSCAPE_IMAGE",
    ratios: [1.91],
  },
  "googleAds:google-demand-gen-single-image:google-demand-gen-square-images": {
    role: "SQUARE_IMAGE",
    ratios: [1],
  },
  "googleAds:google-demand-gen-single-image:google-demand-gen-portrait-images": {
    role: "PORTRAIT_IMAGE",
    ratios: [0.8],
  },
  "googleAds:google-demand-gen-carousel:google-demand-gen-carousel-card-images": {
    role: "CAROUSEL_CARD_IMAGE",
    ratios: [1],
  },
  "metaAds:meta-single-image:meta-single-primary-image": {
    role: "PRIMARY_IMAGE",
    ratios: [1, 0.8, 1.91, 9 / 16],
  },
  "metaAds:meta-carousel:meta-carousel-card-images": {
    role: "CAROUSEL_CARD_IMAGE",
    ratios: [1],
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function shouldRunDefaultCampaignAssetSelection(
  isOnboardingAiDraft: boolean,
  onboardingAssetAttachmentDone: boolean,
): boolean {
  return !isOnboardingAiDraft || onboardingAssetAttachmentDone;
}

export function readOnboardingCampaignAssetReferences(
  value: unknown,
): OnboardingCampaignAssetReference[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.assetId !== "string" ||
      !item.assetId.trim() ||
      (item.platform !== "googleAds" && item.platform !== "metaAds") ||
      typeof item.capabilityId !== "string" ||
      typeof item.requirementId !== "string" ||
      typeof item.role !== "string" ||
      ![
        "PRIMARY_IMAGE",
        "LANDSCAPE_IMAGE",
        "SQUARE_IMAGE",
        "PORTRAIT_IMAGE",
        "CAROUSEL_CARD_IMAGE",
        "LOGO",
      ].includes(item.role) ||
      typeof item.assetIndex !== "number" ||
      !Number.isInteger(item.assetIndex) ||
      item.assetIndex < 0
    ) {
      return [];
    }

    return [{
      assetId: item.assetId.trim(),
      platform: item.platform,
      capabilityId: item.capabilityId,
      requirementId: item.requirementId,
      role: item.role as OnboardingCampaignAssetReference["role"],
      assetIndex: item.assetIndex,
      ...(typeof item.targetId === "string" && item.targetId.trim()
        ? { targetId: item.targetId.trim() }
        : {}),
    }];
  });
}

function getNumericAspectRatio(asset: OnboardingAssetLibraryEntry): number | null {
  const fromDimensions =
    typeof asset.width === "number" &&
    asset.width > 0 &&
    typeof asset.height === "number" &&
    asset.height > 0
      ? asset.width / asset.height
      : null;
  if (fromDimensions !== null) return fromDimensions;

  const parts = asset.aspectRatio?.split(":").map(Number);
  return parts?.length === 2 &&
    parts.every((part) => Number.isFinite(part) && part > 0)
    ? parts[0] / parts[1]
    : null;
}

export function resolveDefaultCampaignAssetReferences(
  library: OnboardingAssetLibraryEntry[],
  config: {
    platforms: Array<"googleAds" | "metaAds">;
    googleCampaignType: string;
    googleDemandGenFormat: string;
    metaCreativeFormat: "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL";
    metaDestinationType: string;
  },
): OnboardingCampaignAssetReference[] {
  const references: OnboardingCampaignAssetReference[] = [];
  const selectedAssetIds = new Set<string>();
  const add = (
    platform: OnboardingCampaignAssetReference["platform"],
    capabilityId: string,
    requirementId: string,
    count: number,
    allowedKinds: string[] = ["IMAGE"],
  ) => {
    if (!config.platforms.includes(platform)) return;
    const spec = requirementSpecs[`${platform}:${capabilityId}:${requirementId}`];
    if (!spec) return;
    const candidates = library.filter((asset) => {
      if (
        !allowedKinds.includes(asset.kind) ||
        !asset.contentUrl ||
        (asset.platformTargets?.length &&
          !asset.platformTargets.includes(platform)) ||
        selectedAssetIds.has(asset.id)
      ) {
        return false;
      }
      if (
        asset.kind === "LOGO" &&
        asset.origin === "AI_STUDIO" &&
        asset.reviewStatus !== "APPROVED"
      ) {
        return false;
      }
      const ratio = getNumericAspectRatio(asset);
      return ratio !== null &&
        spec.ratios.some((expected) => Math.abs(ratio / expected - 1) <= 0.08);
    });

    for (const [assetIndex, asset] of candidates.slice(0, count).entries()) {
      selectedAssetIds.add(asset.id);
      references.push({
        assetId: asset.id,
        platform,
        capabilityId,
        requirementId,
        role: spec.role,
        assetIndex,
      });
    }
  };

  if (config.googleCampaignType === "PERFORMANCE_MAX") {
    add(
      "googleAds",
      "google-performance-max-asset-group",
      "google-pmax-logo-images",
      1,
      ["LOGO"],
    );
    add(
      "googleAds",
      "google-performance-max-asset-group",
      "google-pmax-landscape-images",
      2,
    );
    add(
      "googleAds",
      "google-performance-max-asset-group",
      "google-pmax-square-images",
      3,
    );
  } else if (config.googleCampaignType === "DISPLAY") {
    add("googleAds", "google-display-responsive-display", "google-display-landscape-images", 1);
    add("googleAds", "google-display-responsive-display", "google-display-square-images", 1);
  } else if (config.googleCampaignType === "DEMAND_GEN") {
    if (config.googleDemandGenFormat === "CAROUSEL") {
      const available = library.filter((asset) =>
        asset.kind === "IMAGE" &&
        Boolean(asset.contentUrl) &&
        (!asset.platformTargets?.length ||
          asset.platformTargets.includes("googleAds")) &&
        requirementSpecs["googleAds:google-demand-gen-carousel:google-demand-gen-carousel-card-images"]
          .ratios.some((expected) => {
            const ratio = getNumericAspectRatio(asset);
            return ratio !== null && Math.abs(ratio / expected - 1) <= 0.08;
          }),
      );
      if (available.length >= 2) {
        add("googleAds", "google-demand-gen-carousel", "google-demand-gen-carousel-card-images", 5);
      }
    } else if (config.googleDemandGenFormat === "MULTI_ASSET") {
      add("googleAds", "google-demand-gen-single-image", "google-demand-gen-landscape-images", 1);
      add("googleAds", "google-demand-gen-single-image", "google-demand-gen-square-images", 1);
      add("googleAds", "google-demand-gen-single-image", "google-demand-gen-portrait-images", 1);
    }
  }

  if (config.metaCreativeFormat === "SINGLE_IMAGE") {
    add("metaAds", "meta-single-image", "meta-single-primary-image", 1);
  } else if (
    config.metaCreativeFormat === "CAROUSEL" &&
    config.metaDestinationType === "WEBSITE"
  ) {
    const available = library.filter((asset) =>
      asset.kind === "IMAGE" &&
      Boolean(asset.contentUrl) &&
      (!asset.platformTargets?.length ||
        asset.platformTargets.includes("metaAds")) &&
      ["image/jpeg", "image/png"].includes(String(asset.mimeType ?? "").toLowerCase()) &&
      requirementSpecs["metaAds:meta-carousel:meta-carousel-card-images"]
        .ratios.some((expected) => {
          const ratio = getNumericAspectRatio(asset);
          return ratio !== null && Math.abs(ratio / expected - 1) <= 0.08;
        }),
    );
    if (available.length >= 2) {
      add("metaAds", "meta-carousel", "meta-carousel-card-images", 5);
    }
  }

  return references;
}

export function resolveOnboardingCampaignAssets(
  references: OnboardingCampaignAssetReference[],
  library: OnboardingAssetLibraryEntry[],
  metaCreativeFormat: "SINGLE_IMAGE" | "SINGLE_VIDEO" | "CAROUSEL",
) {
  const assetsById = new Map(library.map((asset) => [asset.id, asset]));
  const accepted: Array<{
    reference: OnboardingCampaignAssetReference;
    asset: OnboardingAssetLibraryEntry;
  }> = [];
  const rejected: Array<{ assetId: string; reason: string }> = [];

  for (const reference of references) {
    const key = `${reference.platform}:${reference.capabilityId}:${reference.requirementId}`;
    const spec = requirementSpecs[key];
    const asset = assetsById.get(reference.assetId);

    if (!spec || reference.role !== spec.role) {
      rejected.push({ assetId: reference.assetId, reason: "unsupported campaign asset requirement" });
      continue;
    }
    const isPmaxLogo =
      reference.capabilityId === "google-performance-max-asset-group" &&
      reference.requirementId === "google-pmax-logo-images";
    if (
      !asset ||
      !asset.contentUrl ||
      (asset.kind !== "IMAGE" && !(isPmaxLogo && asset.kind === "LOGO"))
    ) {
      rejected.push({ assetId: reference.assetId, reason: "asset is missing from the current private Asset Library" });
      continue;
    }
    if (
      isPmaxLogo &&
      asset.origin === "AI_STUDIO" &&
      asset.reviewStatus !== "APPROVED"
    ) {
      rejected.push({ assetId: reference.assetId, reason: "AI-generated PMax logos must be approved first" });
      continue;
    }
    if (asset.platformTargets?.length && !asset.platformTargets.includes(reference.platform)) {
      rejected.push({ assetId: reference.assetId, reason: "asset is not enabled for its campaign platform" });
      continue;
    }
    const aspectRatio = getNumericAspectRatio(asset);
    if (
      aspectRatio === null ||
      !spec.ratios.some((expected) => Math.abs(aspectRatio / expected - 1) <= 0.08)
    ) {
      rejected.push({ assetId: reference.assetId, reason: "asset dimensions do not match the saved campaign requirement" });
      continue;
    }
    if (
      reference.capabilityId === "meta-single-image" &&
      metaCreativeFormat !== "SINGLE_IMAGE"
    ) {
      rejected.push({ assetId: reference.assetId, reason: "saved Meta creative is not a single-image format" });
      continue;
    }
    if (
      reference.capabilityId === "meta-carousel" &&
      metaCreativeFormat !== "CAROUSEL"
    ) {
      rejected.push({ assetId: reference.assetId, reason: "saved Meta creative is not a carousel format" });
      continue;
    }
    if (
      reference.capabilityId === "meta-carousel" &&
      !["image/jpeg", "image/png"].includes(String(asset.mimeType ?? "").toLowerCase())
    ) {
      rejected.push({ assetId: reference.assetId, reason: "Meta carousel cards require JPEG or PNG images" });
      continue;
    }
    accepted.push({ reference, asset });
  }

  const ordered = [...accepted].sort((left, right) =>
    left.reference.platform.localeCompare(right.reference.platform) ||
    left.reference.capabilityId.localeCompare(right.reference.capabilityId) ||
    left.reference.requirementId.localeCompare(right.reference.requirementId) ||
    left.reference.assetIndex - right.reference.assetIndex ||
    left.reference.assetId.localeCompare(right.reference.assetId),
  );
  const metaSingleImage = ordered
    .filter(({ reference }) => reference.capabilityId === "meta-single-image")
    .sort((left, right) => {
      const leftRatio = getNumericAspectRatio(left.asset) ?? 0;
      const rightRatio = getNumericAspectRatio(right.asset) ?? 0;
      return Math.abs(leftRatio - 1) - Math.abs(rightRatio - 1);
    })[0]?.asset.id ?? null;
  const metaCarouselCards = ordered
    .filter(({ reference }) => reference.capabilityId === "meta-carousel")
    .slice(0, 5)
    .map(({ reference, asset }) => ({
      assetId: asset.id,
      headline: asset.name.slice(0, 100),
      assetIndex: reference.assetIndex,
    }))
    .sort((left, right) => left.assetIndex - right.assetIndex);

  return {
    accepted: ordered,
    rejected,
    metaSingleImage,
    metaCarouselCards,
  };
}
