import { spawnSync } from "node:child_process";

const ownedFiles = [
  "src/campaign-templates/campaign-template.catalog.ts",
  "src/campaign-templates/campaign-template.service.ts",
  "src/campaign-templates/campaign-template.service.test.ts",
  "src/campaign-templates/campaign-template-recommendation.service.ts",
  "src/campaign-templates/campaign-template-recommendation.service.test.ts",
  "src/campaign-templates/campaign-template.types.ts",
  "src/campaign-capabilities/campaign-capability.data.ts",
  "src/campaign-capabilities/campaign-capability.registry.test.ts",
  "src/routes/campaign-templates.routes.ts",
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
const diagnostics = output.split(/\r?\n/).filter(line => /error TS\\d+/.test(line));
const owned = diagnostics.filter(line => ownedFiles.some(file => line.includes(file)));
if (owned.length) {
  console.error("TypeScript diagnostics in PRA-25-owned API files:");
  for (const line of owned) console.error(line);
  process.exit(1);
}
if (result.status !== 0 && diagnostics.length === 0) {
  console.error(output);
  process.exit(result.status ?? 1);
}
console.log(`No TypeScript diagnostics in ${ownedFiles.length} PRA-25-owned API files. ${diagnostics.length} diagnostics remain in unrelated repository files; the full typecheck step reports them separately.`);
