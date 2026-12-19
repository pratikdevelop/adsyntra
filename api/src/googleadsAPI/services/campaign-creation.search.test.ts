import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleAdsSearchCampaignOperation,
  GoogleAdsCreationError,
} from "./campaign-creation.js";
import type { GoogleAdsCreationContext } from "../../interfaces/campaign-creation.js";

const context: GoogleAdsCreationContext = {
  customerId: "1234567890",
  accessToken: "test-token",
  apiVersion: "v26",
};

const baseInput = {
  campaignName: "Search campaign",
  budgetResourceName: "customers/1234567890/campaignBudgets/-1",
  biddingStrategy: "MANUAL_CPC",
};

test("maps the advertiser's EU political declaration to the Google Search Campaign resource", () => {
  const result = buildGoogleAdsSearchCampaignOperation(context, {
    ...baseInput,
    containsEuPoliticalAdvertising: "CONTAINS_EU_POLITICAL_ADVERTISING",
  }, -2);

  assert.equal(
    result.operation.campaignOperation?.create?.containsEuPoliticalAdvertising,
    "CONTAINS_EU_POLITICAL_ADVERTISING",
  );
  assert.equal(result.operation.campaignOperation?.create?.status, "PAUSED");
});

test("does not silently default a missing Google Search political-advertising declaration", () => {
  assert.throws(
    () => buildGoogleAdsSearchCampaignOperation(context, {
      ...baseInput,
      containsEuPoliticalAdvertising: undefined as never,
    }, -2),
    (error: unknown) => error instanceof GoogleAdsCreationError &&
      error.statusCode === 400 &&
      error.message.includes("declaration is required"),
  );
});

test("rejects an invalid Google Search political-advertising declaration", () => {
  assert.throws(
    () => buildGoogleAdsSearchCampaignOperation(context, {
      ...baseInput,
      containsEuPoliticalAdvertising: "UNKNOWN" as never,
    }, -2),
    (error: unknown) => error instanceof GoogleAdsCreationError &&
      error.statusCode === 400,
  );
});
