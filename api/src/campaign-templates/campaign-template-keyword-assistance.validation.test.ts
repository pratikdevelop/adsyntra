import assert from "node:assert/strict";
import test from "node:test";
import {
  CampaignTemplateKeywordAssistanceValidationError,
  validateCampaignTemplateKeywordAssistanceRequest,
} from "./campaign-template-keyword-assistance.validation.js";

test("keyword assistance accepts initial suggestions from business and campaign context", () => {
  const request = validateCampaignTemplateKeywordAssistanceRequest({
    mode: "SUGGEST_MORE_KEYWORDS",
    businessContext: "Business: project management software for small teams",
    campaignContext: "Campaign objective: website traffic; Google Search",
    sourceKeywords: [],
    existingKeywords: [],
  });

  assert.equal(request.mode, "SUGGEST_MORE_KEYWORDS");
  assert.deepEqual(request.sourceKeywords, []);
  assert.deepEqual(request.existingKeywords, []);
  assert.match(request.businessContext, /project management software/);
});

test("keyword assistance still rejects an empty request with no keyword or business context", () => {
  assert.throws(
    () => validateCampaignTemplateKeywordAssistanceRequest({
      mode: "SUGGEST_MORE_KEYWORDS",
      businessContext: "",
      campaignContext: "",
      sourceKeywords: [],
      existingKeywords: [],
    }),
    (error: unknown) =>
      error instanceof CampaignTemplateKeywordAssistanceValidationError &&
      /business or campaign details/i.test(error.message),
  );
});

test("refining remains limited to supplied template keyword themes", () => {
  assert.throws(
    () => validateCampaignTemplateKeywordAssistanceRequest({
      mode: "REFINE_TEMPLATE_KEYWORDS",
      businessContext: "Project management software",
      campaignContext: "Google Search",
      sourceKeywords: [],
      existingKeywords: [],
    }),
    (error: unknown) =>
      error instanceof CampaignTemplateKeywordAssistanceValidationError &&
      /does not contain any Search keyword themes/i.test(error.message),
  );
});
