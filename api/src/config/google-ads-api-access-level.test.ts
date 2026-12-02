import assert from "node:assert/strict";
import test from "node:test";

import {
  canUseGoogleAdsAccountCreationMethods,
  getGoogleAdsApiAccessLevel,
  googleAdsAccountCreationAccessMessage,
} from "./google-ads-api-access-level.js";

test("Google Ads API access defaults to the confirmed Explorer level", () => {
  assert.equal(getGoogleAdsApiAccessLevel({}), "EXPLORER");
});

test("Google Ads API access level is parsed case-insensitively", () => {
  assert.equal(
    getGoogleAdsApiAccessLevel({ GOOGLE_ADS_API_ACCESS_LEVEL: "basic" }),
    "BASIC",
  );
  assert.equal(
    getGoogleAdsApiAccessLevel({ GOOGLE_ADS_API_ACCESS_LEVEL: " Standard " }),
    "STANDARD",
  );
});

test("Unknown Google Ads API access levels fail closed", () => {
  assert.equal(
    getGoogleAdsApiAccessLevel({ GOOGLE_ADS_API_ACCESS_LEVEL: "unverified" }),
    "UNKNOWN",
  );
});

test("Customer account creation/linking is enabled only for Basic or Standard", () => {
  assert.equal(canUseGoogleAdsAccountCreationMethods("TEST"), false);
  assert.equal(canUseGoogleAdsAccountCreationMethods("EXPLORER"), false);
  assert.equal(canUseGoogleAdsAccountCreationMethods("UNKNOWN"), false);
  assert.equal(canUseGoogleAdsAccountCreationMethods("BASIC"), true);
  assert.equal(canUseGoogleAdsAccountCreationMethods("STANDARD"), true);
});

test("Explorer access restriction message explains that no request was sent", () => {
  const message = googleAdsAccountCreationAccessMessage("EXPLORER");
  assert.match(message, /Basic or Standard access is required/i);
  assert.match(message, /No account-creation API request was sent/i);
});
