import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateGoogleAccountCreationEligibility,
  evaluateMetaAccountCreationEligibility,
  normalizeGoogleManagerCustomerId,
  validateGoogleManagerCanCreateClient,
} from "./provider-account-creation-eligibility.service.js";
import type { MetaAssetDiscoveryResult } from "../meta-asset-discovery.service.js";

const profile = {
  businessName: "Example Store",
  businessEmail: "owner@example.com",
  industry: { code: "RETAIL", label: "Retail" },
  currency: "INR",
  timezone: "Asia/Kolkata",
};

function googleInput(overrides: Partial<Parameters<typeof evaluateGoogleAccountCreationEligibility>[0]> = {}) {
  return {
    connected: true,
    discoveryCompleted: true,
    accounts: [],
    profile,
    ...overrides,
  };
}

function metaDiscovery(overrides: {
  permissions?: MetaAssetDiscoveryResult["permissions"];
  portfolios?: MetaAssetDiscoveryResult["businessPortfolios"]["items"];
  portfolioStatus?: MetaAssetDiscoveryResult["businessPortfolios"]["status"];
  pages?: MetaAssetDiscoveryResult["pages"]["items"];
  pagesStatus?: MetaAssetDiscoveryResult["pages"]["status"];
} = {}): MetaAssetDiscoveryResult {
  return {
    success: true,
    apiVersion: "v26.0",
    checkedAt: new Date(0).toISOString(),
    permissions: overrides.permissions ?? [
      { name: "business_management", label: "Business Management", state: "granted", purpose: "Test" },
      { name: "pages_show_list", label: "Page list", state: "granted", purpose: "Test" },
      { name: "ads_management", label: "Ads Management", state: "granted", purpose: "Test" },
      { name: "ads_read", label: "Ads Read", state: "granted", purpose: "Test" },
      { name: "pages_read_engagement", label: "Page engagement", state: "granted", purpose: "Test" },
      { name: "instagram_basic", label: "Instagram", state: "granted", purpose: "Test" },
    ],
    selectedAdAccount: null,
    businessPortfolios: {
      status: overrides.portfolioStatus ?? (overrides.portfolios?.length ? "ready" : "no_assets"),
      items: overrides.portfolios ?? [],
      message: "Test portfolios",
    },
    pages: {
      status: overrides.pagesStatus ?? (overrides.pages?.length ? "ready" : "no_assets"),
      items: overrides.pages ?? [],
      message: "Test pages",
    },
    instagramAccounts: { status: "no_assets", items: [], message: "No Instagram assets" },
    pixels: { status: "no_assets", items: [], message: "No Pixels" },
    warnings: [],
    readOnly: true,
  };
}

test("Google Manager Account IDs are normalized safely", () => {
  assert.equal(normalizeGoogleManagerCustomerId("customers/1234567890"), "1234567890");
  assert.equal(normalizeGoogleManagerCustomerId(1234567890), "1234567890");
  assert.equal(normalizeGoogleManagerCustomerId("123"), null);
  assert.equal(normalizeGoogleManagerCustomerId("12x4567890"), null);
});

test("Google validate-only sends customer details and never submits a create request", async () => {
  let requestBody: Record<string, unknown> | null = null;
  let requestedUrl = "";
  const result = await validateGoogleManagerCanCreateClient({
    accessToken: "access-token",
    developerToken: "developer-token",
    managerCustomerId: "1234567890",
    profile,
    apiAccessLevel: "BASIC",
  }, async (input, init) => {
    requestedUrl = String(input);
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({}), { status: 200 });
  });

  assert.equal(result.status, "eligible");
  assert.match(requestedUrl, /customers\/1234567890:createCustomerClient$/);
  assert.equal(requestBody?.validateOnly, true);
  assert.deepEqual(requestBody?.customerClient, {
    descriptiveName: "Example Store",
    currencyCode: "INR",
    timeZone: "Asia/Kolkata",
  });
});

test("Google Explorer access never sends CreateCustomerClient, even in validate-only mode", async () => {
  let requestCount = 0;
  const result = await validateGoogleManagerCanCreateClient({
    accessToken: "access-token",
    managerCustomerId: "1234567890",
    profile,
    apiAccessLevel: "EXPLORER",
  }, async () => {
    requestCount += 1;
    return new Response(JSON.stringify({}), { status: 200 });
  });

  assert.equal(result.status, "error");
  assert.equal(result.errorCode, "API_ACCESS_LEVEL_RESTRICTED");
  assert.equal(requestCount, 0);
});

test("Google reports first-time no-account setup as a provider-side manual step", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput());
  assert.equal(result.status, "manual_setup_required");
  assert.match(result.summary, /first standalone Ads account/i);
  assert.equal(result.noAssetsCreated, true);
  assert.equal(result.actions[0]?.owner, "you");
  assert.equal(result.actions[0]?.url, "https://ads.google.com/home/");
});

test("Google prefers reusing an existing advertiser account", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "customers/1234567890",
      name: "Existing Ads Account",
      isManager: false,
      accountStatus: "ENABLED",
      source: "DIRECT_ACCESS",
    }],
  }));
  assert.equal(result.status, "existing_account_available");
});

test("Google does not guess when an account's type or status is unknown", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "customers/1234567890",
      name: "Account with incomplete discovery data",
      isManager: null,
      accountStatus: null,
      source: "DIRECT_ACCESS",
    }],
  }));
  assert.equal(result.status, "unable_to_verify");
  assert.match(result.summary, /could not verify/i);
});

test("Google does not use a Manager Account with unknown direct-access provenance", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "customers/1234567890",
      name: "Manager with unknown source",
      isManager: true,
      accountStatus: "ENABLED",
      source: null,
    }],
  }));
  assert.equal(result.status, "unable_to_verify");
  assert.match(result.summary, /direct access/i);
});

test("Google Manager Account passes only after validate-only succeeds", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "customers/1234567890",
      name: "Manager Account",
      isManager: true,
      accountStatus: "ENABLED",
      source: "DIRECT_ACCESS",
    }],
    managerValidation: { status: "eligible", message: "Validation succeeded." },
  }));
  assert.equal(result.status, "ready_for_confirmation");
  assert.match(result.summary, /will not be created until you approve/i);
});

test("Google Manager Account does not trigger account creation while the project is at Explorer access", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "customers/1234567890",
      name: "Manager Account",
      isManager: true,
      accountStatus: "ENABLED",
      source: "DIRECT_ACCESS",
    }],
    managerValidation: {
      status: "error",
      errorCode: "API_ACCESS_LEVEL_RESTRICTED",
      message: "Explorer access restricts account creation and linking.",
    },
  }));

  assert.equal(result.status, "platform_configuration_required");
  assert.equal(result.noAssetsCreated, true);
  assert.ok(result.actions.some((action) => action.url === "https://ads.google.com/home/"));
  assert.ok(result.actions.some((action) => Boolean(action.url?.includes("/api-policy/access-levels"))));
});

test("Google manager policy denial does not become eligible", () => {
  const result = evaluateGoogleAccountCreationEligibility(googleInput({
    accounts: [{
      id: "1234567890",
      name: "Manager Account",
      isManager: true,
      accountStatus: "ENABLED",
      source: "DIRECT_ACCESS",
    }],
    managerValidation: {
      status: "not_eligible",
      errorCode: "CREATION_DENIED_FOR_POLICY_VIOLATION",
      message: "Policy restriction",
    },
  }));
  assert.equal(result.status, "not_eligible");
});

test("Meta reuses an active Ad Account even when Business Portfolio discovery is unavailable", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: null,
    existingAdAccounts: [{ name: "Personal Ad Account", status: 1 }],
    profile,
  });

  assert.equal(result.status, "existing_account_available");
  assert.equal(result.actions[0]?.id, "select-meta-existing");
  assert.match(result.summary, /do not need to own or claim a Business Portfolio/i);
  assert.ok(result.facts.some((fact) => /Business Portfolio ownership is optional/i.test(fact)));
});

test("Meta can reuse an active personal Ad Account without Business Management permission", () => {
  const discovery = metaDiscovery({
    permissions: [
      { name: "pages_show_list", label: "Page list", state: "granted", purpose: "Test" },
      { name: "ads_management", label: "Ads Management", state: "granted", purpose: "Test" },
    ],
  });
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery,
    existingAdAccounts: [{ name: "Personal Ad Account", status: 1 }],
    profile,
  });

  assert.equal(result.status, "existing_account_available");
});

test("Meta first-time user without an advertisable Page gets a Page access setup step", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery(),
    existingAdAccounts: [],
    profile,
  });

  assert.equal(result.status, "manual_setup_required");
  assert.equal(result.actions[0]?.id, "meta-create-page");
  assert.match(result.summary, /Facebook Page/i);
  assert.match(result.facts.join(" "), /Business Portfolio is not required/i);
});

test("Meta first-time user with Page access can use personal Ad Account setup without a Business Portfolio", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery({
      permissions: [
        { name: "pages_show_list", label: "Page list", state: "granted", purpose: "Test" },
        { name: "ads_management", label: "Ads Management", state: "granted", purpose: "Test" },
      ],
      pages: [{
        id: "page-1",
        name: "Example Page",
        category: "Retail",
        source: ["direct_user_access"],
        tasks: ["ADVERTISE"],
        canAdvertise: true,
        adAccountAssociation: "not_checked",
      }],
    }),
    existingAdAccounts: [],
    profile,
  });

  assert.equal(result.status, "manual_setup_required");
  assert.equal(result.actions[0]?.id, "meta-first-account-setup");
  assert.equal(result.actions[0]?.url, "https://www.facebook.com/adsmanager/manage/");
  assert.match(result.summary, /personal Ad Account setup/i);
  assert.match(result.summary, /do not need to create a Business Portfolio/i);
  assert.ok(result.facts.some((fact) => /Instagram identity, Pixel\/Dataset and WhatsApp are needed only/i.test(fact)));
  assert.equal(result.noAssetsCreated, true);
});

test("Meta does not assume a Page is missing when Page discovery is incomplete", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery({ pagesStatus: "partial" }),
    existingAdAccounts: [],
    profile,
  });

  assert.equal(result.status, "unable_to_verify");
  assert.match(result.summary, /could not confirm a complete Page inventory/i);
});

test("Meta can proceed with a discovered advertisable Page even if unrelated inventory is partial", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery({
      pagesStatus: "partial",
      permissions: [
        { name: "pages_show_list", label: "Page list", state: "granted", purpose: "Test" },
        { name: "ads_management", label: "Ads Management", state: "granted", purpose: "Test" },
      ],
      pages: [{
        id: "page-1",
        name: "Available Page",
        category: "Retail",
        source: ["direct_user_access"],
        tasks: ["ADVERTISE"],
        canAdvertise: true,
        adAccountAssociation: "not_checked",
      }],
    }),
    existingAdAccounts: [],
    profile,
  });

  assert.equal(result.status, "manual_setup_required");
  assert.equal(result.actions[0]?.id, "meta-first-account-setup");
});

test("Meta Business Management permission is not required for the personal Ad Account setup path", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery({
      permissions: [
        { name: "pages_show_list", label: "Page list", state: "granted", purpose: "Test" },
        { name: "ads_management", label: "Ads Management", state: "granted", purpose: "Test" },
      ],
      pages: [{
        id: "page-1",
        name: "Example Page",
        category: "Retail",
        source: ["direct_user_access"],
        tasks: ["ADVERTISE"],
        canAdvertise: true,
        adAccountAssociation: "not_checked",
      }],
    }),
    existingAdAccounts: [],
    profile,
  });

  assert.equal(result.status, "manual_setup_required");
  assert.ok(result.actions.every((action) => action.id !== "grant-meta-business-management"));
});

test("Meta prefers reusing an existing active Ad Account over creating another one", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery(),
    existingAdAccounts: [{ name: "Existing Meta Ad Account", status: 1 }],
    profile,
  });
  assert.equal(result.status, "existing_account_available");
});

test("Meta does not recommend new account setup for a disabled existing account", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery(),
    existingAdAccounts: [{ name: "Disabled account", status: 2 }],
    profile,
  });
  assert.equal(result.status, "not_eligible");
  assert.match(result.summary, /will not create another account/i);
});

test("Meta billing status requires provider action rather than a duplicate account", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: metaDiscovery(),
    existingAdAccounts: [{ name: "Unsettled account", status: 3 }],
    profile,
  });
  assert.equal(result.status, "manual_setup_required");
  assert.match(result.summary, /billing action/i);
});

test("Meta does not assume an existing account is active when its status is unknown", () => {
  const result = evaluateMetaAccountCreationEligibility({
    connected: true,
    discovery: null,
    existingAdAccounts: [{ name: "Unknown status account", status: null }],
    profile,
  });
  assert.equal(result.status, "unable_to_verify");
  assert.match(result.summary, /could not confirm whether it is active/i);
});
