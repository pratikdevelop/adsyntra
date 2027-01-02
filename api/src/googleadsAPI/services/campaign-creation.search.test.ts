import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleAdsSearchCampaignOperation,
  GoogleAdsCreationError,
  validateGoogleEuPoliticalAdvertisingStatus,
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
  networkSettings: {
    targetSearchNetwork: false,
    targetContentNetwork: false,
  },
};

test("maps the advertiser's EU political declaration to the Google Search Campaign resource", () => {
  const result = buildGoogleAdsSearchCampaignOperation(context, {
    ...baseInput,
    containsEuPoliticalAdvertising: "CONTAINS_EU_POLITICAL_ADVERTISING",
    startDate: "2026-12-20",
    endDate: "2027-01-31",
  }, -2);

  assert.equal(
    result.operation.campaignOperation?.create?.containsEuPoliticalAdvertising,
    "CONTAINS_EU_POLITICAL_ADVERTISING",
  );
  assert.equal(result.operation.campaignOperation?.create?.status, "PAUSED");
  assert.deepEqual(result.operation.campaignOperation?.create?.networkSettings, {
    targetGoogleSearch: true,
    targetSearchNetwork: false,
    targetContentNetwork: false,
  });
  assert.equal(result.operation.campaignOperation?.create?.startDateTime, "2026-12-20 00:00:00");
  assert.equal(result.operation.campaignOperation?.create?.endDateTime, "2027-01-31 23:59:59");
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

test("rejects invalid Search network settings and an inverted campaign schedule", () => {
  assert.throws(() => buildGoogleAdsSearchCampaignOperation(context, {
    ...baseInput,
    containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
    networkSettings: { targetSearchNetwork: "false" as never, targetContentNetwork: false },
  }, -2), /network settings must explicitly declare/);

  assert.throws(() => buildGoogleAdsSearchCampaignOperation(context, {
    ...baseInput,
    containsEuPoliticalAdvertising: "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
    startDate: "2026-12-31",
    endDate: "2026-12-30",
  }, -2), /end date must be later/);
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

test("Google Search, Display, Performance Max and generic flows share a strict EU declaration validator", () => {
  assert.equal(
    validateGoogleEuPoliticalAdvertisingStatus("DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING", "Search"),
    "DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING",
  );
  assert.equal(
    validateGoogleEuPoliticalAdvertisingStatus("CONTAINS_EU_POLITICAL_ADVERTISING", "Display"),
    "CONTAINS_EU_POLITICAL_ADVERTISING",
  );
  assert.throws(
    () => validateGoogleEuPoliticalAdvertisingStatus(undefined, "Performance Max"),
    (error: unknown) => error instanceof GoogleAdsCreationError &&
      error.statusCode === 400 &&
      error.message.includes("declaration is required"),
  );
  assert.throws(
    () => validateGoogleEuPoliticalAdvertisingStatus("UNKNOWN", "Search"),
    GoogleAdsCreationError,
  );
});
