import assert from "node:assert/strict";
import test from "node:test";
import exampleBlueprint from "./schemas/ai-campaign-blueprint.v1.example.json" with { type: "json" };
import type { BusinessProfile } from "../models/business-profile.model.js";
import type { AiCampaignBlueprint, AiCampaignSetupEvidenceSource } from "./ai-campaign-setup.types.js";
import { GROQ_TEXT_MODEL } from "../types/ai-creative.types.js";
import {
  validateAiCampaignBlueprint,
  validateAiCampaignSetupIntake,
} from "./ai-campaign-setup.validation.js";
import {
  AiCampaignDraftGenerationError,
  estimateGroqInputTokens,
  generateOnboardingAiCampaignDraft,
  mergeAiCampaignBlueprintSection,
  prepareAiCampaignSectionRefinementContext,
} from "./blueprint-generation.service.js";
import {
  AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
  validateAiCampaignBlueprintJsonSchema,
} from "./ai-campaign-setup.schema.js";
import type { WebsiteResearchResult } from "./website-research/website-research.types.js";

function blueprintFixture(): AiCampaignBlueprint {
  const intake = validateAiCampaignSetupIntake({
    businessName: "Acme Demo Store",
    websiteUrl: null,
    industry: "Online retail",
    primaryGoal: "SALES",
    selectedProviders: ["googleAds", "metaAds"],
  });
  const blueprint = structuredClone(exampleBlueprint) as AiCampaignBlueprint;
  return validateAiCampaignBlueprint(blueprint, {
    intake,
    trustedEvidenceSources: blueprint.research.sources,
  });
}

test("canonical blueprint JSON schema accepts the checked-in example and rejects missing or extra fields", () => {
  const valid = validateAiCampaignBlueprintJsonSchema(exampleBlueprint, AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA);
  assert.equal(valid.valid, true, valid.issues.join(" "));

  const missingRequired = structuredClone(exampleBlueprint) as Record<string, unknown>;
  delete missingRequired.strategy;
  const missing = validateAiCampaignBlueprintJsonSchema(missingRequired);
  assert.equal(missing.valid, false);
  assert.ok(missing.issues.some((issue) => issue.includes("$.strategy is required")));

  const extraField = structuredClone(exampleBlueprint) as Record<string, unknown>;
  (extraField.targeting as Record<string, unknown>).unregisteredField = "unexpected";
  const extra = validateAiCampaignBlueprintJsonSchema(extraField);
  assert.equal(extra.valid, false);
  assert.ok(extra.issues.some((issue) => issue.includes("unregisteredField is not an allowed property")));
});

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

type CapturedGroqBody = {
  model: string;
  messages: Array<{ role: string; content: string }>;
  max_completion_tokens: number;
  response_format: unknown;
};

function bodyUserPayload(body: Record<string, unknown>): Record<string, unknown> {
  const request = body as unknown as CapturedGroqBody;
  const userMessage = request.messages.find((message) => message.role === "user");
  assert.ok(userMessage);
  return JSON.parse(userMessage.content) as Record<string, unknown>;
}

function bodyPrompts(body: Record<string, unknown>): { system: string; user: string } {
  const request = body as unknown as CapturedGroqBody;
  const system = request.messages.find((message) => message.role === "system");
  const user = request.messages.find((message) => message.role === "user");
  assert.ok(system && user);
  return { system: system.content, user: user.content };
}

function fakeRefinementPost(
  section: "targeting" | "messaging",
  onBody: (body: Record<string, unknown>) => void,
  onContent?: (content: string) => void,
) {
  return async (_url: string, body: Record<string, unknown>) => {
    onBody(body);
    const userPayload = bodyUserPayload(body);
    const activeIds = userPayload.activeEvidenceSourceIds as string[];
    const responseBlueprint = blueprintFixture();
    if (section === "targeting") {
      responseBlueprint.targeting.keywordThemes = ["Refined audience intent"];
    } else {
      responseBlueprint.messaging.headlines = ["A clearer product headline"];
      responseBlueprint.messaging.evidenceIds = [activeIds[0]!];
    }
    const content = JSON.stringify({ [section]: responseBlueprint[section] });
    onContent?.(content);
    return { data: { choices: [{ finish_reason: "stop", message: { content } }] } };
  };
}

function refinementInput(
  section: "targeting" | "messaging",
  existingBlueprint: AiCampaignBlueprint,
) {
  return {
    profile: profileFixture({
      description: "A furniture business serving homeowners.",
      marketingContext: {
        productOrService: "Custom-made furniture",
        targetCustomer: "Homeowners",
        differentiator: "Made to order",
      },
    }),
    primaryGoal: "SALES",
    selectedProviders: ["googleAds", "metaAds"],
    refinement: {
      section,
      instruction: "Focus on the best-fit customers.",
      existingBlueprint,
    },
  };
}

function assertOnlyRefinedSectionChanged(
  actual: AiCampaignBlueprint,
  original: AiCampaignBlueprint,
  section: "targeting" | "messaging",
): void {
  for (const key of Object.keys(original) as Array<keyof AiCampaignBlueprint>) {
    if (key === section) continue;
    if (key === "research") {
      const { sources: actualSources, ...actualResearch } = actual.research;
      const { sources: originalSources, ...originalResearch } = original.research;
      assert.deepEqual(actualResearch, originalResearch, "research metadata should remain unchanged");
      for (const source of originalSources) {
        assert.ok(actualSources.some((candidate) => candidate.id === source.id), `historical source ${source.id} should remain`);
      }
      continue;
    }
    assert.deepEqual(actual[key], original[key], `${key} should remain unchanged`);
  }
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

test("service-area changes refresh targeting context only, not messaging context", async () => {
  const original = profileFixture();
  const changedProfile = profileFixture({
    monthlyAdBudget: 9000,
    currency: "EUR",
    businessEmail: "different@example.com",
    address: {
      line1: "1 Main Street",
      locality: "Paris",
      countryCode: "FR",
    },
    serviceAreas: ["Indore", "Bhopal"],
  });
  const blueprint = blueprintFixture();

  const targetingBefore = await prepareAiCampaignSectionRefinementContext(original, blueprint, "targeting");
  const targetingAfter = await prepareAiCampaignSectionRefinementContext(changedProfile, blueprint, "targeting");
  const messagingBefore = await prepareAiCampaignSectionRefinementContext(original, blueprint, "messaging");
  const messagingAfter = await prepareAiCampaignSectionRefinementContext(changedProfile, blueprint, "messaging");

  assert.notEqual(targetingBefore.metadata.fingerprint, targetingAfter.metadata.fingerprint);
  assert.equal(messagingBefore.metadata.fingerprint, messagingAfter.metadata.fingerprint);
  assert.deepEqual(
    targetingAfter.profileContext.operationalServiceAreasForSuggestionsOnly,
    ["Bhopal", "Indore"],
  );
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

test("targeting refinement sends only active evidence and changes only targeting", async () => {
  const existing = blueprintFixture();
  const oldSources = Array.from({ length: 8 }, (_, index) =>
    websiteSource(`old-site-${index}`, `https://old-${index}.example/`),
  );
  existing.research.sources.push(...oldSources);
  const original = structuredClone(existing);
  let capturedBody: Record<string, unknown> | undefined;
  let diagnostics: Record<string, unknown> | undefined;
  const input = refinementInput("targeting", existing);
  input.profile = profileFixture({ serviceAreas: ["Indore", "Bhopal"] });
  const generated = await generateOnboardingAiCampaignDraft(
    input,
    {
      groqPost: fakeRefinementPost("targeting", (body) => { capturedBody = body; }),
      onRefinementPromptDiagnostics: (value) => { diagnostics = value as unknown as Record<string, unknown>; },
    },
  );

  assert.ok(capturedBody);
  const request = capturedBody as Record<string, unknown> as CapturedGroqBody;
  const payload = bodyUserPayload(capturedBody as Record<string, unknown>);
  const activeIds = payload.activeEvidenceSourceIds as string[];
  const sentSources = payload.activeEvidenceSources as AiCampaignSetupEvidenceSource[];
  assert.deepEqual(sentSources.map((source) => source.id), activeIds);
  assert.equal(sentSources.some((source) => oldSources.some((old) => old.id === source.id)), false);
  assert.equal(payload.currentValidatedBlueprint, undefined);
  assert.equal(payload.campaignDefaults, undefined);
  assert.equal(payload.providerRecommendations, undefined);
  assert.equal(request.max_completion_tokens, 1_800);
  assert.ok(generated.blueprint.research.sources.some((source) => source.id === oldSources[0]!.id));
  assert.equal(generated.blueprint.targeting.keywordThemes[0], "Refined audience intent");
  assertOnlyRefinedSectionChanged(generated.blueprint, original, "targeting");
  assert.equal(diagnostics?.section, "targeting");
  assert.equal(diagnostics?.activeEvidenceSourceCount, activeIds.length);
  assert.equal(diagnostics?.reservedCompletionTokens, 1_800);
  assert.ok(Number(diagnostics?.estimatedRequestTokens) < 8_000);
  const prompts = bodyPrompts(capturedBody as Record<string, unknown>);
  assert.match(prompts.system, /concrete, high-intent search keyword phrase candidates/i);
  assert.match(prompts.system, /operationalServiceAreasForSuggestionsOnly may be proposed as unconfirmed location suggestions/i);
  assert.match(prompts.user, /operationalServiceAreasForSuggestionsOnly/);
  assert.deepEqual(
    (payload.businessContext as Record<string, unknown>).operationalServiceAreasForSuggestionsOnly,
    ["Bhopal", "Indore"],
  );
  assert.doesNotMatch(prompts.user, /old-site-/);
  assert.ok(estimateGroqInputTokens(prompts.system, prompts.user) < 5_400);
});

test("targeting refinement discards stale expansion suggestions and preserves selected markets", async () => {
  const existing = blueprintFixture();
  const historicalGeoSource = websiteSource(
    "historical-targeting-city",
    "https://previous.example/targeting",
  );
  existing.research.sources.push(historicalGeoSource);
  existing.targeting.includedLocations.push({
    name: "Mumbai",
    countryCode: "IN",
    evidenceIds: [historicalGeoSource.id],
  });
  const original = structuredClone(existing);
  const input = refinementInput("targeting", existing);
  input.profile = profileFixture({
    ...input.profile,
    targetLocations: ["Indore", "M Bhopal"],
  });
  let promptText = "";
  const generated = await generateOnboardingAiCampaignDraft(input, {
      groqPost: async (_url, body) => {
        const payload = bodyUserPayload(body);
        promptText = bodyPrompts(body).user;
        const activeIds = payload.activeEvidenceSourceIds as string[];
        const targeting = blueprintFixture().targeting;
        targeting.includedLocations = ["Mumbai", "Delhi NCR", "Bengaluru", "Hyderabad", "Pune", "Chennai"].map((name) => ({
          name,
          countryCode: "IN",
          evidenceIds: [activeIds[0]!],
        }));
        targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
        const content = JSON.stringify({ targeting });
        return { data: { choices: [{ finish_reason: "stop", message: { content } }] } };
      },
    });
  assert.deepEqual(
    generated.blueprint.targeting.includedLocations.map((location) => location.name),
    ["Indore", "M Bhopal"],
  );
  assert.doesNotMatch(promptText, /historical-targeting-city|previous\.example\/targeting/);
  assert.ok(generated.blueprint.research.sources.some((source) => source.id === historicalGeoSource.id));
  assert.ok(generated.blueprint.targeting.notes.some((note) =>
    note.includes("Mumbai, Delhi NCR, Bengaluru, Hyderabad, Pune, Chennai"),
  ));
  assert.equal(generated.blueprint.targeting.geoStatus, "CONFIRMED_FROM_EVIDENCE");
  assert.deepEqual(existing, original);
});

test("explicit market expansion requires and records provider geographic lookup evidence", async () => {
  const existing = blueprintFixture();
  const input = refinementInput("targeting", existing);
  input.profile = profileFixture({
    ...input.profile,
    targetLocations: ["Indore", "M Bhopal"],
  });
  const generated = await generateOnboardingAiCampaignDraft({
    ...input,
    refinement: {
      ...input.refinement,
      instruction: "Expand the campaign market to include Mumbai.",
    },
  }, {
    groqPost: async (_url, body) => {
      const payload = bodyUserPayload(body);
      const activeIds = payload.activeEvidenceSourceIds as string[];
      const targeting = blueprintFixture().targeting;
      targeting.includedLocations = ["Indore", "M Bhopal", "Mumbai"].map((name) => ({
        name,
        countryCode: null,
        evidenceIds: [activeIds[0]!],
      }));
      targeting.geoStatus = "CONFIRMED_FROM_EVIDENCE";
      const content = JSON.stringify({ targeting });
      return { data: { choices: [{ finish_reason: "stop", message: { content } }] } };
    },
    resolveTargetingLocations: async (names) => {
      assert.ok(names.includes("Mumbai"));
      return [{
        query: "Mumbai",
        name: "Mumbai",
        region: "Maharashtra",
        countryCode: "IN",
        provider: "googleAds",
        resourceId: "geoTargetConstants/1001",
      }];
    },
  });

  assert.deepEqual(
    generated.blueprint.targeting.includedLocations.map((location) => location.name),
    ["Indore", "M Bhopal", "Mumbai"],
  );
  assert.equal(generated.blueprint.targeting.geoStatus, "SUGGESTED_REQUIRES_CONFIRMATION");
  assert.ok(generated.blueprint.research.sources.some((source) =>
    source.id === generated.blueprint.targeting.includedLocations[2]?.evidenceIds[0] &&
    /geographic lookup verified Mumbai/.test(source.summary),
  ));
});

test("messaging refinement succeeds with section-only payload and canonical merged validation", async () => {
  const existing = blueprintFixture();
  existing.research.sources.push(websiteSource("historical-source", "https://previous.example/"));
  const original = structuredClone(existing);
  let capturedBody: Record<string, unknown> | undefined;
  const generated = await generateOnboardingAiCampaignDraft(
    refinementInput("messaging", existing),
    {
      groqPost: fakeRefinementPost("messaging", (body) => { capturedBody = body; }),
    },
  );

  assert.ok(capturedBody);
  const body = capturedBody as Record<string, unknown>;
  const request = body as unknown as CapturedGroqBody;
  const payload = bodyUserPayload(body);
  assert.equal(payload.currentValidatedBlueprint, undefined);
  assert.equal(payload.targeting, undefined);
  assert.equal(payload.strategyContext, undefined);
  assert.equal(payload.campaignDefaults, undefined);
  assert.equal(payload.review, undefined);
  assert.equal(request.max_completion_tokens, 1_800);
  assert.deepEqual(generated.blueprint.messaging.headlines, ["A clearer product headline"]);
  assert.ok(generated.blueprint.research.sources.some((source) => source.id === "historical-source"));
  assertOnlyRefinedSectionChanged(generated.blueprint, original, "messaging");
  const strictSchema = (request.response_format as {
    json_schema?: { name?: string; schema?: { required?: string[]; properties?: Record<string, unknown> } };
  }).json_schema;
  if (/^openai\/gpt-oss-(20b|120b)$/.test(GROQ_TEXT_MODEL)) {
    assert.equal(strictSchema?.name, "ai_campaign_messaging_refinement_v1");
    assert.deepEqual(strictSchema?.schema?.required, ["messaging"]);
    assert.deepEqual(Object.keys(strictSchema?.schema?.properties ?? {}), ["messaging"]);
  }
});

test("repeated refinements do not include or grow with historical evidence", async () => {
  const noHistory = blueprintFixture();
  const withHistory = blueprintFixture();
  withHistory.research.sources.push(...Array.from({ length: 40 }, (_, index) => ({
    ...websiteSource(`historical-${index}`, `https://historical-${index}.example/`),
    summary: "H".repeat(900),
  })));
  const promptSizes: number[] = [];

  for (const blueprint of [noHistory, withHistory]) {
    await generateOnboardingAiCampaignDraft(
      refinementInput("targeting", blueprint),
      {
        groqPost: fakeRefinementPost("targeting", (body) => {
          const prompts = bodyPrompts(body);
          promptSizes.push(prompts.system.length + prompts.user.length);
          assert.doesNotMatch(prompts.user, /historical-\d+\.example|H{20}/);
        }),
      },
    );
  }
  assert.equal(promptSizes[0], promptSizes[1]);
});

test("fabricated evidence IDs fail validation without mutating the saved blueprint", async () => {
  const existing = blueprintFixture();
  const original = structuredClone(existing);
  await assert.rejects(
    generateOnboardingAiCampaignDraft(refinementInput("targeting", existing), {
      groqPost: async () => {
        const targeting = blueprintFixture().targeting;
        targeting.includedLocations = [{
          name: "Invented city",
          countryCode: null,
          evidenceIds: ["fabricated-evidence-id"],
        }];
        targeting.geoStatus = "SUGGESTED_REQUIRES_CONFIRMATION";
        const content = JSON.stringify({ targeting });
        return { data: { choices: [{ finish_reason: "stop", message: { content } }] } };
      },
    }),
    (error: unknown) => error instanceof AiCampaignDraftGenerationError && error.statusCode === 502,
  );
  assert.deepEqual(existing, original);
});

test("Groq 413 returns a refinement-specific error and leaves the saved blueprint untouched", async () => {
  const existing = blueprintFixture();
  const original = structuredClone(existing);
  await assert.rejects(
    generateOnboardingAiCampaignDraft(refinementInput("messaging", existing), {
      groqPost: async () => {
        throw Object.assign(new Error("Groq TPM window exceeded."), {
          isAxiosError: true,
          response: { status: 413, data: { message: "Too many tokens." } },
        });
      },
    }),
    (error: unknown) => error instanceof AiCampaignDraftGenerationError &&
      error.statusCode === 413 &&
      /Shorten the refinement instruction/.test(error.message),
  );
  assert.deepEqual(existing, original);
});

test("initial full-draft generation keeps its complete prompt and token reservation", async () => {
  const profile = profileFixture();
  let capturedBody: Record<string, unknown> | undefined;
  const generated = await generateOnboardingAiCampaignDraft(
    {
      profile,
      primaryGoal: "SALES",
      selectedProviders: ["googleAds", "metaAds"],
    },
    {
      groqPost: async (_url, body) => {
        capturedBody = body;
        const userPayload = bodyUserPayload(body);
        const blueprint = blueprintFixture();
        blueprint.research.sources = userPayload.trustedEvidenceSources as AiCampaignSetupEvidenceSource[];
        const content = JSON.stringify(blueprint);
        return { data: { choices: [{ finish_reason: "stop", message: { content } }] } };
      },
    },
  );

  assert.ok(capturedBody);
  const request = capturedBody as unknown as CapturedGroqBody;
  const prompts = bodyPrompts(capturedBody as Record<string, unknown>);
  assert.equal(request.max_completion_tokens, 4_500);
  assert.match(prompts.system, /Campaign taxonomy/);
  assert.match(prompts.system, /campaignDefaults/);
  assert.equal(generated.metadata.promptVersion, "2.0.0");
});
