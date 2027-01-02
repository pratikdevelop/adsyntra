import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCampaignInsightAiContext,
  buildCampaignInsightEvidenceCatalog,
  buildCampaignInsightResearchPlan,
  buildDeterministicCampaignInsightFallback,
  generateCampaignInsightNarrative,
  validateCampaignInsightNarrative,
} from "./campaign-insights.ai.js";
import { setAiModelTransportForTests } from "../ai/ai-model.adapter.js";
import { clearAiGatewayStateForTests } from "../ai/ai-gateway.js";
import { buildCampaignInsightDemoAnalysis } from "./campaign-insights.demo.js";
import {
  analyzeCampaignPerformance,
  type CampaignInsightSnapshot,
} from "./campaign-insights.analysis.js";
import {
  buildCampaignInsightSegmentAnalysis,
  type CampaignInsightSegmentSource,
} from "./campaign-insights.segments.js";


const period = (since: string, until: string) => ({
  since, until, timezone: "Asia/Kolkata", currency: "INR",
  attributionSetting: "provider-default",
  source: { endpoint: "Google Ads API GoogleAdsService.Search", metricLevel: "campaign" as const, apiVersion: "v26", attributionReportTime: null },
  freshness: "fresh" as const,
  fetchedAt: "2026-12-24T00:00:00.000Z",
});
function snapshot(overrides: Partial<CampaignInsightSnapshot> = {}): CampaignInsightSnapshot {
  return {
    provider: "googleAds", accountId: "1234567890", campaignId: "campaign-1",
    campaignName: "Search campaign", objective: "SALES",
    metrics: { spend: 1000, impressions: 5000, reach: 4200, frequency: 1.2, clicks: 300, linkClicks: 250, ctr: 6, cpm: 200, cpc: 3.33, conversions: 20, conversionValue: 4000, cpa: 50, roas: 4 },
    period: period("2026-12-08", "2026-12-14"), partial: false, limitations: [], ...overrides,
  };
}
const analysis = analyzeCampaignPerformance(
  snapshot({ metrics: { ...snapshot().metrics, ctr: 4.5 } }),
  snapshot({ period: period("2026-12-01", "2026-12-07") }),
);

test("AI narrative validator accepts explanations tied to every deterministic finding", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "Click-through rate decreased in the current period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);
  assert.ok(result);
  assert.equal(result.explanations[0]?.findingId, finding.id);
});

test("AI-supplied executive summary is replaced with deterministic evidence text", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "Sales increased by 500% and this ad is guaranteed to convert.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);

  assert.ok(result);
  assert.notEqual(result.executiveSummary, "Sales increased by 500% and this ad is guaranteed to convert.");
  assert.ok(result.executiveSummary.includes(finding.title));
  assert.ok(!result.executiveSummary.includes("500%"));
});

test("AI explanations with invented numbers, causal claims or mismatched currency fall back to deterministic findings", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The measured click-through rate changed in the selected period.",
    explanations: [{
      findingId: finding.id,
      explanation: "CTR fell by 500% because competitors changed their bids.",
      uncertainty: "This explanation is certain.",
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.explanations[0]?.explanation, finding.summary);
  assert.equal(result.explanations[0]?.uncertainty, finding.limitation);

  const wrongCurrency = validateCampaignInsightNarrative({
    executiveSummary: "The measured cost per conversion changed in the selected period.",
    explanations: [{
      findingId: finding.id,
      explanation: "CTR is 4.5% and the reported rate was $4.5.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  }, analysis);
  assert.ok(wrongCurrency);
  assert.equal(wrongCurrency.explanations[0]?.explanation, finding.summary);
});

test("deterministic executive summary identifies measured segment leaders", () => {
  const source = (dimension: string, key: string, label: string, row: Record<string, unknown>): CampaignInsightSegmentSource => ({
    dimension,
    endpoint: "Google Ads API test fixture",
    status: "available",
    rows: [{ key, label, row }],
  });
  const empty = (): CampaignInsightSegmentSource[] => [];
  const segments = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: snapshot().metrics,
    currentSources: {
      placement: [source("placement", "youtube", "YouTube", {
        metrics: { impressions: 4_000, clicks: 200, costMicros: 100_000_000, conversions: 10, conversionsValue: 800 },
      })],
      audience: [
        source("age", "25_34", "25–34", {
          metrics: { impressions: 3_000, clicks: 150, costMicros: 50_000_000, conversions: 8, conversionsValue: 600 },
        }),
        source("gender", "FEMALE", "Female", {
          metrics: { impressions: 2_500, clicks: 140, costMicros: 30_000_000, conversions: 7, conversionsValue: 450 },
        }),
      ],
      device: [source("device", "MOBILE", "Mobile", {
        metrics: { impressions: 5_000, clicks: 250, costMicros: 80_000_000, conversions: 9, conversionsValue: 700 },
      })],
      keyword: [source("keyword", "minimal-decor", "minimal decor (exact)", {
        metrics: { impressions: 2_000, clicks: 100, costMicros: 40_000_000, conversions: 6, conversionsValue: 500 },
      })],
    },
    previousSources: {
      placement: empty(),
      audience: empty(),
      device: empty(),
      keyword: empty(),
    },
  });
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report includes provider-backed segment performance.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The metrics do not establish the cause of the result.",
    }],
  }, { ...analysis, segments });

  assert.ok(result);
  assert.ok(result.executiveSummary.includes("Highest measured placement segment: YouTube"));
  assert.ok(result.executiveSummary.includes("Highest measured age audience segment: 25–34"));
  assert.ok(result.executiveSummary.includes("Highest measured gender audience segment: Female"));
  assert.ok(result.executiveSummary.includes("Highest measured device segment: Mobile"));
  assert.ok(result.executiveSummary.includes("Highest measured keyword segment: minimal decor"));
  assert.ok(result.executiveSummary.includes("not proof of its cause"));
});

test("AI narrative validator rejects invented, missing, duplicate or unbounded finding references", () => {
  const finding = analysis.findings[0]!;
  const base = {
    executiveSummary: "Click-through rate decreased in the current period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured click-through rate is lower than the comparison period.",
      uncertainty: "The metrics do not identify the cause of the change.",
    }],
  };
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [{ ...base.explanations[0], findingId: "invented" }] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, explanations: [base.explanations[0], base.explanations[0]] }, analysis), null);
  assert.equal(validateCampaignInsightNarrative({ ...base, executiveSummary: "x".repeat(701) }, analysis), null);
});





test("AI narrative accepts uncertainty notes above the former strict 100-character cap", () => {
  const finding = analysis.findings[0]!;
  const uncertainty = "The observed change may also reflect seasonality, attribution differences, or another factor not available in this report.";
  assert.ok(uncertainty.length > 100);
  const result = validateCampaignInsightNarrative({
    executiveSummary: "CTR declined in the selected reporting period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured CTR is lower than the comparison period.",
      uncertainty,
    }],
    deepAnalysis: {
      overallAssessment: "The selected period shows a measured CTR decline.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);
  assert.ok(result);
  assert.equal(result.explanations[0]?.uncertainty, uncertainty);
});

test("AI response validator reconstructs deterministic fields when the model omits them", () => {
  const result = validateCampaignInsightNarrative({
    deepAnalysis: {
      overallAssessment: "CTR declined in the selected comparison period.",
      keyDrivers: [],
      hypotheses: [],
    },
    recommendations: [],
  }, analysis);
  assert.ok(result);
  assert.equal(result.executiveSummary.includes(analysis.findings[0]!.title), true);
  assert.equal(result.explanations.length, analysis.findings.length);
  assert.equal(result.deepAnalysis.researchPlan.length, 4);
});

test("research plan is built deterministically for the selected ad provider", () => {
  const googlePlan = buildCampaignInsightResearchPlan(analysis);
  assert.equal(googlePlan.length, 4);
  assert.ok(googlePlan.some((item) => item.sourceKey === "google_change_history"));
  assert.ok(googlePlan.some((item) => item.sourceKey === "google_auction_insights"));
  assert.ok(googlePlan.every((item) => item.status && item.sourceLabel));

  const metaCurrent = snapshot({ provider: "metaAds", accountId: "meta-account", campaignId: "meta-campaign" });
  const metaPrevious = snapshot({
    provider: "metaAds",
    accountId: "meta-account",
    campaignId: "meta-campaign",
    period: period("2026-12-01", "2026-12-07"),
  });
  const metaPlan = buildCampaignInsightResearchPlan(analyzeCampaignPerformance(metaCurrent, metaPrevious));
  assert.equal(metaPlan.length, 4);
  assert.ok(metaPlan.some((item) => item.sourceKey === "meta_insights_breakdowns"));
  assert.ok(metaPlan.some((item) => item.sourceKey === "meta_creative_asset_breakdowns"));
  assert.equal(metaPlan.some((item) => item.sourceKey.startsWith("google_")), false);
});

test("generate analysis falls back to deterministic results when the model provider fails", async () => {
  setAiModelTransportForTests(async () => {
    throw new Error("Simulated provider truncation or unavailable model");
  });
  try {
    const result = await generateCampaignInsightNarrative(analysis, { userId: "test-user" });
    assert.equal(result.model, "deterministic-fallback");
    assert.equal(result.explanations.length, analysis.findings.length);
    assert.equal(result.deepAnalysis.researchPlan.length, 4);
  } finally {
    setAiModelTransportForTests(null);
  }
});

let captureUserCounter = 0;

async function captureNarrativeTransportRequest(model: string | undefined) {
  // The capture transport throws on purpose. Three consecutive failures would open the gateway's
  // circuit breaker and hide later requests, so start and finish with clean gateway state.
  clearAiGatewayStateForTests();
  const previousModel = process.env.AI_TEXT_MODEL;
  if (model === undefined) delete process.env.AI_TEXT_MODEL;
  else process.env.AI_TEXT_MODEL = model;
  let captured: { maxTokens: number; maxTokenField: string; reasoning?: unknown; model: string; responseFormat?: unknown } | null = null;
  setAiModelTransportForTests(async (request) => {
    captured = request;
    throw new Error("Capture only: no provider call in tests");
  });
  try {
    // A fresh user per capture keeps the per-user burst limiter from rate limiting later captures.
    await generateCampaignInsightNarrative(analysis, { userId: `test-user-capture-${++captureUserCounter}` });
  } finally {
    setAiModelTransportForTests(null);
    clearAiGatewayStateForTests();
    if (previousModel === undefined) delete process.env.AI_TEXT_MODEL;
    else process.env.AI_TEXT_MODEL = previousModel;
  }
  return captured;
}

test("gpt-oss insights requests keep reasoning low and leave room for the JSON document", async () => {
  const request = await captureNarrativeTransportRequest("openai/gpt-oss-120b");
  assert.ok(request, "the transport should have received a request");
  assert.equal(request.model, "openai/gpt-oss-120b");
  assert.equal(request.maxTokens, 3_200);
  assert.equal(request.maxTokenField, "max_completion_tokens");
  assert.deepEqual(request.reasoning, { format: "hidden", effort: "low" });
});

function collectSchemaKeywords(node: unknown, path: string, found: Array<{ path: string; key: string; value: number }>) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => collectSchemaKeywords(item, `${path}[${index}]`, found));
    return;
  }
  if (!node || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (["minLength", "minItems", "maxLength", "maxItems"].includes(key) && typeof value === "number") {
      found.push({ path, key, value });
    }
    collectSchemaKeywords(value, `${path}.${key}`, found);
  }
}

test("provider schema has no numeric bounds, so a small overshoot cannot reject the whole analysis", async () => {
  const request = await captureNarrativeTransportRequest("openai/gpt-oss-120b");
  assert.ok(request, "the transport should have received a request");
  const format = request.responseFormat as { json_schema?: { strict?: boolean; schema?: Record<string, any> } };
  const schema = format.json_schema?.schema;
  assert.ok(schema, "the request should carry a JSON schema");

  const keywords: Array<{ path: string; key: string; value: number }> = [];
  collectSchemaKeywords(schema, "$", keywords);
  assert.deepEqual(
    keywords,
    [],
    "the provider rejects the entire response for any broken bound; limits are enforced locally",
  );
  assert.deepEqual(schema.required, ["deepAnalysis", "recommendations"]);
  assert.equal(schema.additionalProperties, false);
});

test("extra evidence references and list items are trimmed instead of failing the item", () => {
  const catalogIds = buildCampaignInsightEvidenceCatalog(analysis).map((item) => item.id);
  assert.ok(catalogIds.length >= 6, "the fixture should offer at least six evidence ids");
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The selected campaign reporting period contains measured results.",
      keyDrivers: [{
        title: "Campaign delivery metrics moved",
        interpretation: "Several campaign metrics changed between the two reporting periods and merit review.",
        direction: "neutral",
        confidence: "low",
        evidenceRefs: catalogIds.slice(0, 6),
      }],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);

  assert.ok(result);
  assert.equal(result.deepAnalysis.keyDrivers.length, 1);
  assert.equal(result.deepAnalysis.keyDrivers[0]!.evidence.length, 5);
});

test("non gpt-oss models never receive reasoning options", async () => {
  const request = await captureNarrativeTransportRequest("llama-3.3-70b-versatile");
  assert.ok(request, "the transport should have received a request");
  assert.equal(request.maxTokens, 3_200);
  assert.equal(request.reasoning, undefined);
});

test("deterministic fallback keeps the report usable when AI output is unavailable", () => {
  const fallback = buildDeterministicCampaignInsightFallback(analysis);
  assert.equal(fallback.model, "deterministic-fallback");
  assert.equal(fallback.explanations.length, analysis.findings.length);
  assert.ok(fallback.deepAnalysis.overallAssessment.includes("AI-assisted diagnosis is temporarily unavailable"));
  assert.equal(fallback.deepAnalysis.researchPlan.length, 4);
  assert.deepEqual(fallback.recommendations, []);
});

test("compact AI narrative keeps every required response section valid", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "CTR declined in the selected reporting period.",
    explanations: [{
      findingId: finding.id,
      explanation: "The measured CTR is lower than the comparison period.",
      uncertainty: "The available metrics do not prove its cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The selected period shows a measured CTR decline.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);
  assert.ok(result);
  assert.equal(result.deepAnalysis.keyDrivers.length, 0);
  assert.equal(result.recommendations.length, 0);
});

test("AI request context downsamples daily trends and stays within a conservative payload budget", () => {
  const trend = Array.from({ length: 31 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 11, index + 1)).toISOString().slice(0, 10),
    metrics: {
      ...snapshot().metrics,
      spend: 1_000 + index,
      impressions: 5_000 + index * 10,
      clicks: 300 + index,
    },
  }));
  const context = buildCampaignInsightAiContext({
    ...analysis,
    current: { ...analysis.current, trend },
    previous: { ...analysis.previous, trend },
  });
  assert.equal(context.current.trend.length, 8);
  assert.equal(context.previous.trend.length, 8);
  assert.ok(JSON.stringify(context).length <= 9_000);
  assert.equal(context.evidenceCatalog.some((item) => item.id === "campaign:ctr"), true);
});

test("customer-facing AI context omits demo provenance while preserving evidence references", () => {
  const demoAnalysis = buildCampaignInsightDemoAnalysis({
    provider: "metaAds",
    range: { since: "2026-12-01", until: "2026-12-07" },
    currentMetrics: snapshot().metrics,
    previousMetrics: snapshot().metrics,
  });
  const context = buildCampaignInsightAiContext(demoAnalysis, "customer_simulation");
  const serialized = JSON.stringify(context);

  assert.doesNotMatch(serialized, /synthetic|customer[- ]simulation|demo fixture|demo data|no provider account|no provider api|simulation/i);
  assert.equal(context.campaignName, "Campaign");
  assert.equal(context.current.period.source.endpoint, "Campaign performance dataset");
  assert.equal(context.current.period.source.apiVersion, null);
  assert.ok(context.evidenceCatalog.length > 0);
  assert.ok(context.evidenceCatalog.every((item) => !/demo/i.test(item.id)));
  assert.ok(context.evidenceCatalog.every((item) => item.source === "Campaign performance dataset"));
  assert.ok(context.coverage.complete === false);
});

test("deep analysis evidence catalog exposes campaign, entity and finding evidence references", () => {
  const catalog = buildCampaignInsightEvidenceCatalog({
    ...analysis,
    hierarchy: {
      rankingMetric: "roas",
      rankingLabel: "ROAS",
      adSets: [{
        id: "ad-group-1",
        name: "Brand intent",
        level: "adSet",
        metrics: snapshot().metrics,
        previousMetrics: snapshot().metrics,
        changes: {},
        rank: 1,
        isBest: true,
      }],
      ads: [],
      assetGroups: [],
      bestAdSet: null,
      bestAd: null,
      bestAssetGroup: null,
      recommendations: [],
      limitations: [],
    },
  });
  assert.ok(catalog.some((item) => item.id === "campaign:ctr"));
  assert.ok(catalog.some((item) => item.id === "entity:adSet:ad-group-1:roas"));
  assert.ok(catalog.some((item) => item.id.startsWith("finding:")));
  assert.ok(catalog.every((item) => item.id && item.source));
});

test("AI evidence catalog withholds conversion-derived metrics when attribution is unresolved", () => {
  const unresolved = analyzeCampaignPerformance(
    snapshot({
      metrics: { ...snapshot().metrics, ctr: 4.5 },
      period: { ...period("2026-12-08", "2026-12-14"), attributionSetting: null },
    }),
    snapshot({ period: { ...period("2026-12-01", "2026-12-07"), attributionSetting: null } }),
  );
  const catalog = buildCampaignInsightEvidenceCatalog(unresolved);
  assert.equal(catalog.some((item) => /:(conversions|conversionValue|cpa|roas)$/.test(item.id)), false);
  assert.ok(catalog.some((item) => item.id === "campaign:ctr"));
});

test("AI recommendations with invented evidence references are discarded", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report shows a measured change that should be investigated.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [{
      id: "invented-rec",
      category: "creative",
      title: "Review the delivered creative",
      rationale: "The report shows a meaningful change in the click-through rate.",
      priority: "medium",
      actionSteps: ["Compare the delivered creative variants for the current and previous periods."],
      expectedOutcome: "A review can identify which messages should be tested next.",
      validationPlan: ["Compare the next test period using the same reporting settings."],
      prerequisites: [],
      risk: "low",
      confidence: "low",
      evidenceRefs: ["not-a-real-evidence-id"],
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.recommendations.length, 0);
});

test("AI budget recommendations require a verified provider-native budget reference", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report shows a measured change that should be investigated.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [{
      id: "budget-rec",
      category: "budget",
      title: "Review campaign budget options",
      rationale: "The current report alone is not enough to propose a budget amount.",
      priority: "low",
      actionSteps: ["Check whether the provider returned a native recommendation for this campaign budget."],
      expectedOutcome: "A verified provider response can clarify whether a budget review is available.",
      validationPlan: ["Confirm any amount in the advertising provider before taking action."],
      prerequisites: ["A provider-native campaign budget recommendation must be returned."],
      risk: "low",
      confidence: "low",
      evidenceRefs: ["campaign:spend"],
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.recommendations.length, 0);
});

test("research plans cannot cite provider-specific sources for a different provider", () => {
  const current = snapshot({ provider: "metaAds", accountId: "meta-1", campaignId: "meta-campaign" });
  const previous = snapshot({
    provider: "metaAds",
    accountId: "meta-1",
    campaignId: "meta-campaign",
    period: period("2026-12-01", "2026-12-07"),
  });
  const metaAnalysis = analyzeCampaignPerformance(current, previous);
  const finding = metaAnalysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured Meta campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report shows a measured change that needs further context.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [{
        area: "Change history",
        whyItMatters: "Campaign changes can be relevant context for performance movements.",
        nextDataToCollect: "Collect the provider change-history record for the reporting period.",
        sourceKey: "google_change_history",
      }],
    },
    recommendations: [],
  }, metaAnalysis);

  assert.ok(result);
  assert.equal(result.deepAnalysis.researchPlan.length, 4);
  assert.equal(result.deepAnalysis.researchPlan.some((item) => item.sourceKey.startsWith("google_")), false);
});



test("AI audience recommendations must cite audience-segment evidence", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report shows a measured change that needs further context.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [{
      id: "audience-rec",
      category: "audience",
      title: "Review the audience mix",
      rationale: "The cited campaign metric does not establish an audience-level opportunity.",
      priority: "low",
      actionSteps: ["Collect an audience breakdown before changing targeting."],
      expectedOutcome: "A relevant breakdown can show whether an audience segment merits review.",
      validationPlan: ["Compare audience segment outcomes in the same reporting window."],
      prerequisites: [],
      risk: "low",
      confidence: "low",
      evidenceRefs: ["campaign:ctr"],
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.recommendations.length, 0);
});

test("AI metric claims must match cited metric scope and direction", () => {
  const finding = analysis.findings[0]!;
  const base = {
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The selected campaign reporting period contains measured results.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  };

  const contradictory = validateCampaignInsightNarrative({
    ...base,
    deepAnalysis: {
      ...base.deepAnalysis,
      overallAssessment: "CTR increased in the selected period.",
    },
  }, analysis);
  assert.ok(contradictory);
  assert.doesNotMatch(contradictory.deepAnalysis.overallAssessment, /CTR increased/i);

  const unsupportedMetric = validateCampaignInsightNarrative({
    ...base,
    deepAnalysis: {
      ...base.deepAnalysis,
      overallAssessment: "Reach improved in the selected period.",
    },
  }, analysis);
  assert.ok(unsupportedMetric);
  assert.doesNotMatch(unsupportedMetric.deepAnalysis.overallAssessment, /Reach improved/i);
});

test("AI claims cannot name a different segment than the cited evidence", () => {
  const source = (dimension: string, key: string, label: string, row: Record<string, unknown>): CampaignInsightSegmentSource => ({
    dimension,
    endpoint: "Google Ads API test fixture",
    status: "available",
    rows: [{ key, label, row }],
  });
  const currentSources = {
    placement: [],
    audience: [
      source("age", "25_34", "25–34", { metrics: { impressions: 2_000, clicks: 100, costMicros: 20_000_000 } }),
      source("gender", "FEMALE", "Female", { metrics: { impressions: 2_000, clicks: 90, costMicros: 18_000_000 } }),
    ],
    device: [],
    keyword: [],
  };
  const segments = buildCampaignInsightSegmentAnalysis({
    provider: "googleAds",
    campaignMetrics: snapshot().metrics,
    currentSources,
    previousSources: { placement: [], audience: [], device: [], keyword: [] },
  });
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains measured audience segment data.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report contains measured audience segment data.",
      keyDrivers: [],
      hypotheses: [{
        title: "Female audience review",
        hypothesis: "The Female audience segment CTR merits a closer review.",
        alternativeExplanations: ["The observed mix may differ across reporting periods."],
        verificationSteps: ["Compare the same segment across equivalent reporting periods."],
        confidence: "low",
        evidenceRefs: ["segment:audience:age:25_34:ctr"],
      }],
      researchPlan: [],
    },
    recommendations: [],
  }, { ...analysis, segments });

  assert.ok(result);
  assert.equal(result.deepAnalysis.hypotheses.length, 0);
});

test("AI recommendations cannot reverse a cited metric trend", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The selected campaign reporting period contains measured results.",
      keyDrivers: [],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [{
      id: "creative-trend-check",
      category: "creative",
      title: "Review creative performance",
      rationale: "CTR increased in the current period and supports reviewing the creative.",
      priority: "medium",
      actionSteps: ["Compare the delivered creative variants across equivalent reporting periods."],
      expectedOutcome: "A controlled review can identify a useful creative testing direction.",
      validationPlan: ["Compare the next reporting period using the same attribution settings."],
      prerequisites: [],
      risk: "low",
      confidence: "low",
      evidenceRefs: ["campaign:ctr"],
    }],
  }, analysis);

  assert.ok(result);
  assert.equal(result.recommendations.length, 0);
});

test("AI hypotheses cannot reverse a cited metric trend", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The selected campaign reporting period contains measured results.",
      keyDrivers: [],
      hypotheses: [{
        title: "CTR recovery opportunity",
        hypothesis: "CTR increased and this may indicate that the creative is becoming more relevant.",
        alternativeExplanations: ["The reporting mix may have changed."],
        verificationSteps: ["Compare the same creative across an equivalent reporting period."],
        confidence: "low",
        evidenceRefs: ["campaign:ctr"],
      }],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);

  assert.ok(result);
  assert.equal(result.deepAnalysis.hypotheses.length, 0);
});

test("AI key-driver direction must agree with its cited trend", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "The report shows a measured change that needs further context.",
      keyDrivers: [{
        title: "CTR recovery",
        interpretation: "The cited evidence is presented as an improvement.",
        direction: "positive",
        confidence: "low",
        evidenceRefs: ["finding:" + finding.id],
      }],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);

  assert.ok(result);
  assert.equal(result.deepAnalysis.keyDrivers.length, 0);
});

test("AI-generated numeric claims must be present in cited evidence", () => {
  const finding = analysis.findings[0]!;
  const result = validateCampaignInsightNarrative({
    executiveSummary: "The report contains a measured campaign change.",
    explanations: [{
      findingId: finding.id,
      explanation: finding.summary,
      uncertainty: finding.limitation ?? "The available metrics do not establish the cause.",
    }],
    deepAnalysis: {
      overallAssessment: "CTR improved by 87% and the campaign should be scaled.",
      keyDrivers: [{
        title: "CTR movement",
        interpretation: "The reported rate changed during the comparison period.",
        direction: "negative",
        confidence: "low",
        evidenceRefs: ["finding:" + finding.id],
      }],
      hypotheses: [],
      researchPlan: [],
    },
    recommendations: [],
  }, analysis);

  assert.ok(result);
  assert.equal(result.deepAnalysis.overallAssessment.includes("87%"), false);
});
