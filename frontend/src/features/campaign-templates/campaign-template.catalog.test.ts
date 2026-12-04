import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CAMPAIGN_TEMPLATE_CATALOG, CAMPAIGN_TEMPLATE_CATALOG_VERSION } from "./campaign-template.catalog";
import {
  TEMPLATE_COPY_LIMITS,
  readQuotedIds,
  validateCampaignTemplates,
} from "./campaign-template.validation";
import type { CampaignTemplate } from "./campaign-template.types";

const BACKEND_DATA = join("api", "src", "campaign-capabilities", "campaign-capability.data.ts");
const FRONTEND_REGISTRY = join("frontend", "src", "app", "dashboard", "campaigns", "new", "campaign-capability-registry.ts");

/** Walks up from the working directory until the monorepo root is found. */
function findRepoRoot(): string | null {
  let dir = resolve(process.cwd());
  for (; ;) {
    if (existsSync(join(dir, BACKEND_DATA))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

test("catalog version is semver", () => {
  assert.match(CAMPAIGN_TEMPLATE_CATALOG_VERSION, /^\d+\.\d+\.\d+$/);
});

test("catalog copy respects platform limits and has no invented facts", () => {
  const issues = validateCampaignTemplates(CAMPAIGN_TEMPLATE_CATALOG);
  assert.deepEqual(issues, [], "\n" + issues.join("\n"));
});

test("catalog references capability IDs that exist in the registries", (t) => {
  const root = findRepoRoot();
  if (!root) return t.skip("monorepo root not found; run from inside the repository");

  const campaignCapabilityIds = readQuotedIds(readFileSync(join(root, BACKEND_DATA), "utf8"));
  const creativeCapabilityIds = readQuotedIds(readFileSync(join(root, FRONTEND_REGISTRY), "utf8"));
  const issues = validateCampaignTemplates(CAMPAIGN_TEMPLATE_CATALOG, { campaignCapabilityIds, creativeCapabilityIds });

  assert.deepEqual(issues, [], "\n" + issues.join("\n"));
});

test("copy limits match the creative capability registry", (t) => {
  const root = findRepoRoot();
  if (!root) return t.skip("monorepo root not found; run from inside the repository");

  const source = readFileSync(join(root, FRONTEND_REGISTRY), "utf8");
  const limitFor = (id: string) => Number(new RegExp(`id:\\s*"${id}"[\\s\\S]*?maxLength:\\s*(\\d+)`).exec(source)?.[1]);

  assert.equal(limitFor("google-search-headlines"), TEMPLATE_COPY_LIMITS.googleHeadline);
  assert.equal(limitFor("google-search-descriptions"), TEMPLATE_COPY_LIMITS.googleDescription);
});

test("validator catches the problems it exists for", () => {
  const base = CAMPAIGN_TEMPLATE_CATALOG[0] as CampaignTemplate;
  const google = base.providers.googleAds;
  assert.ok(google);

  const broken: CampaignTemplate = {
    ...base,
    providers: {
      googleAds: {
        ...google,
        campaignCapabilityId: "googleAds.nope",
        creative: {
          ...google.creative,
          headlines: ["x".repeat(31), "Fine headline", "Fine headline", "Save 20% today"],
          descriptions: ["Hello, world", "y".repeat(91)],
        },
      },
    },
  };

  const issues = validateCampaignTemplates([broken, broken], {
    campaignCapabilityIds: new Set(["googleAds.search"]),
  }).join("\n");

  assert.match(issues, /31 characters/);
  assert.match(issues, /91 characters/);
  assert.match(issues, /comma or line break/);
  assert.match(issues, /duplicate of an earlier entry/);
  assert.match(issues, /digit, % or currency/);
  assert.match(issues, /unknown backend campaignCapabilityId/);
  assert.match(issues, /duplicate id/);
});
