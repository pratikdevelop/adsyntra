import test from "node:test";
import assert from "node:assert/strict";
import { createCampaignBuilderAutosaveKey, isCampaignBuilderAutosaveSnapshot } from "./campaign-builder-autosave.ts";
test("autosave keys are scoped to the current builder draft id", () => {
  assert.equal(createCampaignBuilderAutosaveKey("draft:123"), "adsyntra:campaign-builder:autosave:v1:draft%3A123");
  assert.notEqual(createCampaignBuilderAutosaveKey("draft:123"), createCampaignBuilderAutosaveKey("draft:456"));
});
test("validates restorable step and control snapshots", () => {
  assert.equal(isCampaignBuilderAutosaveSnapshot({version:1,step:3,furthestStep:4,savedAt:1,controls:[{key:"id:name",tag:"INPUT",type:"text",value:"Spring"}]}),true);
  assert.equal(isCampaignBuilderAutosaveSnapshot({version:1,step:6,furthestStep:6,savedAt:1,controls:[]}),false);
  assert.equal(isCampaignBuilderAutosaveSnapshot({version:1,step:3,furthestStep:2,savedAt:1,controls:[]}),false);
});
