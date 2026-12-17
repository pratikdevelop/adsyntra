import { spawnSync } from "node:child_process";

const ownedFiles = [
  "src/models/ai-campaign-generation-job.model.ts",
  "src/routes/ai-campaign-generation.routes.ts",
  "src/services/ai-campaign-generation-job.service.ts",
  "src/services/ai-campaign-generation-job.service.test.ts",
  "src/services/ai-campaign-generation-worker.service.ts",
  "src/ai-campaign-setup/context-review.ts",
  "src/ai-campaign-setup/context-review.test.ts",
];

const result = spawnSync(
  "npx",
  ["tsc", "-p", "tsconfig.json", "--noEmit", "--pretty", "false"],
  { cwd: process.cwd(), encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
);
const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
const diagnostics = output.split(/\r?\n/).filter((line) => /error TS\d+/.test(line));
const owned = diagnostics.filter((line) =>
  ownedFiles.some((file) => line.replaceAll("\\", "/").includes(file)),
);
if (owned.length) {
  console.error("TypeScript diagnostics in AI campaign-generation files:");
  for (const line of owned) console.error(line);
  process.exit(1);
}
if (result.status !== 0 && diagnostics.length === 0) {
  console.error(output);
  process.exit(result.status ?? 1);
}
console.log(
  `No TypeScript diagnostics in ${ownedFiles.length} AI campaign-generation files. ${diagnostics.length} diagnostics remain in unrelated repository files.`,
);
