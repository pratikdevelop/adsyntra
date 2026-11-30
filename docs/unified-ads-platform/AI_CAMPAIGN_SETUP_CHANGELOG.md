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

## Current scope boundary
The current implementation stops at website evidence extraction. It does not yet persist jobs, expose AI Campaign Setup endpoints, call a model, generate the blueprint, create a frontend intake/review screen, or create/activate campaigns. These are later roadmap phases. The existing manual Campaign Builder and AI Creative Studio remain separate.

The original user-uploaded application ZIP did not contain the Phase 1 overlay. The Phase 2 delivery includes both Phase 1 and Phase 2 files so the module can be merged into that snapshot.
