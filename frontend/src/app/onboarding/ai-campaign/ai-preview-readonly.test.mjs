import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("preview creative studio has no preview-load generation effect", () => {
  const source = readFileSync(new URL("./ai-creative-studio.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /initialRequestStarted|void generateCreative\(\);\s*\n\s*\}, \[generateCreative/);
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
