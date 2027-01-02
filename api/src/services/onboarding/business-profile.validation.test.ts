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

test("normalizes optional campaign planning details", () => {
  const result = parseBusinessProfile({
    ...validProfile,
    brandName: "  Example Home  ",
    productPriceRange: "  ₹5,000–₹25,000  ",
    monthlyAdBudget: 12500.5,
    targetLocations: ["Indore", "Ujjain", " indore "],
    preferredLanguages: ["English", "Hindi", " english "],
    landingPageUrl: "https://example.com/summer",
    competitorWebsites: ["https://competitor.example", "https://other.example/"],
  });

  assert.equal(result.brandName, "Example Home");
  assert.equal(result.productPriceRange, "₹5,000–₹25,000");
  assert.equal(result.monthlyAdBudget, 12500.5);
  assert.deepEqual(result.targetLocations, ["Indore", "Ujjain"]);
  assert.deepEqual(result.preferredLanguages, ["English", "Hindi"]);
  assert.equal(result.landingPageUrl, "https://example.com/summer");
  assert.deepEqual(result.competitorWebsites, [
    "https://competitor.example/",
    "https://other.example/",
  ]);
});

test("validates campaign planning budget and URLs", () => {
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, monthlyAdBudget: -1 }),
    /monthlyAdBudget must be a number between 0 and 1000000000/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, landingPageUrl: "javascript:alert(1)" }),
    /landingPageUrl must be a valid HTTP or HTTPS URL/,
  );
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, competitorWebsites: ["ftp://example.com"] }),
    /competitorWebsites\[0\] must be a valid HTTP or HTTPS URL/,
  );
});

test("preserves campaign planning details across partial profile updates", () => {
  const existing = parseBusinessProfile({
    ...validProfile,
    brandName: "Example Home",
    productPriceRange: "₹5,000–₹25,000",
    monthlyAdBudget: 12500,
    targetLocations: ["Indore", "Ujjain"],
    preferredLanguages: ["English", "Hindi"],
    landingPageUrl: "https://example.com/summer",
    competitorWebsites: ["https://competitor.example"],
  });

  const updated = parseBusinessProfile({ businessName: "Updated Retail" }, existing);
  assert.equal(updated.brandName, "Example Home");
  assert.equal(updated.monthlyAdBudget, 12500);
  assert.deepEqual(updated.targetLocations, ["Indore", "Ujjain"]);
  assert.deepEqual(updated.preferredLanguages, ["English", "Hindi"]);
  assert.deepEqual(updated.competitorWebsites, ["https://competitor.example/"]);
});

test("validates the preferred ad-language list length", () => {
  assert.throws(
    () => parseBusinessProfile({
      ...validProfile,
      preferredLanguages: Array.from({ length: 13 }, (_, index) => `Language ${index + 1}`),
    }),
    /preferredLanguages must contain 12 items or fewer/,
  );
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
  assert.throws(
    () => parseBusinessProfile({ ...validProfile, currency: "RUP" }),
    /supported ISO 4217 currency code/,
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
