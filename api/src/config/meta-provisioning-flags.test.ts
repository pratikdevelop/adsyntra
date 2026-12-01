import assert from "node:assert/strict";
import test from "node:test";

import { getMetaProvisioningFeatureFlags } from "./meta.js";

test("Meta provisioning remains disabled unless each explicit flag is true", () => {
  assert.deepEqual(getMetaProvisioningFeatureFlags({}), {
    businessPortfolioCreationEnabled: false,
    adAccountCreationEnabled: false,
  });
  assert.deepEqual(getMetaProvisioningFeatureFlags({
    META_BUSINESS_CREATION_ENABLED: "TRUE",
    META_AD_ACCOUNT_CREATION_ENABLED: "1",
  }), {
    businessPortfolioCreationEnabled: true,
    adAccountCreationEnabled: false,
  });
});
