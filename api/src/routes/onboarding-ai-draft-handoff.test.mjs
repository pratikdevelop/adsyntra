import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("completed onboarding runs cannot reopen or regenerate the onboarding AI preview draft", () => {
  const source = readFileSync(new URL("./onboarding.routes.ts", import.meta.url), "utf8");
  const endpointStart = source.indexOf('router.post("/runs/:runId/ai-campaign-draft"');
  const endpointEnd = source.indexOf('router.post("/runs/:runId/ai-campaign-draft/retry"', endpointStart);
  assert.notEqual(endpointStart, -1, "AI campaign draft endpoint must exist");
  assert.notEqual(endpointEnd, -1, "AI campaign draft retry endpoint must follow it");
  const endpoint = source.slice(endpointStart, endpointEnd);
  const completedGuard = endpoint.indexOf('if (run.status === "completed")');
  const savedDraftReuse = endpoint.indexOf("if (run.aiCampaignDraft)");
  assert.notEqual(completedGuard, -1, "completed-run guard must exist");
  assert.notEqual(savedDraftReuse, -1, "saved-draft reuse branch must exist");
  assert.ok(completedGuard < savedDraftReuse, "completed-run guard must run before returning or recovering a saved draft");
});

test("Meta Ad recovery UI offers a read-only link-existing-Ad action", () => {
  const source = readFileSync(new URL("../../../frontend/src/app/dashboard/campaigns/retry/page.tsx", import.meta.url), "utf8");
  assert.match(source, /meta\/ad\/reconcile/);
  assert.match(source, /I already created the Ad — Find and link it/);
  assert.match(source, /body: JSON\.stringify\(\{ confirm: true \}\)/);
});
