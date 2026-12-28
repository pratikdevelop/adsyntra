import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readSource = (relativePath) => readFileSync(new URL(relativePath, import.meta.url), "utf8");
const beginnerPage = readSource("../beginner/page.tsx");
const previewPage = readSource("./page.tsx");
const onboardingRoutes = readSource("../../../../../api/src/routes/onboarding.routes.ts");

test("beginner onboarding saves business details and opens AI campaign preview directly", () => {
  assert.match(beginnerPage, /router\.push\(`\/onboarding\/ai-campaign\?onboardingRunId=/);
  assert.doesNotMatch(beginnerPage, /advance-to-connections|router\.push\(`\/onboarding\/assets/);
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
  assert.ok(onboardingRoutes.indexOf("if (run.aiCampaignDraft)") < onboardingRoutes.indexOf("generateOnboardingAiCampaignDraft({"));
});

test("Campaign Builder retains independent campaign template handoff support", () => {
  const builderPage = readSource("../../dashboard/campaigns/new/page.tsx");
  assert.match(builderPage, /campaign-template-picker\/campaign-template-handoff/);
  assert.match(builderPage, /prepareTemplateHandoff/);
});
