import { spawnSync } from "node:child_process";

const ownedFiles = [
  "src/app/api/campaign-templates/route.ts",
  "src/features/campaign-template-picker/campaign-template-query-params.ts",
  "src/features/campaign-template-picker/campaign-template-fit.ts",
  "src/features/campaign-template-picker/CampaignTemplateBuilderGuidance.tsx",
  "src/features/campaign-template-picker/campaign-template-picker.types.ts",
  "src/features/campaign-template-picker/campaign-template-handoff.ts",
  "src/features/campaign-template-picker/campaign-template-personalization.ts",
  "src/lib/campaign-template-api.ts",
];
const result = spawnSync("npx", ["tsc", "-p", "tsconfig.json", "--noEmit", "--pretty", "false"], {
  cwd: process.cwd(),
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
});
const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
const diagnostics = output.split(/\r?\n/).filter(line => /error TS\d+/.test(line));
const owned = diagnostics.filter(line => ownedFiles.some(file => line.includes(file)));
if (owned.length) {
  console.error("TypeScript diagnostics in PRA-25-owned frontend files:");
  for (const line of owned) console.error(line);
  process.exit(1);
}
if (result.status !== 0 && diagnostics.length === 0) {
  console.error(output);
  process.exit(result.status ?? 1);
}
console.log(`No TypeScript diagnostics in ${ownedFiles.length} PRA-25-owned frontend files. ${diagnostics.length} diagnostics remain in unrelated repository files; the full build reports them separately.`);
