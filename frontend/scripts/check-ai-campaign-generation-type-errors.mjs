import { spawnSync } from "node:child_process";

const ownedFiles = [
  "src/lib/ai-campaign-generation-api.ts",
  "src/features/campaign-builder/AiCampaignGenerationContextReview.tsx",
  "src/features/campaign-builder/AiCampaignGenerationPanel.tsx",
  "src/features/campaign-template-picker/campaign-template-handoff.ts",
  "src/features/campaign-template-picker/campaign-template-picker.types.ts",
  "src/app/dashboard/campaigns/new/page.tsx",
];
const result = spawnSync(
  "npx",
  ["tsc", "--noEmit", "--pretty", "false"],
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
  `No TypeScript diagnostics in ${ownedFiles.length} AI campaign-generation frontend files. ${diagnostics.length} diagnostics remain in unrelated repository files.`,
);
