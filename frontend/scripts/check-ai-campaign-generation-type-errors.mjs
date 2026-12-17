import { spawnSync } from "node:child_process";

const ownedFiles = [
  "src/lib/ai-campaign-generation-api.ts",
  "src/features/campaign-builder/AiCampaignGenerationContextReview.tsx",
  "src/features/campaign-builder/AiCampaignGenerationPanel.tsx",
  "src/features/campaign-builder/ai-campaign-draft-application.ts",
  "src/features/campaign-template-picker/campaign-template-handoff.ts",
  "src/features/campaign-template-picker/campaign-template-picker.types.ts",
  "src/app/dashboard/campaigns/start/page.tsx",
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
const owned = diagnostics.filter((line) => {
  const normalized = line.replaceAll("\\", "/");
  if (ownedFiles.some((file) => normalized.includes(file))) return true;
  if (!normalized.includes("src/app/dashboard/campaigns/new/page.tsx(")) return false;
  const lineNumber = Number(normalized.match(/page\.tsx\((\d+),/)?.[1]);
  // CampaignEntry owns the profile-prefill route; the later range owns the
  // generated-output import and loading gate. Avoid unrelated legacy builder code.
  return (lineNumber >= 2300 && lineNumber <= 2440) ||
    (lineNumber >= 13150 && lineNumber <= 13450);
});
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
