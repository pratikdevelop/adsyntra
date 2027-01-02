import type { BusinessProfile } from "../../models/business-profile.model.js";
import type { TrustedPersonalizationEvidence } from "../../campaign-templates/campaign-template-personalization.types.js";

export const MAX_MODEL_EVIDENCE_SOURCES = 8;

function profileRetrievedAt(profile: BusinessProfile): string {
  const date = profile.updatedAt instanceof Date
    ? profile.updatedAt
    : new Date(profile.updatedAt);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function addEvidence(
  evidence: TrustedPersonalizationEvidence[],
  source: TrustedPersonalizationEvidence,
): void {
  if (!source.searchableText.trim()) return;
  if (evidence.some((item) => item.id === source.id)) return;
  evidence.push(source);
}

export function buildProfileEvidence(
  profile: BusinessProfile | null,
  request: { businessDescription?: string },
): TrustedPersonalizationEvidence[] {
  const evidence: TrustedPersonalizationEvidence[] = [];
  const retrievedAt = profile ? profileRetrievedAt(profile) : new Date().toISOString();

  if (profile) {
    addEvidence(evidence, {
      id: "profile-business-name",
      type: "BUSINESS_PROFILE",
      kind: "PROFILE_BUSINESS_NAME",
      url: null,
      title: "Saved business profile",
      retrievedAt,
      excerpt: profile.businessName,
      searchableText: profile.businessName,
    });
    addEvidence(evidence, {
      id: "profile-industry",
      type: "BUSINESS_PROFILE",
      kind: "PROFILE_INDUSTRY",
      url: null,
      title: "Saved business profile",
      retrievedAt,
      excerpt: profile.industry?.label ?? "",
      searchableText: profile.industry?.label ?? "",
    });
    addEvidence(evidence, {
      id: "profile-business-model",
      type: "BUSINESS_PROFILE",
      kind: "PROFILE_BUSINESS_MODEL",
      url: null,
      title: "Saved business profile",
      retrievedAt,
      excerpt: profile.businessModel,
      searchableText: profile.businessModel,
    });

    if (profile.description?.trim()) {
      addEvidence(evidence, {
        id: "profile-description",
        type: "BUSINESS_PROFILE",
        kind: "PROFILE_DESCRIPTION",
        url: null,
        title: "Saved business description",
        retrievedAt,
        excerpt: profile.description.trim().slice(0, 500),
        searchableText: profile.description.trim().slice(0, 2_000),
      });
    }

    if (profile.address) {
      const locality = [
        profile.address.locality,
        profile.address.administrativeArea,
        profile.address.countryCode,
      ].filter(Boolean).join(", ");
      if (locality) {
        addEvidence(evidence, {
          id: "profile-registered-address",
          type: "BUSINESS_PROFILE",
          kind: "PROFILE_ADDRESS",
          url: null,
          title: "Registered business address",
          retrievedAt,
          excerpt: locality,
          searchableText: locality,
        });
      }
    }

    (profile.serviceAreas ?? []).slice(0, 20).forEach((area, index) => {
      const value = area.trim();
      if (!value) return;
      addEvidence(evidence, {
        id: `profile-service-area-${index + 1}`,
        type: "BUSINESS_PROFILE",
        kind: "PROFILE_SERVICE_AREA",
        url: null,
        title: "Saved business service area",
        retrievedAt,
        excerpt: value,
        searchableText: value,
      });
    });
  }

  const userDescription = request.businessDescription?.trim();
  if (userDescription && userDescription !== profile?.description?.trim()) {
    addEvidence(evidence, {
      id: "user-business-description",
      type: "USER_INPUT",
      kind: "USER_BUSINESS_DESCRIPTION",
      url: null,
      title: "Description supplied in Template Finder",
      retrievedAt: new Date().toISOString(),
      excerpt: userDescription.slice(0, 500),
      searchableText: userDescription,
    });
  }

  return evidence;
}

export function buildWebsiteEvidence(
  sources: TrustedPersonalizationEvidence[],
): TrustedPersonalizationEvidence[] {
  return sources.slice(0, MAX_MODEL_EVIDENCE_SOURCES);
}

