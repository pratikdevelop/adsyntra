import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "./schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import type { BusinessProfile } from "../models/business-profile.model.js";
import type { AiCampaignBlueprint, AiCampaignSetupEvidenceSource } from "./ai-campaign-setup.types.js";
import {
  mergeAiCampaignBlueprintSection,
  prepareAiCampaignSectionRefinementContext,
} from "./blueprint-generation.service.js";
import type { WebsiteResearchResult } from "./website-research/website-research.types.js";

function blueprintFixture(): AiCampaignBlueprint {
  return structuredClone(exampleBlueprint) as AiCampaignBlueprint;
}

function profileFixture(overrides: Partial<BusinessProfile> = {}): BusinessProfile {
  return {
    clerkUserId: "user-1",
    businessName: "Acme Demo Store",
    industry: { code: "RETAIL", label: "Online retail" },
    businessModel: "ONLINE_ONLY",
    businessEmail: "owner@example.com",
    countryCode: "US",
    serviceAreas: [],
    timezone: "America/Los_Angeles",
    currency: "USD",
    targetLocations: [],
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function websiteSource(id: string, url: string): AiCampaignSetupEvidenceSource {
  return {
    id,
    kind: "WEBSITE_HOME",
    url,
    title: "Current site",
    retrievedAt: "2026-01-02T00:00:00.000Z",
    summary: "Current website evidence.",
    trustLevel: "MEDIUM",
  };
}

function websiteResult(url: string, source: AiCampaignSetupEvidenceSource): WebsiteResearchResult {
  return {
    status: "COMPLETE",
    websiteUrl: url,
    retrievedAt: "2026-01-03T00:00:00.000Z",
    robots: {
      status: "ALLOWED",
      url,
      message: "Research completed.",
      sitemapUrls: [],
    },
    pages: [],
    evidenceSources: [source],
    limitations: [],
  };
}

test("unchanged context reuses its stable source and preserves historical evidence", async () => {
  const blueprint = blueprintFixture();
  const initialSources = structuredClone(blueprint.research.sources);
  const now = () => new Date("2026-01-04T00:00:00.000Z");
  const first = await prepareAiCampaignSectionRefinementContext(
    profileFixture(),
    blueprint,
    "targeting",
    { now },
  );
  const second = await prepareAiCampaignSectionRefinementContext(
    profileFixture(),
    first.blueprint,
    "targeting",
    { now: () => new Date("2026-01-05T00:00:00.000Z") },
  );

  assert.equal(first.metadata.fingerprint, second.metadata.fingerprint);
  assert.equal(first.metadata.evidenceSourceId, second.metadata.evidenceSourceId);
  assert.deepEqual(second.trustedEvidenceSources.slice(0, initialSources.length), initialSources);
  assert.equal(
    second.trustedEvidenceSources.filter((source) => source.id === first.metadata.evidenceSourceId).length,
    1,
  );
});

test("unrelated budget, currency, contact, address, and service-area changes do not alter section fingerprints", async () => {
  const original = profileFixture();
  const unrelatedChanges = profileFixture({
    monthlyAdBudget: 9000,
    currency: "EUR",
    businessEmail: "different@example.com",
    address: {
      line1: "1 Main Street",
      locality: "Paris",
      countryCode: "FR",
    },
    serviceAreas: ["France"],
  });
  const blueprint = blueprintFixture();

  for (const section of ["targeting", "messaging"] as const) {
    const before = await prepareAiCampaignSectionRefinementContext(original, blueprint, section);
    const after = await prepareAiCampaignSectionRefinementContext(unrelatedChanges, blueprint, section);
    assert.equal(before.metadata.fingerprint, after.metadata.fingerprint);
  }
});

test("targeting snapshots include explicit campaign locations but messaging snapshots do not", async () => {
  const blueprint = blueprintFixture();
  const base = profileFixture();
  const selectedLocation = profileFixture({ targetLocations: ["United States"] });
  const targetingBefore = await prepareAiCampaignSectionRefinementContext(base, blueprint, "targeting");
  const targetingAfter = await prepareAiCampaignSectionRefinementContext(selectedLocation, blueprint, "targeting");
  const messagingBefore = await prepareAiCampaignSectionRefinementContext(base, blueprint, "messaging");
  const messagingAfter = await prepareAiCampaignSectionRefinementContext(selectedLocation, blueprint, "messaging");

  assert.notEqual(targetingBefore.metadata.fingerprint, targetingAfter.metadata.fingerprint);
  assert.equal(messagingBefore.metadata.fingerprint, messagingAfter.metadata.fingerprint);
  assert.match(
    targetingAfter.trustedEvidenceSources.find((source) => source.id === targetingAfter.metadata.evidenceSourceId)?.summary ?? "",
    /explicitly selected campaign target locations/i,
  );
});

test("messaging snapshots refresh for product and differentiator changes", async () => {
  const blueprint = blueprintFixture();
  const original = await prepareAiCampaignSectionRefinementContext(profileFixture(), blueprint, "messaging");
  const changedProfile = profileFixture({
    marketingContext: {
      productOrService: "Custom-made furniture",
      differentiator: "Made to order",
    },
  });
  const changed = await prepareAiCampaignSectionRefinementContext(changedProfile, blueprint, "messaging");

  assert.notEqual(original.metadata.fingerprint, changed.metadata.fingerprint);
  assert.match(
    changed.trustedEvidenceSources.find((source) => source.id === changed.metadata.evidenceSourceId)?.summary ?? "",
    /Custom-made furniture/,
  );
});

test("legacy drafts without context metadata can be safely refined", async () => {
  const legacyBlueprint = blueprintFixture();
  const result = await prepareAiCampaignSectionRefinementContext(
    profileFixture(),
    legacyBlueprint,
    "messaging",
  );

  assert.equal(result.metadata.schemaVersion, 1);
  assert.ok(result.trustedEvidenceSources.some((source) => source.id === result.metadata.evidenceSourceId));
});

test("a changed business identity is rejected instead of reusing the old blueprint", async () => {
  await assert.rejects(
    prepareAiCampaignSectionRefinementContext(
      profileFixture({ businessName: "Different business" }),
      blueprintFixture(),
      "targeting",
    ),
    /different business name/,
  );
});

test("website changes retain old evidence but activate only research for the current website", async () => {
  const blueprint = blueprintFixture();
  blueprint.businessProfile.websiteUrl = "https://old.example";
  const oldSource = websiteSource("old-website-source", "https://old.example/");
  blueprint.research.sources.push(oldSource);
  const currentSource = websiteSource("website-page-001", "https://new.example/");
  let researchedUrl: string | null = null;
  const result = await prepareAiCampaignSectionRefinementContext(
    profileFixture({ websiteUrl: "https://new.example" }),
    blueprint,
    "messaging",
    {
      now: () => new Date("2026-01-04T00:00:00.000Z"),
      research: async (url) => {
        researchedUrl = url;
        return websiteResult("https://new.example", currentSource);
      },
    },
  );

  assert.equal(researchedUrl, "https://new.example");
  assert.ok(result.trustedEvidenceSources.some((source) => source.id === oldSource.id));
  assert.equal(result.activeEvidenceSourceIds.includes(oldSource.id), false);
  assert.ok(result.activeEvidenceSourceIds.some((id) => id.startsWith("website-")));
  assert.equal(result.blueprint.businessProfile.websiteUrl, "https://new.example");
  assert.ok(result.blueprint.research.sources.some((source) => source.id === oldSource.id));
});

test("section merge changes only the requested section", () => {
  const existing = blueprintFixture();
  const targeting = structuredClone(existing.targeting);
  targeting.keywordThemes = ["Updated theme"];
  const merged = mergeAiCampaignBlueprintSection(existing, "targeting", targeting) as AiCampaignBlueprint;

  assert.deepEqual(merged.targeting, targeting);
  for (const key of Object.keys(existing) as Array<keyof AiCampaignBlueprint>) {
    if (key === "targeting") continue;
    assert.deepEqual(merged[key], existing[key], `${key} should remain unchanged`);
  }
  assert.deepEqual(existing.targeting.keywordThemes, []);
});
