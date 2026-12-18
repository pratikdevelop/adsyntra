import assert from "node:assert/strict";
import test from "node:test";

import { parseBusinessProfile } from "./business-profile.validation.js";

const validProfile = {
  businessName: "Example Retail",
  industry: { code: "retail", label: "Retail" },
  businessModel: "STORE_FRONT",
  websiteUrl: "https://example.com",
  businessEmail: "hello@example.com",
  phoneE164: "+919876543210",
  countryCode: "IN",
  address: {
    line1: "10 Example Road",
    locality: "Indore",
    administrativeArea: "Madhya Pradesh",
    postalCode: "452001",
    countryCode: "IN",
  },
  serviceAreas: [],
  timezone: "Asia/Kolkata",
  currency: "INR",
  description: "Retail business",
};

test("normalizes a complete storefront business profile", () => {
  const result = parseBusinessProfile(validProfile);
  assert.equal(result.industry.code, "RETAIL");
  assert.equal(result.countryCode, "IN");
  assert.equal(result.currency, "INR");
  assert.equal(result.timezone, "Asia/Kolkata");
  assert.equal(result.websiteUrl, "https://example.com/");
  assert.equal(result.businessEmail, "hello@example.com");
});

test("requires a valid business email", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, businessEmail: "" }),
    /businessEmail is required/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, businessEmail: "not-an-email" }),
    /valid email address/,
  );
});

test("allows an online-only business without a public address", () => {
  const result = parseBusinessProfile({
    ...validProfile,
    businessModel: "ONLINE_ONLY",
    address: null,
  });
  assert.equal(result.businessModel, "ONLINE_ONLY");
  assert.equal(result.address, undefined);
});

test("requires an address for storefront and hybrid businesses", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, address: null }),
    /address is required/,
  );
});

test("requires service areas for service-area businesses", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, businessModel: "SERVICE_AREA", serviceAreas: [] }),
    /at least one service area/,
  );
});

test("rejects invalid website protocols and E.164 phone numbers", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, websiteUrl: "javascript:alert(1)" }),
    /HTTP or HTTPS/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, phoneE164: "9876543210" }),
    /E.164/,
  );
});

test("rejects unknown fields and invalid timezone/currency", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, unexpected: true }),
    /Unsupported business profile field/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, timezone: "Mars/Olympus" }),
    /valid IANA timezone/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, currency: "IN" }),
    /three-letter ISO 4217/,
  );
});

test("supports partial top-level updates by merging the saved profile", () => {
  const existing = parseBusinessProfile(validProfile);
  const updated = parseBusinessProfile({ businessName: "Example Retail Updated" }, existing);
  assert.equal(updated.businessName, "Example Retail Updated");
  assert.equal(updated.businessEmail, "hello@example.com");
  assert.equal(updated.currency, "INR");
  assert.equal(updated.address?.locality, "Indore");
});

test("accepts optional marketing context and trims each value", () => {
  const result = parseBusinessProfile({
    ...validProfile,
    marketingContext: {
      productOrService: "  Custom furniture  ",
      targetCustomer: "  Homeowners  ",
      differentiator: "  Made to order  ",
      workflow: "  Browse, consult, purchase  ",
    },
  });

  assert.deepEqual(result.marketingContext, {
    productOrService: "Custom furniture",
    targetCustomer: "Homeowners",
    differentiator: "Made to order",
    workflow: "Browse, consult, purchase",
  });
});

test("supports partial marketing-context updates without dropping saved fields", () => {
  const existing = parseBusinessProfile({
    ...validProfile,
    marketingContext: {
      productOrService: "Custom furniture",
      targetCustomer: "Homeowners",
      differentiator: "Made to order",
    },
  });

  const updated = parseBusinessProfile({
    marketingContext: { targetCustomer: "Interior designers" },
  }, existing);

  assert.deepEqual(updated.marketingContext, {
    productOrService: "Custom furniture",
    targetCustomer: "Interior designers",
    differentiator: "Made to order",
  });
});

test("allows an individual marketing-context field to be cleared", () => {
  const existing = parseBusinessProfile({
    ...validProfile,
    marketingContext: {
      productOrService: "Custom furniture",
      targetCustomer: "Homeowners",
    },
  });

  const updated = parseBusinessProfile({
    marketingContext: { targetCustomer: null },
  }, existing);

  assert.deepEqual(updated.marketingContext, {
    productOrService: "Custom furniture",
  });
});

test("accepts an empty marketing context for older profiles and rejects unknown context keys", () => {
  const legacy = parseBusinessProfile(validProfile);
  assert.equal(legacy.marketingContext, undefined);

  assert.throws(
    () => parseBusinessProfile({
      ...validProfile,
      marketingContext: { guessedOffer: "50% off" },
    }),
    /Unsupported marketingContext field/,
  );
});

test("allows all marketing context to be cleared", () => {
  const existing = parseBusinessProfile({
    ...validProfile,
    marketingContext: { productOrService: "Custom furniture" },
  });

  const updated = parseBusinessProfile({ marketingContext: null }, existing);
  assert.equal(updated.marketingContext, undefined);
});

test("enforces marketing-context field length limits", () => {
  assert.throws(
    () => parseBusinessProfile({
      ...validProfile,
      marketingContext: { productOrService: "x".repeat(501) },
    }),
    /marketingContext.productOrService must be 500 characters or fewer/,
  );
});

test("allows an online-only update to clear a previously saved physical address", () => {
  const existing = parseBusinessProfile(validProfile);
  const updated = parseBusinessProfile({ businessModel: "ONLINE_ONLY", address: null }, existing);
  assert.equal(updated.businessModel, "ONLINE_ONLY");
  assert.equal(updated.address, undefined);
});
