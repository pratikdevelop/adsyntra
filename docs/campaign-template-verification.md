# Campaign Template System — Verification Checklist

This checklist is the final integration pass for PR #14. These are live/manual scenarios; unit tests and a deployment status do not replace them.

## Phase 2 verification — shared template initialization

Checked against `bf9e295` using Node.js 26.13.1 and npm 11.20.0. The frontend selection and recovery checks passed. Full-page lint remains open. No live campaign, provider, database or authenticated deployment was used.

| Check | Result |
| --- | --- |
| Initial regression | Replaying the original connection effect against short links reproduced 6 mismatches out of 56. The affected starters were Performance Max, engagement and app promotion. |
| Picker to builder | With a mocked saved profile, Chrome opened Find templates → Preview → Customize this template for Performance Max. The URL contained only the three expected keys, the campaign name retained the business name, and Google alone was selected with both accounts connected. |
| Final selection | **0 mismatches out of 56** in both the Node suite and headless Chrome. All 14 catalog starters went through the v1 writer and reader with Google only, Meta only, both and neither. Node also checked stale account IDs and connections without a selected ID. |
| Compatibility | Node covered absent optional v1 fields, URL precedence, duplicates, unknown and disjoint restrictions, empty lists, denied storage, malformed JSON, invalid hierarchy, identity mismatch and unsupported versions. Chrome verified legacy and manual starts, manual additions with empty platform-specific copy, and recovery links without a creative prompt. |
| Missing-account guidance | Chrome checked each unavailable platform and the starter outcome in the alert. With one connected platform, the two buttons matched that platform and excluded the current starter. With neither connected, no alternative appeared. Switching to an alternative produced a fresh short link and selected the connected platform. |
| Interaction | Chrome exercised both arrival orders, a stale account response after navigation, failed fetch and retry, explicit choice, account removal and refresh after editing the campaign name. Budgets, start times and Meta image URL started empty. Node checked campaign location overrides, recommendation-only targeting and unresolved copy. |
| Request boundary | Chrome used `general-website-traffic` with simulated form inputs. For Google, Meta and both, the six intercepted preflight and validation requests each contained exactly the selected provider keys, matching template draft hierarchies, `validateOnly: true` and `confirm: false`. Switching platforms cleared the preview, ignored a late preflight response and blocked resubmission without preparation. |

### Commands and results

From `frontend/` run the following checks.

```sh
npm run test:campaign-template-backlog
node --test --test-isolation=none src/features/campaign-template-picker/*.test.mjs src/features/campaign-builder/template-platform-selection.test.mjs
node --no-opt node_modules/.bin/eslint src/app/dashboard/campaigns/{new,template-picker}/page.tsx src/features/campaign-template-picker/campaign-template-handoff{.ts,.test.mjs} src/features/campaign-builder/template-platform-selection{.ts,.test.mjs} -f json -o /tmp/ads-lint-after.json
```

- The package script passed all 3 test files. The second command reported **23 passed, 0 failed**.
- The repository-wide lint command still reports legacy findings in the large Campaign Builder page. The PRA-25 workflow lints the Template Finder page and the isolated template-picker/API handoff modules, while the builder remains in the changed-file TypeScript check and frontend build. No lint rule is disabled.
- A frontend TypeScript compiler comparison with emit and incremental writes disabled found 362 diagnostics against 446 on the baseline. No additional file, diagnostic code and message combination appeared. The focused changed-file type check remains a required CI step.
- From `api/`, `node --import tsx --test --test-isolation=none src/campaign-templates/campaign-template.service.test.ts` matched the baseline at **15 passed, 1 failed**. The provider-omission fixture removes the campaign name before the validator calls `.trim()`.

### Repeating the browser checks

The browser checks used a temporary headless Chrome 158 harness around the bundled picker and builder components. It substituted auth and navigation, blocked network connections, mocked fetch responses and exposed the form setters and request handlers to the test. It controlled handoff timing and intercepted navigation. It did not exercise the deployed Next.js router, real sign-in or a provider integration.

1. Mock `/api/connections/me` for each account combination. Select each catalog starter through the picker and compare the selected Step 1 cards with the intersection of its hierarchy and the connected accounts with selected IDs.
2. For a missing account, check the platform, lost outcome, account management link and up to two alternatives. Open an alternative and verify the new three-key URL. Clear the matching session entry and reload. Verify that only recovery actions are available.
3. Delay account loading, retry a failed fetch and refresh after choosing a platform and editing the campaign name. Remove the selected account. Confirm the name survives and another platform is never added automatically.
4. Intercept both POST routes before preparing a draft. Inspect `platforms`, `providers`, `templateCreativeDrafts` and `execution`. Delay preflight, change the platform, then release the response. Confirm the old result stays hidden and a new preparation is required.

The remaining sections describe the broader integration checklist. They were not signed off as part of Phase 2.

## Template selection and profile personalization

- Sign in with a saved business profile containing name, description, industry and location. Open Create Campaign → Existing Template, confirm matching templates and profile-source indicators, preview a template and select Customize Template.
- Repeat with optional values absent. Missing product, offer, target customer or differentiator values must remain editable placeholders; no claims or offers should be invented.
- Enter campaign-specific product/service, target customer, differentiator, workflow, offer and location override values. Confirm the override takes precedence without overwriting the saved profile and that manual copy edits survive the builder handoff.
- Open an older v1 handoff or a direct legacy template URL and confirm backward compatibility.
- Confirm the full Campaign → Google Ad Group / PMax Asset Group or Meta Ad Set → Ads → Creative requirements hierarchy appears in the builder.

## Targeting suggestions and capability compatibility

- Confirm Google Ad Group, PMax Asset Group and Meta Ad Set each show their own editable audience, location, demographic and placement suggestions.
- Confirm demographic suggestions stay empty until explicitly supplied, location suggestions require saved or campaign-entered locations, and suggestions are clearly labelled as recommendations.
- Prepare and run the read-only compatibility preflight. Test an active account, an inactive account, a missing account, a provider permission failure and a provider status that cannot be verified.
- Confirm unsupported campaign types and objective/bidding combinations are blocked, Meta ad-management permission is required, and no recommended targeting is copied into a live provider payload without advertiser action.
- Run the separate provider validate-only request. Confirm it creates no provider resources and surfaces provider-specific validation failures.

## Creative Studio and Asset Library

- Generate image and copy variations for a template with multiple ads. Check each result retains its Google Ad Group / Meta Ad Set and target ad identity.
- Save generated images to the private Asset Library, select an existing image, attach it to the intended ad and navigate away/back through the builder. Confirm asset assignments and order remain intact.
- Try a development placeholder image and an asset owned by another user; both must be rejected.
- Exercise campaign-aware AI video generation in AI Creative Studio: Google Performance Max produces 16:9, 1:1 and 9:16 video assets; Google Demand Gen Video Responsive produces 16:9, 1:1 and 4:5; Meta Single Video produces one video in the selected supported ratio.
- Confirm each video is a three-frame, website/business-grounded storyboard rendered locally in the browser. It is not generated live-action footage or a remote text-to-video result. Preview the video and verify it saves to the Asset Library as kind VIDEO; if local rendering fails, the storyboard remains reviewable but must not be saved as a video.
- Confirm Google PMax/Demand Gen video files are clearly marked as requiring upload to YouTube before they can be selected as Google YouTube Video Assets. Meta video files must be explicitly uploaded to the selected Meta Ad Account during campaign review. These AI-generation changes must not enable any Meta live-creation gate or publish campaigns.
- Selecting an existing private video for supported Meta Single Video must retain its provider and target ad association.

## Meta Carousel and recovery

- Select Meta Carousel with a Website destination and attach 2–5 image cards from the private Asset Library.
- Reorder cards, edit per-card headlines and destination URLs, remove a card and reattach another. Confirm the order and individual Asset Library IDs are preserved in the submitted configuration.
- Confirm fewer than 2 cards, more than 5 cards in the current workflow, non-image assets, unrelated attached images, invalid IDs and non-HTTPS destinations are blocked.
- Submit validate-only and confirm no Meta resources are created. General Meta live creation must remain blocked outside the existing explicitly enabled Catalog Dynamic Product Ads path.
- In a controlled Meta test account, verify uploaded image hashes are reused on a retry and reconcile partial failures before retrying; do not assume that an upload followed by a failed creative step means no provider asset was created.

## Build and automated checks

From `api`, run `npm run test:campaign-template-backlog`, `npm run typecheck` and `npm run build`.

From `frontend`, run `npm run test:campaign-template-backlog`, `npm run lint` and `npm run build`.

Record the exact runtime versions, test counts and failed commands. A Vercel success badge alone is not evidence that API tests, frontend lint/build, database integration or Meta/Google provider calls passed.


## PRA-25 verification — production playbook catalog

This section covers the versioned industry-playbook system and replaces the older starter-only coverage when verifying PR #20.

### Catalog and recommendation contract

- Confirm the active catalog contains **22 vertical use cases plus exactly one General fallback**. Six legacy generic General starter IDs remain deprecated and resolvable for existing drafts, but must not appear as new recommendations.
- Confirm each active playbook has schema v2, semantic version, lifecycle, sub-industry, supported objective, business fit, strategy/use-avoid criteria, at least two message angles with proof requirements, audience segments/exclusions, provider plan, creative plan, setup requirements and measurement.
- Confirm product category, audience and keyword recommendations remain suggestions. Negative keyword themes are not applied automatically.
- Confirm unknown or mixed businesses receive only the clearly labelled General fallback. A recognized vertical must not receive that fallback alongside its specific playbooks.
- Confirm a saved industry code such as `APPAREL_FASHION` works when the free-text business description is generic. Confirm `SERVICE_AREA`, `STORE_FRONT`, `ONLINE_ONLY`, `HYBRID`, `B2B` and `B2C` filters retain compatible playbooks; unsupported non-empty business-model codes are rejected. A recognised but unsupported category such as Healthcare must show only the General fallback, not unrelated vertical templates.
- Confirm every active Google Search source has 3–15 headlines (maximum 30 characters) and 2–4 descriptions (maximum 90 characters). PMax headline/long-headline/description limits and asset requirements are validated by the catalog hierarchy checks.
- Confirm active provider types and performance goals are checked against the same capability registry used by the builder. Meta concepts marked preview-only must not be included in executable provider lists.

### AI-assisted ranking and fallback

- With `GROQ_API_KEY` unset, the search endpoint must return rules-based recommendations and keep working without an outbound LLM call.
- With a valid Groq key, AI may reorder only IDs already returned by deterministic vertical/objective/provider/business-model filters.
- Verify valid ranking output includes a verbatim evidence quote from advertiser-supplied fields. The server, not the model, supplies fit reasons, required inputs and provenance.
- Verify invented template IDs, duplicate IDs, invalid JSON, empty/unbounded lists and evidence not present in advertiser input are rejected and the result falls back to keyword rules.
- Confirm the AI output cannot change campaign type, objective, budget, bid, audience IDs, locations, account resources, creative claims or provider execution settings.

### UI and handoff

- Template cards show match source, rank, fit rationale, matched advertiser signals, required inputs and provenance.
- Playbook preview shows version/lifecycle, business fit, funnel/action, use/avoid rules, message angles/proof, audience segments, provider limitations, group/asset-group rationale, positive and negative keyword guidance, creative assets, setup requirements and measurement.
- Campaign Builder retains the versioned playbook guidance after selection. Nothing in the guidance panel auto-enables targeting or publishes a campaign.
- A v2 handoff restores its semantic version, sub-industry, supported objective and strategy fields. Older v1 session handoffs and legacy URLs still restore as before. Malformed/incomplete v2 governance metadata is rejected.

### Combined commands

From `api/`:

```sh
npm run test:campaign-template-backlog
npm run typecheck
npm run build
```

From `frontend/`:

```sh
npm run test:campaign-template-backlog
npm run lint
npm run build
```

Record actual runtime versions and command results. Browser checks must additionally verify all verticals and business-model combinations above, AI-key/no-key behavior, v1 session restoration plus the v2 handoff envelope, template preview → builder handoff, refresh persistence, and no unexpected preflight/live provider writes. Run provider validate-only in connected test accounts where credentials and safe test data are available; do not create or publish live campaigns as part of catalog verification.


### Placeholder-to-input mapping

- Every bracket token in an active playbook or generated campaign hierarchy appears in `marketingPlaybook.placeholderInputs`.
- Each mapping identifies an advertiser/profile input and an existing `setupRequirements` entry. Unknown tokens fail catalog initialization/CI.
- Verify at least one value from each family: business/brand name, industry, city/location, service area, product/service or collection, target customer, differentiator/problem, workflow/use case and offer.
- Missing/optional values stay editable. The Builder explains the required input so the advertiser can supply it or edit/remove the related copy. No guessed value may be submitted.

### PRA-25 local verification commands

From `api/`:

```sh
npm ci
npm run test:campaign-template-backlog
npm run check:campaign-template-types
npm run typecheck
npm run build
```

From `frontend/`:

```sh
npm ci
npm run test:campaign-template-backlog
npm run check:campaign-template-types
npx eslint src/app/dashboard/campaigns/template-picker/page.tsx src/features/campaign-template-picker/CampaignTemplateBuilderGuidance.tsx src/features/campaign-template-picker/campaign-template-handoff.ts src/features/campaign-template-picker/campaign-template-personalization.ts
npm run build
```

The focused typecheck gates the owned feature modules and extracted Builder guidance. The existing large Template Finder page remains linted and included in the frontend build; its legacy Material UI overload diagnostics are not used as the isolated template-feature typecheck signal.


## Meta template live-release gates (PRA-26)

The template catalog and Campaign Builder may advertise a Meta template as launch-supported only when its objective, optimization goal, destination and creative format are explicitly covered by both the catalog capability contract and the server-side live-creation allowlist.

The current controlled live slice is:
- Auction buying with a new Single Image creative.
- Website Sales / Offsite Conversions with a verified HTTPS destination and the required Pixel/Dataset conversion setup.
- Website Traffic / Landing Page Views or Link Clicks with a verified HTTPS destination.
- Leads / Lead Generation using an active Instant Form owned by the selected Facebook Page.
- Leads / Offsite Conversions using a verified Website destination only when the account-side conversion setup is available and the server-side allowlist accepts it.

Video, Carousel and all other objective/destination combinations remain preview-only or validation-only until their media upload, creative, placement, provider validation and failure-recovery paths are implemented and verified. Catalog Dynamic Product Ads remain behind their separate environment gate.

Before enabling Meta live creation for external customers, verify all of the following in the deployed Meta app and an authorised test Business:
- `META_GRAPH_API_VERSION` is the canonical setting. `META_ADS_API_VERSION` is a legacy fallback only. OAuth, Page identity, Page-owned Instant Form, Pixel/Custom Conversion lookups and campaign creation now resolve the same configured version through `getMetaGraphApiVersion()`.
- The selected Ad Account is active and the connected user has the required advertiser role/task.
- The selected Facebook Page grants the `ADVERTISE` task and a usable Page Access Token for Page-owned Instant Form creation.
- Login for Business requests the scopes required by the selected workflow. Website campaigns require the relevant ads permissions; Instant Form Leads additionally require `pages_show_list`, `pages_manage_ads` and `pages_read_engagement`.
- Advanced Access/App Review and Business verification are complete wherever Meta requires them for users outside app roles.
- Meta-native validate-only succeeds for each supported objective/destination/creative combination.
- A controlled live create produces Campaign, Ad Set, Ad Creative and Ad resources in `PAUSED` state; resource checkpoints and retry recovery are verified, and no resource is activated automatically.
- The deployment has the correct Meta app configuration and feature flags. Never enable Catalog DPA or broaden the live allowlist solely to make a picker badge green.

Do not treat source-level capability or local preflight success as proof of Meta production access. Meta account eligibility, permissions, app review and provider-side validation are external release gates.
