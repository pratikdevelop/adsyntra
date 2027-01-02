import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readSource = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), "utf8");
const beginnerPage = readSource("../beginner/page.tsx");
const previewPage = readSource("./page.tsx");
const onboardingRoutes = readSource("../../../../../api/src/routes/onboarding.routes.ts");

test("onboarding saves business details and routes to ads account connectivity instead of AI draft", () => {
  assert.match(beginnerPage, /router\.push\(`\/onboarding\/assets\?onboardingRunId=/);
  assert.doesNotMatch(beginnerPage, /router\.push\(`\/onboarding\/ai-campaign/);
  assert.doesNotMatch(beginnerPage, /Choose Template|template selection/i);
});

test("AI preview generates and loads drafts without requesting campaign templates", () => {
  assert.match(previewPage, /\/ai-campaign-draft`[\s\S]{0,500}body: JSON\.stringify\(\{\}\)/);
  assert.doesNotMatch(previewPage, /fetchCampaignTemplates|campaign-template-api|Campaign templates for your business|Use this template/);
  assert.doesNotMatch(previewPage, /templateId|selectedTemplateId|applyingTemplate|loadTemplates/);
});

test("legacy onboarding template IDs are accepted but do not alter or regenerate saved drafts", () => {
  assert.match(onboardingRoutes, /Object\.keys\(body\)\.find\(\(key\) => key !== "templateId"\)/);
  assert.match(onboardingRoutes, /Accept the retired onboarding field[\s\S]{0,150}template IDs no longer alter or regenerate the saved AI draft/);
  assert.doesNotMatch(onboardingRoutes, /applyOnboardingTemplateToGeneratedDraft|templateApplied/);
  const draftEndpoint = onboardingRoutes.slice(
    onboardingRoutes.indexOf('router.post("/runs/:runId/ai-campaign-draft"'),
    onboardingRoutes.indexOf('router.post("/runs/:runId/ai-campaign-draft/retry"'),
  );
  assert.ok(draftEndpoint.indexOf("if (run.aiCampaignDraft)") < draftEndpoint.indexOf("generateOnboardingAiCampaignDraft({"));
});

test("Campaign Builder retains independent campaign template handoff support", () => {
  const builderPage = readSource("../../dashboard/campaigns/new/page.tsx");
  assert.match(builderPage, /campaign-template-picker\/campaign-template-handoff/);
  assert.match(builderPage, /prepareTemplateHandoff/);
});
