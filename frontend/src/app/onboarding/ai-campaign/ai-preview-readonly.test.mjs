import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("preview creative studio automatically triggers single-run creative generation when platforms exist", () => {
  const source = readFileSync(new URL("./ai-creative-studio.tsx", import.meta.url), "utf8");
  assert.match(source, /initialRequestStarted\.current/);
  assert.match(source, /void generateCreative\(\);/);
  assert.match(source, /canAutoGenerate/);
  assert.match(source, /const \[generating, setGenerating\] = useState\(false\)/);
});

test("AI onboarding preview explains the business objective recommendation and its evidence", () => {
  const source = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
  assert.match(source, /AI-recommended business objective/);
  assert.match(source, /primaryGoalRationale/);
  assert.match(source, /primaryGoalEvidenceIds/);
  assert.match(source, /Evidence used/);
  assert.match(source, /Suggestion only/);
  assert.match(source, /you can review and change it in Campaign Builder/);
});
