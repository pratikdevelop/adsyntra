import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("preview creative studio has no preview-load generation effect", () => {
  const source = readFileSync(new URL("./ai-creative-studio.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /initialRequestStarted|void generateCreative\(\);\s*\n\s*\}, \[generateCreative/);
  assert.match(source, /const \[generating, setGenerating\] = useState\(false\)/);
});
