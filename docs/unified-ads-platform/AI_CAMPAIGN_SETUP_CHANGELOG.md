# AI Campaign Setup — Documentation and Implementation Changelog

Updated 30 November 2026.

## Phase 1 — Contract and initial capability resolver
- Added the minimal intake contract and strict blueprint v1.0.0 JSON Schema.
- Added server-side intake/schema/business validation, provenance enforcement and prompt versioning.
- Added deterministic Google/Meta recommendation resolution against the Campaign Capability Registry.
- Added focused contract and resolver tests.

## Phase 2 — Secure website research foundation
- Added public HTTP(S) URL validation, public IPv4 DNS checks and connection pinning.
- Added bounded, revalidated same-host redirects and request/body/time limits; page and sitemap redirects are checked against robots policy before following.
- Added `robots.txt` policy parsing, capped same-host sitemap discovery and page prioritisation.
- Added metadata, headings, visible-text, same-host link and limited JSON-LD extraction.
- Added server-created evidence records compatible with blueprint v1.0.0.
- Added deterministic tests for URL safety, robots, sitemap, HTML extraction and research outcomes. The combined Phase 1 + Phase 2 focused suite currently passes 24/24 tests.

## PRA-31 — normalized context review integration
- Persist the canonical selected template version in Template Finder handoffs, with a safe fallback for older handoffs.
- Connect the authenticated generation-job lifecycle to the template-based Campaign Builder, including resume, task polling and explicit context refresh.
- Display resolved profile identity, campaign-only brief, template/version, evidence provenance, research limitations, conflicts and advertiser-confirmation hypotheses.
- Ensure strategy hypotheses are built only after blueprint evidence validation; add focused regression tests.
- Keep AI outputs draft-only and separate from manually edited builder fields.

## PRA-30 — worker reliability validation
- Add Mongo-backed atomic-claim contention coverage and verify that one of multiple concurrent claimers receives the lease.
- Bound expired-lease recovery by the configured attempt cap; exhausted crashed tasks fail terminally and mark dependent tasks skipped.
- Verify stale lease protection, shared logo reuse, prerequisite sequencing and concurrent independent Google / Meta branches.

## PRA-32 / PRA-33 — provider draft assets
- Persist one shared, owner-scoped AI logo concept and reuse its asset ID across the Google Ads and Meta Ads branches.
- Persist provider-native copy and generated media as draft Asset Library records with stable generation keys and retry recovery.
- Keep all generated provider outputs draft-only; no provider campaign is published or activated.

## PRA-34 — builder population and manual-edit protection
- Add an explicit import action to load completed/partial generation outputs into the existing Campaign Builder.
- Restore provider-native copy drafts into the existing review and campaign payload path.
- Populate only text fields unchanged from the initial template handoff; preserve advertiser edits and deduplicate generated lines.
- Keep generated media and logo available in the Asset Library for explicit placement/review rather than silently assigning them.

## Current scope boundary
The current implementation stops at website evidence extraction. It does not yet persist jobs, expose AI Campaign Setup endpoints, call a model, generate the blueprint, create a frontend intake/review screen, or create/activate campaigns. These are later roadmap phases. The existing manual Campaign Builder and AI Creative Studio remain separate.

The original user-uploaded application ZIP did not contain the Phase 1 overlay. The Phase 2 delivery includes both Phase 1 and Phase 2 files so the module can be merged into that snapshot.
