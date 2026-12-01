import assert from "node:assert/strict";
import test from "node:test";

import {
  getGoogleAdsPlatformConfig,
  getGoogleAdsPlatformOAuthConfig,
  getGoogleAdsPlatformReadiness,
  getGoogleAdsPlatformOperatorUserIds,
  isGoogleAdsPlatformOperator,
} from "./google-ads-platform.js";

const validEnvironment: NodeJS.ProcessEnv = {
  GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED: "true",
  GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID: "123-456-7890",
  GOOGLE_ADS_PLATFORM_CLIENT_ID: "platform-client-id",
  GOOGLE_ADS_PLATFORM_CLIENT_SECRET: "platform-client-secret",
  GOOGLE_ADS_PLATFORM_REDIRECT_URI: "https://adsyntra.example.com/api/auth/google/platform/callback",
  GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS: "user_operator_1,user_operator_2",
};

test("Google platform provisioning is disabled by default", () => {
  const readiness = getGoogleAdsPlatformReadiness({});
  assert.equal(readiness.status, "disabled");
  assert.equal(readiness.provisioningEnabled, false);
});

test("platform OAuth config can be loaded while provisioning remains disabled", () => {
  const config = getGoogleAdsPlatformOAuthConfig({
    GOOGLE_ADS_PLATFORM_CLIENT_ID: "client-id",
    GOOGLE_ADS_PLATFORM_CLIENT_SECRET: "client-secret",
    GOOGLE_ADS_PLATFORM_REDIRECT_URI: "http://localhost:5000/api/auth/google/platform/callback",
  });

  assert.equal(config.clientId, "client-id");
  assert.equal(config.redirectUri, "http://localhost:5000/api/auth/google/platform/callback");
});

test("Google platform readiness no longer requires a refresh token or developer token env var", () => {
  const readiness = getGoogleAdsPlatformReadiness(validEnvironment);
  assert.equal(readiness.status, "ready");
  assert.equal(readiness.managerCustomerId, "1234567890");
  assert.deepEqual(readiness.configurationErrors, []);
  assert.ok(!readiness.missingVariables.includes("GOOGLE_ADS_PLATFORM_REFRESH_TOKEN"));
  assert.ok(!readiness.missingVariables.includes("GOOGLE_ADS_PLATFORM_DEVELOPER_TOKEN"));
});

test("Google platform config cannot be loaded while the feature is disabled", () => {
  assert.throws(
    () => getGoogleAdsPlatformConfig({
      ...validEnvironment,
      GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED: "false",
    }),
    /disabled/i,
  );
});

test("Google platform config contains no plaintext OAuth token or developer token", () => {
  const config = getGoogleAdsPlatformConfig(validEnvironment);
  assert.equal(config.managerCustomerId, "1234567890");
  assert.equal(config.clientId, "platform-client-id");
  assert.equal("refreshToken" in config, false);
  assert.equal("developerToken" in config, false);
});

test("platform operator allowlist parses Clerk user IDs and rejects other users", () => {
  assert.deepEqual(getGoogleAdsPlatformOperatorUserIds(validEnvironment), [
    "user_operator_1",
    "user_operator_2",
  ]);
  assert.equal(isGoogleAdsPlatformOperator("user_operator_1", validEnvironment), true);
  assert.equal(isGoogleAdsPlatformOperator("user_customer", validEnvironment), false);
  assert.equal(isGoogleAdsPlatformOperator("", validEnvironment), false);
});

test("platform OAuth redirect URI must be HTTPS outside localhost", () => {
  assert.throws(
    () => getGoogleAdsPlatformOAuthConfig({
      GOOGLE_ADS_PLATFORM_CLIENT_ID: "client-id",
      GOOGLE_ADS_PLATFORM_CLIENT_SECRET: "client-secret",
      GOOGLE_ADS_PLATFORM_REDIRECT_URI: "http://adsyntra.example.com/callback",
    }),
    /HTTPS outside localhost/i,
  );
});
