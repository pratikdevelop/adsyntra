# AdSyntra — Default Campaign & Ad Templates

## Research, feasibility, requirements and implementation plan

**Prepared:** 4 December 2026  
**Implementation branch:** `feature/default-campaign-template-catalog`  
**Status:** Phase 1 — static template catalog implementation in progress  
**Platforms:** Google Ads and Meta Ads  
**Organization:** Industry first, then business goal  
**Product decision:** curated templates; reuse existing Campaign Creation wizard

---

## 1. Product objective

Create a beginner-friendly, curated catalog of default campaign/ad templates. A user selects an industry first, then a business goal, then Google Ads, Meta Ads or both. Later phases will add the gallery, preview and a safe adapter into the existing Campaign Creation wizard.

The template system is **not** a second campaign builder and does not create provider campaigns directly.

## 2. Existing project foundations

The current Campaign Creation flow already contains:
- A shared AdSyntra business objective: `SALES`, `LEADS`, `WEBSITE_TRAFFIC`, `AWARENESS`, `ENGAGEMENT`, `APP_PROMOTION`.
- Separate Google Ads and Meta Ads provider configuration.
- A frontend creative capability registry for format-specific copy/media requirements.
- A backend Campaign Capability Registry for campaign type, provider hierarchy, prerequisites and source implementation status.
- Existing account-specific lookups and provider execution/validation services.

Keep these responsibilities separate. The template catalog references existing capability IDs; it must not copy or replace the capability registries.

## 3. User journey (later UI phase)

1. Select industry.
2. Select business goal.
3. Select Google Ads, Meta Ads or both.
4. Browse templates and inspect a preview.
5. Apply the selected template to the existing Campaign Creation wizard.
6. Complete account-specific fields, validate and review.
7. Create only after the user explicitly confirms.

The current milestone implements the **catalog data and contracts only**. It does not yet add UI, template application, campaign mapping, backend endpoints or provider mutations.

## 4. Template safety rules

Templates contain editable suggestions, not business facts or spend decisions.

Never store or prefill:
- Numeric budget amounts or an assumed currency.
- Account/customer IDs, Meta Page IDs, Pixel/Dataset IDs, conversion action IDs.
- Location IDs, audience IDs, saved audience IDs or other account-owned resources.
- Invented business names, offers, discounts, prices, claims, guarantees, ratings or performance promises.
- A default activation state that publishes or activates provider resources.

Use placeholders such as `[Business Name]`, `[City]`, `[Product]` and `[Verified Benefit]`. Budget, dates, location, audience and provider resources must be supplied/selected by the user and validated by existing flows.

## 5. Provider-specific design

A “Both” selection means one shared business brief with two independent provider recipes. It does not mean one identical configuration is sent to both providers.

Each recipe identifies:
- Provider.
- Backend campaign capability ID.
- Frontend creative capability ID.
- Builder campaign type and provider-native objective.
- Ad format and optional performance-goal suggestion.
- Source-coverage label and a human-readable readiness note.
- Editable creative copy/keyword/CTA suggestions.

The backend Campaign Capability Registry remains authoritative for create readiness. The frontend creative registry remains authoritative for media and text requirements. Source status is not live account verification.

## Current implementation status (4 December 2026)

- **Phase 1 — Catalog and types:** implemented on `feature/default-campaign-template-catalog`.
- **Phase 2 — Industry and goal selection UI:** implemented as `/dashboard/campaigns/templates` and linked from dashboard navigation.
- The selection UI presents industry first, then all six shared AdSyntra business goals. It shows how many curated templates match the selected industry/goal and provides a manual “Start from scratch” path.
- **Not yet implemented:** provider selection, full template gallery, detailed preview, template-to-builder mapping and apply behavior.
- **Verification:** repository changes have been reviewed via branch diff; local lint/typecheck/build and browser walkthrough are still pending.

## 6. Phase plan

### Phase 0 — source audit and contract freeze
- Inspect the latest `main` branch and existing campaign/capability contracts.
- Preserve current provider-specific campaign execution.
- Confirm the static catalog is the lowest-risk first milestone.

### Phase 1 — template catalog and types (current)
- Add strongly typed template contracts.
- Add a versioned static TypeScript catalog.
- Seed a small curated starter set across E-commerce, Local Services, Education, Real Estate and SaaS.
- Include Google Search and Meta single-image recipes as independent provider recipes.
- Reference existing campaign and creative capability IDs.
- Add filtering helpers for industry, goal and selected provider set.
- Do not change the Campaign Creation page or create provider API calls.

**Phase 1 implementation files**
- `frontend/src/features/campaign-templates/campaign-template.types.ts`
- `frontend/src/features/campaign-templates/campaign-template.catalog.ts`

### Phase 2 — industry and goal selection UI
- Industry selection comes before business goal.
- Show only goals with relevant catalog entries.
- Preserve “Start from scratch”.

### Phase 3 — provider selection, template gallery and preview
- Filter by Google, Meta or Both.
- Show each provider recipe separately.
- Clearly mark partial/preview-only recipes.
- Explain what the user must supply.

### Phase 4 — template-to-existing-builder mapper
- Map only approved fields into existing wizard state.
- Preserve user edits and ask before overwriting.
- Re-resolve account resources when selected accounts change.
- Reuse current validators; never bypass them.

### Phase 5 — capability-aware readiness
- Resolve recipes against the live backend capability response.
- Gate unsupported, partial, blocked and account-ineligible combinations.
- Never infer provider readiness from the static template catalog alone.

### Phase 6 — regression and product-readiness checks
- Frontend lint, typecheck and build.
- API tests/typecheck if API changes are introduced.
- Existing manual campaign flow regression.
- Template filtering, preview and apply walkthrough.
- Provider validate-only tests for enabled recipes.
- Live provider tests only with explicit approval and safe test accounts.

The repository roadmap currently defers consolidated testing until the feature set is ready. Do not report code as provider-verified or production-ready before the final checks.

## 7. Initial curated template set

Phase 1 includes these starter presets:
- E-commerce + Sales — Google Search and Meta single image.
- E-commerce + Website Traffic — Google Search and Meta single image.
- Local Services + Leads — Google Search and Meta single image.
- Education + Leads — Google Search and Meta single image.
- Real Estate + Leads — Google Search and Meta single image.
- SaaS + Leads — Google Search and Meta single image.

This is a deliberately small starter catalog, not every industry × goal × provider combination. Hospitality is listed as a future industry category; no template is included until its provider recipe is reviewed.

## 8. Known capability caveats

- Google Search is marked `IMPLEMENTED_IN_SOURCE` in the current backend capability registry; this does not guarantee account eligibility or live success.
- Meta campaign creation is marked `PARTIAL` in the current backend capability registry. Meta recipes therefore carry a partial source-coverage label and must remain gated by runtime capability and validation checks in later UI/application phases.
- The current frontend creative registry marks Meta single-image as `SUPPORTED`; this creative-format status does not override the backend campaign-level partial status.
- Do not add Google Demand Gen, Shopping, App or other incomplete workflows to the initial usable template recipes.
- Do not change Google Ads or Meta Graph API versions as part of template work.

## 9. Acceptance criteria

For Phase 1:
- Template types are strongly typed and separate from campaign execution payloads.
- Catalog is versioned and contains the six reviewed starter presets.
- Every provider recipe references existing capability IDs.
- Google and Meta settings are kept separate.
- No account-specific identifiers, numeric budgets or schedule values are included.
- Filtering works for industry, business goal and provider selection.
- Existing Campaign Creation UI and provider execution paths remain unchanged.

For the complete feature:
- Users can choose industry before goal, then platform(s).
- Preview describes suggestions and required user inputs.
- Applying a template fills the existing wizard only.
- Existing validators and provider-specific execution remain authoritative.
- Unsupported combinations are clearly gated.
- Manual “start from scratch” continues to work.

## 10. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A preset appears live-ready when provider support is partial | Resolve against backend capability registry at runtime and gate incomplete recipes |
| Google and Meta settings are treated as identical | Keep independent provider recipes |
| Template invents business facts or budget | Use placeholders; require user entry and review |
| Account changes leave stale resource IDs | Clear and re-resolve account-owned resources in mapper phase |
| Template overwrites user edits | Track dirty state and ask before replacing |
| Too many choices overwhelm beginners | Start with six curated presets and expand from usage |

## 11. Official provider references

- Google Ads campaigns overview: https://developers.google.com/google-ads/api/docs/campaigns/overview
- Google Ads create campaigns: https://developers.google.com/google-ads/api/docs/campaigns/create-campaigns
- Google Ads Search campaign setup: https://developers.google.com/google-ads/api/docs/campaigns/search-campaigns/getting-started
- Google Ads Responsive Search Ads: https://developers.google.com/google-ads/api/docs/ads/creating-responsive-search-ads
- Meta Marketing API Campaign reference: https://developers.facebook.com/docs/marketing-api/reference/adcampaigngroup/
- Meta Ad Set destination type: https://developers.facebook.com/docs/marketing-api/adset/destination_type/
- Meta Marketing API reference: https://developers.facebook.com/docs/marketing-api/reference/

Re-check the provider docs, account eligibility and repository capability registry before enabling a recipe. Do not upgrade API versions as part of this feature without separate review.

## 12. Implementation boundaries for this branch

- Work only on `feature/default-campaign-template-catalog`, created from latest `main`.
- Add this plan to `docs/unified-ads-platform/DEFAULT_CAMPAIGN_AD_TEMPLATES_RESEARCH_AND_IMPLEMENTATION_PLAN.md`.
- Phase 1 catalog/types only; no UI, mapper, backend route, database or provider mutation.
- Do not push or merge to `main` unless explicitly requested.
- Keep the branch available for subsequent template phases and review.
