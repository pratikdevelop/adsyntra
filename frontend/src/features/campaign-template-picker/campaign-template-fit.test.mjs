import assert from "node:assert/strict";
import test from "node:test";
import { CAMPAIGN_STARTER_TEMPLATES } from "../../../../api/src/campaign-templates/campaign-template.catalog.ts";
import {
  assessTemplateBusinessFit,
  normalizeTemplateBusinessModel,
} from "./campaign-template-fit.ts";

const saasDemoTemplate = CAMPAIGN_STARTER_TEMPLATES.find((t) => t.id === "saas-demo-leads");
const saasTrialTemplate = CAMPAIGN_STARTER_TEMPLATES.find((t) => t.id === "saas-free-trial-signups");
const localServiceTemplate = CAMPAIGN_STARTER_TEMPLATES.find((t) => t.id === "local-services-leads");
const generalFallbackTemplate = CAMPAIGN_STARTER_TEMPLATES.find((t) => t.id === "general-website-traffic");

assert.ok(saasDemoTemplate);
assert.ok(saasTrialTemplate);
assert.ok(localServiceTemplate);
assert.ok(generalFallbackTemplate);

test("normalizes both raw enums and formatted business-model labels", () => {
  assert.equal(normalizeTemplateBusinessModel("STORE_FRONT"), "STORE_FRONT");
  assert.equal(normalizeTemplateBusinessModel("physical storefront"), "STORE_FRONT");
  assert.equal(normalizeTemplateBusinessModel("service-area business"), "SERVICE_AREA");
  assert.equal(normalizeTemplateBusinessModel("online and physical business"), "HYBRID");
  assert.equal(normalizeTemplateBusinessModel("online-only business"), "ONLINE_ONLY");
  assert.equal(normalizeTemplateBusinessModel(""), null);
});

test("flags physical business selecting SaaS or online-only template without blocking", () => {
  for (const model of ["STORE_FRONT", "SERVICE_AREA"]) {
    const assessment = assessTemplateBusinessFit({
      template: saasTrialTemplate,
      profile: {
        businessModel: model,
        hasWebsite: false,
        hasAddress: model === "STORE_FRONT",
        serviceAreas: model === "SERVICE_AREA" ? ["Indore"] : [],
      },
    });
    assert.equal(assessment.canProceed, true);
    assert.equal(assessment.domainMismatch?.kind, "PHYSICAL_TO_ONLINE");
    assert.match(assessment.domainMismatch?.summary ?? "", /online|digital/i);
    assert.ok((assessment.domainMismatch?.cautions.length ?? 0) >= 2);
  }

  const saasDemoForClinic = assessTemplateBusinessFit({
    template: saasDemoTemplate,
    profile: { businessModel: "STORE_FRONT", hasAddress: true },
  });
  assert.equal(saasDemoForClinic.canProceed, true);
  assert.equal(saasDemoForClinic.domainMismatch?.kind, "PHYSICAL_TO_ONLINE");
});

test("flags reverse mismatch when online-only business picks a local/storefront template", () => {
  const assessment = assessTemplateBusinessFit({
    template: localServiceTemplate,
    profile: { businessModel: "ONLINE_ONLY", hasWebsite: true },
  });
  assert.equal(assessment.canProceed, true);
  assert.equal(assessment.domainMismatch?.kind, "ONLINE_TO_PHYSICAL");
  assert.ok(assessment.domainMismatch?.cautions.some((line) => /local|storefront|service area/i.test(line)));
});

test("general fallback template stays compatible across business models", () => {
  for (const model of ["STORE_FRONT", "SERVICE_AREA", "HYBRID", "ONLINE_ONLY"]) {
    const assessment = assessTemplateBusinessFit({
      template: generalFallbackTemplate,
      profile: { businessModel: model },
    });
    assert.equal(assessment.domainMismatch, null);
    assert.equal(assessment.canProceed, true);
  }
});

test("reports objective conflict when user switches goal away from template objective", () => {
  const assessment = assessTemplateBusinessFit({
    template: saasDemoTemplate,
    profile: { businessModel: "ONLINE_ONLY" },
    selectedObjective: "SALES",
  });
  assert.equal(assessment.canProceed, true);
  assert.ok(assessment.objectiveConflict);
  assert.equal(assessment.objectiveConflict.templateObjective, "LEADS");
  assert.equal(assessment.objectiveConflict.selectedObjective, "SALES");
});
