# AdSyntra Documentation Hub

This directory contains the active product specifications, architecture references, schemas, and provider reference manuals for **AdSyntra** (`api/` + `frontend/`), plus historical learning references from the earlier `learning_API/` workspace.

## Where to Start (Source of Truth)

| Area | Primary document | Status / role |
|---|---|---|
| **Overall Roadmap & Latest Progress** | [unified-ads-platform/plan.md](./unified-ads-platform/plan.md) | **Live roadmap** (updated through 2 Dec 2026) |
| **Unified Business Onboarding** | [unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md](./unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md) | Product requirements, UX flows, and Explorer access guard decisions (2 Dec 2026) |
| **Provider Account Provisioning** | [unified-ads-platform/unified-provider-account-provisioning-architecture.md](./unified-ads-platform/unified-provider-account-provisioning-architecture.md) | Frozen architecture & state model for Google + Meta account setup (1 Dec 2026) |
| **AI Automated Campaign Setup** | [unified-ads-platform/AI_POWERED_CAMPAIGN_SETUP_ARCHITECTURE.md](./unified-ads-platform/AI_POWERED_CAMPAIGN_SETUP_ARCHITECTURE.md) | Architecture & contracts for AI-02 (`api/src/ai-campaign-setup/`) |
| **Billing Workspace Spec** | [unified-ads-platform/AdSyntra_Billing_Section_Final_Research.docx](./unified-ads-platform/AdSyntra_Billing_Section_Final_Research.docx) | Billing requirements & provider capability specification |
| **Feature Gaps & Backlog** | [unified-ads-platform/ADSyntra_PENDING_FEATURES_AND_IMPLEMENTATION.md](./unified-ads-platform/ADSyntra_PENDING_FEATURES_AND_IMPLEMENTATION.md) | Detailed backlog snapshot through 30 Nov 2026 (see `plan.md` §12–§18 for Dec 2026+ updates) |

## Technical Architecture & Data Model Docs

| Document | Covers |
|---|---|
| [unified-ads-platform/ads-platform-database-erd.md](./unified-ads-platform/ads-platform-database-erd.md) | MongoDB ERD, indexes, and reconciliation with the 11 implemented models in `api/src/models/` |
| [unified-ads-platform/CAMPAIGN_PERSISTENCE.md](./unified-ads-platform/CAMPAIGN_PERSISTENCE.md) | Unified `campaigns` collection (`CampaignModel` with embedded `providers.googleAds` / `providers.metaAds`) and planned `campaign_operations` |
| [unified-ads-platform/CAMPAIGN_CAPABILITY_REGISTRY_IMPLEMENTATION.md](./unified-ads-platform/CAMPAIGN_CAPABILITY_REGISTRY_IMPLEMENTATION.md) | Read-only capability registry (`api/src/campaign-capabilities/`, `/api/campaign-capabilities`) |
| [unified-ads-platform/PROFILE_SETTINGS_IMPLEMENTATION.md](./unified-ads-platform/PROFILE_SETTINGS_IMPLEMENTATION.md) | Clerk identity boundary vs MongoDB `users.preferences` (`/api/user-settings`) |
| [unified-ads-platform/ADSyntra_Campaign_Creation_Google_Meta_Unified_Field_Research.md](./unified-ads-platform/ADSyntra_Campaign_Creation_Google_Meta_Unified_Field_Research.md) | Field-level comparison across Google Ads and Meta Ads campaign builders (20 Nov 2026 baseline) |
| [unified-ads-platform/provider-api-mapping.v26-review.md](./unified-ads-platform/provider-api-mapping.v26-review.md) | Google Ads API v26 / Meta Marketing API v26.0 enum & mapping notes |
| [unified-ads-platform/google_ads_api_campaign_requirements.pdf](./unified-ads-platform/google_ads_api_campaign_requirements.pdf) | Google Ads v24–v26+ campaign types, asset minimums, and atomic mutate workflow |
| [unified-ads-platform/schemas/](./unified-ads-platform/schemas) | JSON Schema & example payloads for AI Campaign Blueprint v1 (`ai-campaign-blueprint.v1.schema.json`) |

## Provider Reference & `learning_API/` Docs

- **Google Ads ([google-ads/](./google-ads)):**
  - [google_ads_campaign_hierarchy_v26.json](./google-ads/google_ads_campaign_hierarchy_v26.json) — Normalized Google Ads v26 campaign type and resource hierarchy catalog.
  - [Google_Ads_Developer_Documentation_v2.pdf](./google-ads/Google_Ads_Developer_Documentation_v2.pdf) — Beginner-to-intermediate Google Ads API guide (v25 conceptual reference).
  - [Google Ads Campaign Management SaaS — Master Project Document.docx](./google-ads/Google%20Ads%20Campaign%20Management%20SaaS%20%E2%80%94%20Master%20Project%20Document.docx), [Google_Ads_Campaign_Management_API_Documentation.docx](./google-ads/Google_Ads_Campaign_Management_API_Documentation.docx), and [Google Ads API with Node.js and TypeScript A Practical REST Guide (1).docx](./google-ads/Google%20Ads%20API%20with%20Node.js%20and%20TypeScript%20A%20Practical%20REST%20Guide%20%281%29.docx) — Consolidated references from the `learning_API/` prototype phase.
- **Meta Ads ([meta-ads/](./meta-ads)):**
  - [Meta_App_Live_Submission_Manual.pdf](./meta-ads/Meta_App_Live_Submission_Manual.pdf) — Checklist for Meta App Review, Business Verification, and switching from Development to Live mode.
  - [Meta_Marketing_API_Master_Learning_Documentation_Updated_2026-10-26.docx](./meta-ads/Meta_Marketing_API_Master_Learning_Documentation_Updated_2026-10-26.docx) — Consolidated `learning_API/` Meta runbook.

## Current Codebase Surface (Verified Against `api/` & `frontend/`)

- **API route prefixes (`api/src/server.ts`):** `/api/connections`, `/api/campaigns`, `/api/campaign-capabilities`, `/api/ads`, `/api/assets`, `/api/auth/google/platform`, `/api/auth`, `/api/auth/meta-assets`, `/api/auth/google-assets`, `/api/ai-creative`, `/api/audiences`, `/api/overview`, `/api/conversions`, `/api/user-settings`, `/api/billing`, `/api/onboarding`.
- **MongoDB collections (`api/src/models/`):** `users`, `provider_connections`, `ad_accounts`, `campaigns`, `assets`, `ai_creative_instructions`, `business_profiles`, `onboarding_runs`, `provider_provisioning_operations`, `google_ads_platform_oauth_credentials`, `provider_oauth_states`.
- **Dashboard routes (`frontend/src/app/dashboard/`):** `/dashboard`, `/dashboard/onboarding`, `/dashboard/provider`, `/dashboard/campaigns`, `/dashboard/ads`, `/dashboard/assets`, `/dashboard/ai-creation`, `/dashboard/audiences`, `/dashboard/conversions`, `/dashboard/billing`, `/dashboard/profile`, `/dashboard/settings`.

## Documentation cleanup and source-retention policy (4 Dec 2026)

- The former `docs/gogole-ads/` folder is corrected to `docs/google-ads/`; the original file blobs are preserved unchanged.
- Older or duplicate onboarding specifications are retained under `docs/archive/` for traceability. The canonical working specification is `unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md`.
- Existing DOCX, PDF, JSON, and historical Markdown source assets are retained in GitHub. Editable working specifications and implementation notes are indexed in Linear; binary reference manuals remain available in their original format here until a deliberate conversion or archival decision is made.
- This cleanup does not delete provider manuals or previously imported Markdown references.
