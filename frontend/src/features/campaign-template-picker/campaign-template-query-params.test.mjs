import assert from "node:assert/strict";
import test from "node:test";

import {
  CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS,
  copyAllowedCampaignTemplateQueryParams,
} from "./campaign-template-query-params.ts";

test("forwards every supported campaign brief input through the authenticated API proxy", () => {
  const source = new URLSearchParams(
    "businessDescription=Retailer&businessName=Northstar&businessModel=ONLINE_ONLY&industry=APPAREL_FASHION&productOrService=Clothing&targetCustomer=Young+adults&differentiator=Verified+fit&workflow=Shop+online&offer=Confirmed+offer&objective=SALES&q=collection&provider=googleAds&browseAll=1",
  );
  const forwarded = copyAllowedCampaignTemplateQueryParams(source);

  assert.deepEqual([...forwarded.entries()], [...source.entries()]);
  assert.ok(CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS.includes("targetCustomer"));
  assert.ok(CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS.includes("differentiator"));
  assert.ok(CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS.includes("workflow"));
  assert.ok(CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS.includes("offer"));
  assert.ok(CAMPAIGN_TEMPLATE_PROXY_QUERY_KEYS.includes("browseAll"));
});

test("does not forward unrecognised query parameters to the API", () => {
  const source = new URLSearchParams(
    "businessDescription=Retailer&unknown=secret&debug=true",
  );
  const forwarded = copyAllowedCampaignTemplateQueryParams(source);

  assert.deepEqual([...forwarded.entries()], [["businessDescription", "Retailer"]]);
});
