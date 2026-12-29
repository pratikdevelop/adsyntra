import assert from "node:assert/strict";
import test from "node:test";
import {
  mapPrimaryGoalToGoogleObjective,
  mapPrimaryGoalToMetaObjective,
  isGoogleOptimizationIntentCompatible,
} from "./business-objective.mapping.js";

test("maps AdSyntra business goals to Google Ads business objective values", () => {
  assert.equal(mapPrimaryGoalToGoogleObjective("SALES"), "SALES");
  assert.equal(mapPrimaryGoalToGoogleObjective("LEADS"), "LEADS");
  assert.equal(mapPrimaryGoalToGoogleObjective("WEBSITE_TRAFFIC"), "WEBSITE_TRAFFIC");
  assert.equal(mapPrimaryGoalToGoogleObjective("AWARENESS"), "AWARENESS");
  assert.equal(mapPrimaryGoalToGoogleObjective("ENGAGEMENT"), "CONSIDERATION");
  assert.equal(mapPrimaryGoalToGoogleObjective("APP_INSTALLS"), "APP_PROMOTION");
});

test("maps AdSyntra business goals to Meta outcome objectives", () => {
  assert.equal(mapPrimaryGoalToMetaObjective("SALES"), "OUTCOME_SALES");
  assert.equal(mapPrimaryGoalToMetaObjective("LEADS"), "OUTCOME_LEADS");
  assert.equal(mapPrimaryGoalToMetaObjective("WEBSITE_TRAFFIC"), "OUTCOME_TRAFFIC");
  assert.equal(mapPrimaryGoalToMetaObjective("AWARENESS"), "OUTCOME_AWARENESS");
  assert.equal(mapPrimaryGoalToMetaObjective("ENGAGEMENT"), "OUTCOME_ENGAGEMENT");
  assert.equal(mapPrimaryGoalToMetaObjective("APP_INSTALLS"), "OUTCOME_APP_PROMOTION");
});

test("rejects Google optimization goals that contradict the shared business objective", () => {
  assert.equal(isGoogleOptimizationIntentCompatible("SALES", "CONVERSIONS"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("SALES", "CONVERSION_VALUE"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("SALES", "CLICKS"), false);
  assert.equal(isGoogleOptimizationIntentCompatible("LEADS", "CONVERSIONS"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("LEADS", "CLICKS"), false);
  assert.equal(isGoogleOptimizationIntentCompatible("WEBSITE_TRAFFIC", "CLICKS"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("WEBSITE_TRAFFIC", "CONVERSIONS"), false);
  assert.equal(isGoogleOptimizationIntentCompatible("AWARENESS", "IMPRESSIONS"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("ENGAGEMENT", "CLICKS"), true);
  assert.equal(isGoogleOptimizationIntentCompatible("APP_INSTALLS", "CONVERSIONS"), false);
});
