import assert from "node:assert/strict";
import test from "node:test";

import {
  getGoogleAdsPlatformConfig,
  getGoogleAdsPlatformReadiness,
} from "./google-ads-platform.js";

const validEnvironment: NodeJS.ProcessEnv = {
  GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED: "true",
  GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID: "123-456-7890",
  GOOGLE_ADS_PLATFORM_CLIENT_ID: "platform-client-id",
  GOOGLE_ADS_PLATFORM_CLIENT_SECRET: "platform-client-secret",
  GOOGLE_ADS_PLATFORM_REDIRECT_URI: "https://adsyntra.example.com/google/platform/callback",
  GOOGLE_ADS_PLATFORM_REFRESH_TOKEN: "platform-refresh-token",
  GOOGLE_ADS_PLATFORM_DEVELOPER_TOKEN: "platform-developer-token",
};

test("Google platform provisioning is disabled by default", () => {
  const readiness = getGoogleAdsPlatformReadiness({});
  assert.equal(readiness.status, "disabled");
  assert.equal(readiness.provisioningEnabled, false);
});

test("Google platform readiness requires every platform-specific credential", () => {
  const readiness = getGoogleAdsPlatformReadiness({
    GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED: "true",
    GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID: "1234567890",
  });
  assert.equal(readiness.status, "configuration_required");
  assert.ok(readiness.missingVariables.includes("GOOGLE_ADS_PLATFORM_REFRESH_TOKEN"));
  assert.ok(readiness.missingVariables.includes("GOOGLE_ADS_PLATFORM_DEVELOPER_TOKEN"));
});

test("Google platform readiness normalizes MCC IDs and validates redirect URI", () => {
  const readiness = getGoogleAdsPlatformReadiness(validEnvironment);
  assert.equal(readiness.status, "ready");
  assert.equal(readiness.managerCustomerId, "1234567890");
  assert.deepEqual(readiness.configurationErrors, []);
});

test("Google platform config cannot be loaded while the feature is disabled", () => {
  assert.throws(
    () => getGoogleAdsPlatformConfig({ ...validEnvironment, GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED: "false" }),
    /disabled/i,
  );
});

test("Google platform config returns only after the explicit gate and configuration pass", () => {
  const config = getGoogleAdsPlatformConfig(validEnvironment);
  assert.equal(config.managerCustomerId, "1234567890");
  assert.equal(config.refreshToken, "platform-refresh-token");
  assert.equal(config.developerToken, "platform-developer-token");
});
