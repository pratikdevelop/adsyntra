# AdSyntra — Unified Business Onboarding & Account Provisioning

**Document type:** Product requirements + technical implementation specification  
**Prepared:** 30 November 2026  
**Last updated:** 2 December 2026  
**Status:** Revised product direction agreed; ready for phased implementation after Phase 0 access checks. This document update does not itself change application code.  
**Repository baseline inspected:** `Adsyntra(1).zip`  
**Target repository location:** `AdSyntra/docs/unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md`

---

## 1. Executive summary

AdSyntra should let a customer describe their business once, connect the Google and/or Meta identity they already use, and manage the advertising assets they are eligible to use from one workspace.

The product must support two equal entry paths:

1. **I'm new to advertising** — a guided experience for a business owner who does not know how Google Ads, Google Business Profile, Meta Business Portfolio, Pages, or Ad Accounts fit together.
2. **I already have advertising accounts** — a quick-connect experience for an experienced advertiser or agency that wants to import existing assets and manage them from AdSyntra.

Both paths converge into the same AdSyntra workspace, campaign tools, AI creative tools, reporting, billing view, and account management.

AdSyntra's long-term value is not simply creating Google and Meta accounts. It is becoming the customer's **unified advertising operating platform**: beginners use it to get started and experienced advertisers use it to manage supported advertising work across providers without repeatedly switching between separate dashboards.

### 1.1 Product promise

> Tell AdSyntra about your business once. Connect Google and/or Meta. AdSyntra discovers existing assets, creates eligible missing assets with your confirmation, and guides you through provider-only setup or verification. Then manage supported campaigns, creatives, audiences, reporting, and performance from one workspace.

Do **not** promise that every customer can automatically create all four assets or complete every provider task inside AdSyntra. The official APIs have eligibility, access, ownership, review, verification, billing, and account-limit restrictions. The product should minimize provider-portal visits, not claim they can always be eliminated.

### 1.2 Customer value by segment

| Customer segment | Main problem | Why they return to AdSyntra |
|---|---|---|
| Beginner / first-time advertiser | Does not know which accounts, assets, settings, or campaigns are needed. | Guided setup, plain-language explanations, business research, AI-assisted campaign planning, creative preparation, and a guided route to launch. |
| Existing advertiser | Already knows provider platforms but works across separate dashboards. | One place to connect existing accounts, import supported campaign data, compare performance, prepare creatives, and manage supported campaign actions. |
| Agency / multi-account operator | Manages multiple businesses and advertiser accounts. | Centralized account selection, cross-account views, campaign operations, reporting, and reusable workflows. Workspace/team/client isolation is a separate future capability and must not be implied as already implemented. |

AdSyntra is **not a replacement for Google Ads or Meta Ads**. Google and Meta remain the systems of record for identity, account eligibility, business verification, billing, policy decisions, and ad delivery. AdSyntra is the layer where the customer should do as much of their routine supported advertising work as possible.

### 1.3 The four assets are not four equivalent accounts

| User-facing name | What it actually represents |
|---|---|
| Google Ads | An advertiser/customer account; it may be under a Google Ads Manager Account (MCC). |
| Google Business Profile | A business location managed under a Google Business Profile account. It is not a new Gmail account. |
| Meta Business Suite | The product interface. The underlying asset container is a Meta Business Portfolio (historically called Business Manager). |
| Meta Ads | An Ad Account that is owned by or shared with a Business Portfolio. |

AdSyntra cannot create a customer's Google login or personal Facebook login. The customer must already have the relevant Google/Facebook identity and authorize AdSyntra.

---

## 2. Product principles and non-goals

### 2.1 Principles

1. **One shared business profile:** collect common business details once and reuse them where the provider accepts them.
2. **Two onboarding paths:** beginner and experienced users must not be forced through the same lengthy flow.
3. **Discover before create:** check existing accounts, locations, Pages, and portfolios before offering creation.
4. **Create only after explicit confirmation:** the user reviews the target asset, parent account, currency, timezone, ownership, and consequences before a create/claim/link operation.
5. **Never fake success:** report the exact state returned by Google or Meta. OAuth success does not mean an ad account or location exists.
6. **Partial success is normal:** one provider can be ready while another needs manual work.
7. **Provider remains source of truth:** AdSyntra stores its business profile, linked asset references, and operation history; provider account status and verification status are refreshed from the provider.
8. **No payment custody:** AdSyntra does not become merchant of record, collect card/bank/UPI credentials, or modify provider payment methods.
9. **Do not require all four assets:** users can start with Google only, Meta only, or both. Google Business Profile is optional and is not suitable for every business (for example, a purely online-only business).
10. **Existing functionality must remain stable:** this onboarding layer must integrate with, not rewrite, the working campaign, AI creative, reporting, provider connection, and billing modules.
11. **AdSyntra should be the routine working surface:** after initial authorization and any mandatory provider-only steps, users should be able to perform supported everyday advertising tasks in AdSyntra instead of returning to Google and Meta for every routine operation.
12. **Provider portal handoffs should be narrow and resumable:** use external portals only for tasks that require provider identity, security, payment, ownership acceptance, business verification, or other provider-controlled actions. Explain the reason, provide a safe official link, preserve the onboarding state, and let the user resume in AdSyntra.
13. **Onboarding mode is a journey choice, not a permanent user type:** a beginner can later use advanced account-management features; an experienced user can later use AI assistance. Do not lock product features based on the initial choice.

### 2.2 Non-goals

- Creating Google or Facebook personal login identities.
- Bypassing Google's or Meta's business, identity, policy, or advertiser verification.
- Guaranteeing Google Ads client-account creation for every new advertiser.
- Guaranteeing that Meta will approve a new Business Portfolio or Ad Account.
- Automatically claiming ownership of a customer's existing third-party assets.
- Storing provider passwords, payment-card numbers, CVV, bank credentials, UPI PINs, or provider login credentials.
- Processing Google/Meta advertising payments.
- Creating campaigns or spending money as a side effect of onboarding. Campaign launch must remain a separate, explicit customer action.

---

## 3. Customer experience

### 3.1 Entry screen: two paths

Present two cards after the user signs in or opens the onboarding area.

#### Path A — I'm new to advertising

Copy suggestion:

> I want to grow my business, but I don't know how to set up Google or Meta advertising. Guide me through the setup.

Flow:

1. Collect the shared business profile.
2. Ask what the customer wants to achieve (sales, enquiries/leads, store visits/local discovery, app installs, awareness). This is a marketing goal, not an account-creation requirement.
3. Explain Google and Meta in plain language and let the customer choose Google, Meta, or both.
4. Obtain OAuth consent separately for each provider.
5. Discover assets the connected identity can already access.
6. Explain which missing assets can be created through the APIs and which require provider-site setup.
7. Show proposed actions and ask for confirmation.
8. Provision eligible assets and save successful results immediately.
9. Show any manual tasks, such as Google Business Profile verification or provider billing setup.
10. Continue to AdSyntra's campaign setup and AI-assisted campaign workflow when the minimum required advertising account is ready.

#### Path B — I already have advertising accounts

Copy suggestion:

> I already advertise on Google or Meta. Connect the accounts I use and bring them into one workspace.

Flow:

1. Allow the customer to connect Google, Meta, or both immediately.
2. Discover their existing advertiser accounts, manager hierarchy, Pages, Business Portfolios, and Ad Accounts where permission allows.
3. Let the customer select which assets to import/link.
4. Request additional access only where the provider supports it and the customer confirms.
5. Save local AdSyntra account mappings and continue to the workspace.
6. Offer business-profile completion later, only where needed for a selected feature.

The experienced path must not force the customer to recreate assets or fill the full business profile before they can connect existing advertising accounts. Ask for missing shared business fields contextually when a later operation needs them.

### 3.2 Progressive onboarding


The customer may:

- connect Google only;
- connect Meta only;
- connect both;
- skip Google Business Profile if their business is not eligible or they do not need local discovery;
- finish required verification later;
- add more accounts later from Provider Settings.

An incomplete optional integration must not block use of a working provider integration.

### 3.3 Why customers should return to AdSyntra

The onboarding flow must create ongoing product value, not merely send a customer to Google or Meta and ask them to come back.

**For beginners, AdSyntra should:**

- explain provider concepts without assuming prior advertising knowledge;
- collect business context once and reuse it in supported workflows;
- recommend suitable channels and campaign directions without pretending recommendations are guaranteed results;
- help prepare campaign settings, audiences, copy, and creative assets;
- show a reviewable campaign draft and require explicit approval before publishing;
- explain any provider-only task and resume from the same point when the user returns.

**For experienced advertisers and agencies, AdSyntra should:**

- connect existing Google and Meta identities and discover accessible accounts;
- let users choose the advertiser accounts they want to manage;
- import and present supported existing campaign and performance data;
- provide a unified dashboard and cross-platform reporting where comparable data is available;
- support campaign create/edit/pause/resume and other actions only where the provider API and granted permissions allow them;
- provide AI creative assistance, asset workflows, audience tools, conversion visibility, and spending/billing alerts where supported.

The product must not claim that every Google or Meta feature is available in AdSyntra. Show provider-native limitations and link to the official portal when an action is not supported or requires provider control.

### 3.4 Switching between beginner and experienced workflows

The initial selection (`beginner` or `existing_accounts`) describes the onboarding run, not the user's permanent account type or entitlement.

- A beginner may later connect another provider, import existing accounts, or use advanced campaign controls.
- An experienced advertiser may later use business research, AI campaign recommendations, or guided setup for a new client/business.
- Users can add or remove provider connections and select additional advertiser accounts later from Provider Settings.
- Do not recreate a BusinessProfile, OAuth connection, or already-linked asset when a user changes their preferred onboarding route.
- Preserve onboarding history and asset relationships when the user switches paths.

### 3.5 Estimated onboarding coverage and provider handoffs

The following percentages are **initial product-planning estimates discussed for AdSyntra**, not measured implementation coverage, API guarantees, or provider commitments. They describe the approximate share of a typical onboarding workflow that we aim to complete inside AdSyntra when the customer has a supported account situation and grants the required permissions. They are not estimates of campaign performance or a guarantee that a provider will approve an account.

| Customer journey | Target workflow handled in AdSyntra | Expected provider-side / manual portion |
|---|---:|---:|
| Existing advertiser with accessible Google and/or Meta accounts | 85–90% | 10–15% |
| Agency/operator with accessible client accounts and required permissions | 85–90% | 10–15% |
| Beginner / first-time advertiser | 65–80% | 20–35% |

**Indicative asset-level planning estimates:**

| Asset workflow | Target workflow handled in AdSyntra | Common provider-side steps |
|---|---:|---|
| Google Ads | 60–90% | Initial account creation when API creation is unavailable, manager invitation acceptance, identity/policy checks, payment setup, security challenges. |
| Google Business Profile | 65–80% | Account prerequisites, business eligibility decisions, postcard/phone/email/video/live verification, ownership disputes or provider review. |
| Meta Business Portfolio | 75–90% | Facebook login/security, Page prerequisite, role/ownership resolution, app permission approval and Meta business verification/review. |
| Meta Ad Account | 75–90% | Business Admin access, payment setup, provider checks, access/ownership acceptance, API creation limit or account restrictions. |

Do not average the asset-level ranges to calculate a customer-level percentage. The workflows have different step counts and prerequisites. A customer who already has all assets and permissions may complete almost the entire routine onboarding in AdSyntra. A first-time advertiser who needs manual account creation, business verification, or payment setup may require more provider-side work than the range suggests.

**What counts as AdSyntra-handled work:** business intake, connection initiation, permission checking, asset discovery, duplicate detection, selection/review, eligible API creation or linking, progress tracking, saving returned IDs, campaign preparation, supported account management, and showing supported reports.

**What counts as provider-side work:** Google/Facebook sign-in and security challenges, provider-required identity or business verification, manual initial account creation when APIs do not permit it, accepting invitations where the customer must act in the provider context, provider payment-method setup, and decisions/reviews that only Google or Meta can make.

These ranges must not be displayed to customers as a guarantee. After launch, measure actual completion and handoff rates by provider, account state, customer segment, and onboarding step. Update the estimates from observed product telemetry.

---

## 4. Unified business intake form

The form should collect common details, not fields that are only required by one provider.

### 4.1 Shared fields

| Field | Required | Validation / notes |
|---|---:|---|
| `businessName` | Yes | Public/display business name; trim whitespace; 2–120 characters. |
| `legalBusinessName` | No | Collect only when the user has a registered legal name and a provider operation requires it. Do not substitute display name for legal name silently. |
| `industry` | Yes | Controlled list plus `other`; map to provider-specific categories separately. |
| `websiteUrl` | Conditional / recommended | Normalize to HTTPS; required only for operations that need it or when GBP API access/application needs it. |
| `countryCode` | Yes | ISO 3166-1 alpha-2. |
| `businessType` | Yes | `storefront`, `service_area`, `hybrid`, `online_only`. |
| `address` | Conditional | Required for storefront/hybrid; service area uses service-area details; do not request a public street address for online-only businesses. |
| `phone` | Recommended | E.164 format if possible; do not claim verification from formatting alone. |
| `businessEmail` | Yes | Contact email, not automatically treated as a verified provider identity. |
| `timezone` | Yes | IANA timezone, e.g. `Asia/Kolkata`. Let the user confirm the suggested value. |
| `currency` | Yes for ad-account creation | ISO 4217 code, e.g. `INR`. Explain that provider ad-account currency is generally a creation-time decision and can be difficult/impossible to change. |
| `targetMarkets` | Optional | Countries/regions where the business sells or serves. Useful for future campaign suggestions; not a substitute for provider targeting configuration. |

### 4.2 Address object

```ts
interface BusinessAddress {
  addressLine1?: string;
  addressLine2?: string;
  locality?: string;
  administrativeArea?: string;
  postalCode?: string;
  countryCode: string;
}
```

For a `service_area` business, ask for service regions rather than assuming a customer-facing storefront. For `online_only`, omit public business address and mark Google Business Profile as not applicable unless the user later qualifies under Google's rules.

### 4.3 Contextual provider-specific fields

Do not ask every customer for every field at the start.

| Field | Ask only when |
|---|---|
| Google Business Profile primary category | Creating or completing a GBP location. |
| Google Business Profile service areas / storefront visibility | GBP business type requires it. |
| Google Ads Manager Account ID | Creating a client account under an existing eligible manager. |
| Facebook primary Page | Creating a Meta Business Portfolio or associating Pages. |
| Meta Business vertical | Creating a Business Portfolio. |
| Meta Ad Account timezone ID | Creating a Meta Ad Account. Derive from confirmed IANA timezone via a maintained mapping, not hard-coded guesswork. |
| Meta end advertiser / media agency / partner values | Creating a Meta Ad Account; ask only when not safely derivable from confirmed business context and provider documentation. |
| Tax/legal/business verification information | Only when the provider requests it. Do not collect identity/business documents pre-emptively. |

### 4.4 Currency/timezone confirmation

Before any irreversible account creation, show a review screen:

- Currency: `INR` (cannot be assumed to be changeable later).
- Timezone: `Asia/Kolkata` (confirm reporting and account scheduling behavior).
- Country: `IN`.

Never infer and submit these fields without user confirmation. Do not automatically convert Google/Meta ad account currencies or treat different account currencies as one total.

---

## 5. Provider capability and manual-task matrix

The UI and API must distinguish `API_SUPPORTED`, `USER_ACTION_REQUIRED`, `PROVIDER_REVIEW_REQUIRED`, `NOT_SUPPORTED`, and `NOT_APPLICABLE`.

### 5.1 Google Business Profile

**Can be automated through approved Google Business Profile APIs:**

- list Business Profile accounts accessible to the authorized Google identity;
- list locations under an accessible account;
- create supported account types under a parent account (the API does not create Personal or Organization account types);
- create a location under an accessible account;
- update supported location fields such as name, category, address, phone, website, and hours;
- retrieve current location/Voice of Merchant state;
- fetch eligible verification methods;
- initiate supported verification;
- complete PIN-based verification when Google provides a code flow and the merchant enters the code;
- detect auto-verification when offered.

**Customer/provider action may still be required:**

- customer must authorize a Google identity that has access to the relevant Business Profile account;
- customer must confirm the correct account and location before creation;
- Google decides verification methods and may require postcard, phone, email, video, live evidence, or another flow;
- customer must perform any physical/video/document action requested by Google;
- some verification experiences may need to be completed in Google's UI rather than fully inside AdSyntra;
- online-only businesses generally are not eligible for a Business Profile; service-area businesses can be eligible if they meet Google's rules.

**AdSyntra platform prerequisite:** Google requires the API project to be approved for Business Profile API access. Current published prerequisites include managing a verified and active GBP for 60+ days and having a website representing the business listed on the profile. This is an AdSyntra project-level prerequisite, not an end-customer form field. Verify AdSyntra's own approval status before implementing production API calls.

**OAuth scope:**

```text
https://www.googleapis.com/auth/business.manage
```

**Official API operations to study/use:**

- Account Management API: `accounts.list`, `accounts.create` (supported account types only).
- Business Information API: `accounts.locations.list`, `accounts.locations.create`, `locations.patch`.
- Verification API: `locations.getVoiceOfMerchantState`, `locations.fetchVerificationOptions`, `locations.verify`, `locations.verifications.list`, `locations.verifications.complete`.

The current Google verification flow is provider-controlled. `AUTO` can verify immediately when offered; otherwise a merchant may need to complete a physical or code-based step. Never promise that every method can be completed inside AdSyntra.

### 5.2 Google Ads

**Can be automated:**

- discover customers directly accessible to the authorized Google identity using `customers:listAccessibleCustomers`;
- expand manager account client hierarchies using Google Ads reporting resources;
- retrieve account descriptive name, status, currency, timezone, and manager/client relationship where the API returns them;
- create a client account under an eligible Manager Account using `CustomerService.CreateCustomerClient`;
- invite an existing client account to link to a manager using `CustomerClientLinkService`;
- manage campaigns, ads, budgets, and reporting under the granted permissions and API policy access.

**Important restrictions:**

- A new client account is created under a Manager Account; AdSyntra cannot create a personal Google login or a standalone advertiser identity from nothing.
- Google's account-creation guide currently states that API client-account creation is available only to advertisers with more than USD 1,000 historical spend and good standing with Google Ads policies. An entirely new advertiser may need to create the initial Ads account manually at Google Ads.
- Existing manager linking uses a handshake: the manager creates a `PENDING` invitation; the client account must accept it from the client account context to become `ACTIVE`. If AdSyntra does not hold valid authority for both contexts, the customer must accept in Google Ads.
- Google Ads API access level and permissible-use approval are assigned to the Google Cloud project. Developer tokens were sunset on 9 September 2026; validate the project's actual access level and operation permissions before launch. Under the currently confirmed Explorer access, `CreateCustomerClient` and manager-link services are restricted.
- Account currency and timezone are creation-time configuration choices; require explicit confirmation.

**OAuth scope:**

```text
https://www.googleapis.com/auth/adwords
```

Keep any other existing Google scopes only if the current product uses the API they authorize. The inspected repository currently requests the Google Ads scope plus the Google Content scope. Do not remove the Content scope without auditing its consumers.

**Relevant API operations:**

- `customers:listAccessibleCustomers`;
- `GoogleAdsService.Search` / `SearchStream` to inspect `customer_client` hierarchy;
- `CustomerService.CreateCustomerClient` to create eligible clients;
- `CustomerClientLinkService` and `CustomerManagerLinkService` for the manager-link invitation/acceptance flow.

**Customer manual tasks:**

- create/complete the initial Google Ads account manually if API client creation is unavailable;
- accept an existing manager-link invitation where AdSyntra cannot perform the client-side acceptance;
- complete advertiser identity verification, tax/business checks, policy verification, or other checks when Google requires them;
- add and manage provider payment methods inside Google Ads. AdSyntra does not collect or store the card details.

### 5.3 Meta Business Portfolio (Business Manager)

**Can be automated, after Meta app/user prerequisites are met:**

- discover accessible Business Portfolios through `/me/businesses`;
- discover Pages available to the authorized user through the appropriate Pages endpoint;
- read Business Portfolio information and available asset relationships;
- create a Business Portfolio through the documented Business API when the customer has a valid primary Facebook Page, the user/app have the required access, and the use case is approved;
- associate or update a primary Page where supported and authorized;
- read provider-returned verification state when the field/permission is available.

**Required prerequisites/limitations:**

- the user needs a Facebook identity and must authorize AdSyntra;
- Meta's Business Manager setup documentation requires at least one Page, an admin, a business name, and a valid email;
- creation requires the user's app-scoped ID, access token, Page ID, vertical, and other documented fields;
- the selected primary Page must represent the business and the user must have the necessary control;
- Meta App Review and the correct Marketing API access level/permissions are AdSyntra responsibilities;
- a Business Portfolio can be pending/restricted or require verification; AdSyntra cannot approve it.

**Meta permissions to configure/request (only what each implemented operation actually needs):**

- `business_management` — business/portfolio management and relevant asset discovery;
- `ads_management` — ad account and advertising operations;
- `pages_show_list` — discover Pages available to the user;
- `pages_read_engagement` — read relevant Page information when the feature needs it;
- `instagram_basic` — only if Instagram account discovery/selection is part of the product flow and current endpoint requirements call for it;
- `ads_read` — only for a read-only reporting integration if required independently by the chosen endpoints. Do not request every permission by default.

The current repository uses a Meta Login for Business `loginConfigId`; the permission set is configured in the Meta Login configuration/App Dashboard. Do not assume adding a `scope` query parameter to the existing URL is sufficient. Update the correct Login for Business configuration, submit app review, and test the exact returned granted permissions.

### 5.4 Meta Ad Account

**Can be automated, subject to account/Business eligibility:**

- discover existing Ad Accounts accessible to the user/business;
- list Business-owned accounts and pending ownership/access relationships;
- create a new Ad Account under a Business Portfolio when the user is a Business Admin and the Business/Page setup is valid;
- assign appropriate business users/tasks where the API and permissions allow;
- connect the returned `act_{id}` account into AdSyntra's existing `AdAccount` model.

**Important restrictions:**

- Meta's documentation says a Business Admin is required to create new Ad Accounts.
- The Business and Page setup must be valid; incomplete Ad Accounts or Pages unpublished by Meta can prevent creation.
- API creation is limited to five Ad Accounts; additional accounts must be created manually.
- Required values include account name, currency, timezone ID, end advertiser, media agency, and partner. Resolve these fields correctly from customer confirmation and official enum/ID rules. Do not blindly send placeholder IDs.
- An existing Ad Account may be owned by another Business. Do not automatically claim it. Prefer a user-confirmed access request where appropriate; claiming/ownership transfer is a different, potentially consequential action and may require approval by the current account admin.

**Customer manual tasks:**

- select or create the Facebook Page required by the Business;
- obtain Business Admin role or request access from the current owner;
- accept pending asset ownership/access requests when the user is the owner/admin;
- complete Meta Business Verification, identity, security, policy, or advertiser checks when Meta requires them;
- add/manage payment methods in Meta's official billing UI. AdSyntra never stores card details.

---

## 6. OAuth and permission design

### 6.1 Google OAuth

The same Google identity can authorize more than one Google API scope. For the unified flow, the desired scopes are:

```ts
const GOOGLE_ONBOARDING_SCOPES = [
  "https://www.googleapis.com/auth/adwords",
  "https://www.googleapis.com/auth/business.manage",
  // Preserve this only if current Google Content API features still use it:
  "https://www.googleapis.com/auth/content",
];
```

Implementation requirements:

- use offline access and preserve an existing refresh token if Google omits a new one;
- use incremental authorization where possible so users can add GBP access without accidentally losing existing Ads access;
- store the granted scope list after callback;
- show a missing-scope recovery action that requests only the missing permission;
- use `prompt=select_account` when the user explicitly chooses to switch Google identity;
- do not silently overwrite a working Google identity during reconnect;
- keep Google Ads developer/API access configuration server-side and validate its current project access level.

Do not add `openid`, `email`, or `profile` unless AdSyntra actually uses the Google identity claims for a specific purpose. Clerk remains the AdSyntra authentication identity.

### 6.2 Meta Login for Business

Configure the existing Login for Business flow with the minimal required permissions for the requested feature set. Record the permissions actually granted by Meta, not merely the permissions requested in the App Dashboard.

Implementation requirements:

- use signed, one-time OAuth `state` tied to Clerk `userId`, provider, requested capability set, and onboarding run ID;
- persist pending OAuth transactions in MongoDB or Redis with TTL; the inspected source uses an in-memory `Map`, which is not safe across restarts or multiple API instances;
- exchange the code server-side and keep app secret server-side;
- store only encrypted access token/refresh-like credential material as supported by the provider;
- check token validity and granted permissions before each high-risk provisioning operation;
- distinguish user denial, missing permission, app-review restriction, expired token, and business-role errors.

### 6.3 One identity per platform versus multiple identities

The inspected repository currently behaves as one Google identity and one Meta identity per AdSyntra user. It already stores `providerUserId`, but the actual `ProviderConnection` schema also defines a unique index on `{ userId, provider }`. The connection helper retrieves a single provider connection and expects at most one.

For the first onboarding release, it is acceptable to support one Google identity and one Meta identity per AdSyntra user, each with access to multiple advertiser accounts. If the product requires users to connect several Gmail identities or several Facebook identities at once, implement a dedicated migration first:

1. audit existing MongoDB indexes and records;
2. remove/replace the legacy `{ userId, provider }` unique index only after deduplicating/migrating existing records;
3. enforce uniqueness on `{ userId, provider, providerUserId }` once provider identity is reliably captured;
4. change connection utilities and token refresh to take `connectionId`/identity, not only `provider`;
5. update the UI to select the OAuth identity before selecting an advertiser account;
6. update account ownership checks to follow the exact `connectionId`.

Do not add a second unique index and assume multiple identities work. The legacy index will still block them.

---

## 7. Repository fit: current AdSyntra audit

The following observations are from the inspected `Adsyntra(1).zip` snapshot. Re-check the active working tree before implementation because it may contain changes newer than the ZIP.

### 7.1 Existing stack

- Frontend: Next.js 16, React 19, TypeScript, Clerk, Material UI, Tailwind CSS.
- API: Express 5, TypeScript, Clerk Express middleware, Mongoose/MongoDB.
- User authentication: Clerk.
- OAuth access/refresh tokens: encrypted with AES-256-GCM and excluded from ordinary credential queries/JSON serialization.

### 7.2 Relevant existing paths

```text
AdSyntra/
├── frontend/src/app/dashboard/provider/page.tsx
├── frontend/src/app/dashboard/campaigns/
├── frontend/src/app/dashboard/ai-creation/
├── frontend/src/app/dashboard/billing/
├── api/src/config/google.ts
├── api/src/config/meta.ts
├── api/src/models/user.model.ts
├── api/src/models/provider-connection.model.ts
├── api/src/models/ad-account.model.ts
├── api/src/utils/connection-storage.utils.ts
├── api/src/utils/provider-token.utils.ts
├── api/src/routes/provider-auth.routes.ts
├── api/src/routes/connection.router.ts
└── api/src/server.ts
```

### 7.3 What already exists

- Clerk authentication and user records.
- Google Ads OAuth and account discovery, including Manager Account hierarchy expansion.
- Meta Login for Business configuration and Meta Ad Account discovery.
- AES-256-GCM token encryption.
- `ProviderConnection` and `AdAccount` records.
- Provider Settings page for connecting/reconnecting and selecting accounts.
- Campaign management, AI creative, audiences, conversions, reporting, and billing modules.

### 7.4 Gaps to address

- No shared `BusinessProfile` model/form was found in the inspected ZIP.
- No `OnboardingRun`/step orchestration model was found.
- No first-class `BusinessAsset` record for Google Business Profile locations, Meta Business Portfolios, or Facebook Pages was found.
- Existing `ProviderConnection` provider enum is `googleAds | metaAds`; existing `AdAccount` provider enum is also `googleAds | metaAds`. Do not store GBP locations or Meta Business Portfolios as if they were advertising accounts.
- Google OAuth currently requests the Ads scope plus `https://www.googleapis.com/auth/content`; it does not request `business.manage` in the inspected code.
- Meta OAuth uses a Login for Business `loginConfigId`; permissions must be checked/configured in Meta's Login configuration.
- Pending OAuth state is stored in a process-local `Map`. It must be persisted before production multi-instance orchestration.
- The provider connection model has both a provider-identity partial unique index and a legacy `{ userId, provider }` unique index. This means multiple identities for the same provider are not actually supported in this snapshot, notwithstanding the `providerUserId` field/comment.
- `getUserConnection`/connection helpers are designed around one connection per provider.

### 7.5 Integration rule

Keep `AdAccount` as the canonical local record for Google Ads and Meta Ad Accounts so existing campaign code continues to work. Add a separate generic business-asset model for GBP accounts/locations, Meta Business Portfolios, and Facebook Pages. Link each asset to the owner Clerk user, relevant OAuth connection, and shared BusinessProfile.

Do not change current campaign request contracts or billing account IDs as part of onboarding Phase 1.

---

## 8. Recommended backend architecture

### 8.1 New module boundaries

```text
api/src/
├── models/
│   ├── business-profile.model.ts
│   ├── onboarding-run.model.ts
│   ├── onboarding-step.model.ts       # optional embedded or separate collection
│   └── business-asset.model.ts
├── services/onboarding/
│   ├── onboarding-orchestrator.service.ts
│   ├── business-profile.service.ts
│   ├── asset-discovery.service.ts
│   ├── provisioning-eligibility.service.ts
│   ├── provisioning-execution.service.ts
│   ├── onboarding-reconciliation.service.ts
│   └── onboarding-status.service.ts
├── googleBusinessProfile/services/
│   ├── account-discovery.service.ts
│   ├── location.service.ts
│   └── verification.service.ts
├── googleadsAPI/services/
│   └── account-provisioning.service.ts
├── metaadsAPI/services/
│   ├── business-portfolio.service.ts
│   └── ad-account-provisioning.service.ts
└── routes/
    └── onboarding.routes.ts
```

Follow the existing codebase's TypeScript/ESM conventions and current service naming. Do not introduce a new library if the existing stack can perform the work.

### 8.2 Data models

#### `BusinessProfile`

One record per AdSyntra business/workspace. Initially, if the product has no workspace/team model, use the authenticated Clerk user as owner and make the schema ready for a future `workspaceId`.

```ts
interface BusinessProfile {
  ownerUserId: string; // derived from Clerk auth, never accepted as authority from request body
  workspaceId?: string;
  businessName: string;
  legalBusinessName?: string;
  industry: string;
  websiteUrl?: string;
  countryCode: string;
  businessType: "storefront" | "service_area" | "hybrid" | "online_only";
  address?: BusinessAddress;
  phone?: string;
  businessEmail: string;
  timezone: string; // IANA
  currency: string; // ISO 4217
  targetMarkets?: string[];
  status: "draft" | "complete";
  createdAt: Date;
  updatedAt: Date;
}
```

#### `OnboardingRun`

Tracks one onboarding attempt and its provider-level progress.

```ts
type OnboardingRunStatus =
  | "draft"
  | "awaiting_connections"
  | "discovering"
  | "awaiting_asset_decisions"
  | "provisioning"
  | "requires_user_action"
  | "partially_completed"
  | "completed"
  | "blocked"
  | "failed";

interface OnboardingRun {
  ownerUserId: string;
  businessProfileId: Types.ObjectId;
  mode: "beginner" | "existing_accounts";
  selectedProviders: Array<"google" | "meta">;
  status: OnboardingRunStatus;
  idempotencyKey: string;
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

#### `OnboardingStep`

Use either a subdocument array under `OnboardingRun` for the initial version or a separate collection if individual step querying/worker leasing is required.

```ts
interface OnboardingStep {
  runId: Types.ObjectId;
  ownerUserId: string;
  provider: "googleAds" | "googleBusinessProfile" | "metaBusiness" | "metaAds";
  operation: string;
  assetType: string;
  status:
    | "pending"
    | "running"
    | "succeeded"
    | "waiting_for_user"
    | "waiting_for_provider"
    | "not_applicable"
    | "failed"
    | "unknown_needs_reconciliation";
  externalResourceId?: string;
  idempotencyKey: string;
  attemptCount: number;
  safeErrorCode?: string;
  safeErrorMessage?: string;
  startedAt?: Date;
  completedAt?: Date;
}
```

#### `BusinessAsset`

Tracks non-ad-account assets and relationships. For Google Ads and Meta Ad Accounts, keep using the existing `AdAccount` model and create a link/reference from onboarding to its `_id`.

```ts
interface BusinessAsset {
  ownerUserId: string;
  businessProfileId: Types.ObjectId;
  connectionId: Types.ObjectId;
  provider: "googleBusinessProfile" | "metaBusiness" | "metaPage";
  assetType: "business_profile_account" | "business_location" | "business_portfolio" | "facebook_page";
  externalId: string;
  parentExternalId?: string;
  displayName: string;
  relationship: "owned" | "shared" | "access_requested" | "managed_by_agency";
  status:
    | "discovered"
    | "linked"
    | "pending_verification"
    | "pending_approval"
    | "active"
    | "restricted"
    | "not_applicable"
    | "error";
  providerStatus?: string;
  providerData?: Record<string, unknown>; // allow-list fields only; never tokens
  lastSyncedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

**Indexes:**

- `BusinessProfile`: unique owner/workspace key (depending on workspace rollout).
- `OnboardingRun`: `{ ownerUserId: 1, createdAt: -1 }`; unique `{ ownerUserId: 1, idempotencyKey: 1 }`.
- `OnboardingStep`: unique `{ ownerUserId: 1, idempotencyKey: 1 }`; index `{ runId: 1, status: 1 }`.
- `BusinessAsset`: unique `{ ownerUserId: 1, provider: 1, assetType: 1, externalId: 1 }`; index `{ businessProfileId: 1, provider: 1 }`.

Never rely on a provider-supplied display name as a unique key. External IDs and ownership scope are the identity.

### 8.3 API route proposal

Mount a new authenticated router in `api/src/server.ts`:

```ts
app.use("/api/onboarding", onboardingRouter);
```

Suggested endpoints:

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/onboarding` | Return current user's onboarding summary. |
| `GET` | `/api/onboarding/business-profile` | Get saved shared business profile. |
| `PUT` | `/api/onboarding/business-profile` | Create/update the profile. |
| `POST` | `/api/onboarding/runs` | Create or resume a run with `mode` and selected providers. |
| `GET` | `/api/onboarding/runs/:runId` | Return step status and next actions. |
| `POST` | `/api/onboarding/runs/:runId/discover` | Discover existing assets for connected providers. |
| `POST` | `/api/onboarding/runs/:runId/decisions` | Save user-approved `link`, `request_access`, or `create` decisions. |
| `POST` | `/api/onboarding/runs/:runId/provision` | Execute eligible approved actions. |
| `POST` | `/api/onboarding/runs/:runId/retry` | Retry eligible failed steps after reconciliation. |
| `GET` | `/api/onboarding/assets` | List business assets and existing AdAccounts linked to the business. |
| `POST` | `/api/onboarding/assets/:assetId/refresh` | Refresh provider state. |
| `POST` | `/api/onboarding/locations/:assetId/verification/start` | Start a Google verification method selected by the merchant. |
| `POST` | `/api/onboarding/locations/:assetId/verification/complete` | Submit a PIN the merchant entered, when supported. |

OAuth remains under existing `/api/auth/google` and `/api/auth/meta` routes; extend them to accept a signed onboarding context or run ID. Do not create duplicate OAuth endpoints unless the current route architecture requires a clean service boundary.

All endpoints must derive `ownerUserId` from Clerk's authenticated request context. Never trust a request-body user ID.

### 8.4 Discovery response contract

Return normalized results with provider-native IDs intact:

```ts
interface DiscoveredAsset {
  provider: string;
  assetType: string;
  externalId: string;
  parentExternalId?: string;
  displayName: string;
  currency?: string;
  timezone?: string;
  ownership?: string;
  providerStatus?: string;
  recommendedAction: "use_existing" | "request_access" | "create_if_eligible" | "manual_setup" | "not_applicable";
  eligibility: "eligible" | "ineligible" | "unknown";
  reasons: string[];
}
```

Do not return access tokens, app secrets, refresh tokens, raw provider error payloads containing sensitive data, or unrestricted raw provider objects to the browser.

---

## 9. Provisioning orchestration

### 9.1 High-level flow

```mermaid
flowchart TD
  A[User chooses Beginner or Existing Accounts] --> B[Save shared BusinessProfile]
  B --> C[Connect Google and/or Meta]
  C --> D[Discover existing assets]
  D --> E[Normalize and check eligibility]
  E --> F[Show existing assets and missing assets]
  F --> G[User confirms create/link/access decisions]
  G --> H[Execute one provider step at a time]
  H --> I[Persist each successful external ID]
  I --> J{Manual task or provider approval?}
  J -->|Yes| K[Mark waiting_for_user/provider]
  J -->|No| L[Continue next step]
  K --> M[Refresh status after user action]
  M --> L
  L --> N[Unified AdSyntra workspace]
```

### 9.2 Discovery must happen before provisioning

For each provider:

1. Validate connection status and granted scopes.
2. Check that the user is allowed to read the intended account/business.
3. Retrieve existing assets.
4. Normalize provider IDs.
5. Deduplicate using provider + asset type + external ID + owner scope.
6. Determine whether the asset is owned, shared, managed by an agency, or not accessible.
7. Run eligibility checks.
8. Present recommended action; never call create automatically during discovery.

### 9.3 Provisioning sequence

The sequence is not rigidly all-or-nothing. It should be based on available parent assets.

**Google side:**

- Connect Google identity with `adwords` and (if GBP selected) `business.manage`.
- Discover directly accessible Ads customers and expand MCC hierarchy.
- Discover GBP accounts and locations.
- Let customer select existing assets.
- If creating a GBP location: validate eligibility, choose account, create with request ID, then run verification-state workflow.
- If creating a Google Ads client: validate eligible MCC, API access, historical spend/policy eligibility; confirm currency/timezone; call `CreateCustomerClient`; persist returned customer ID immediately.
- If linking an existing Google Ads account to a manager: create manager invitation and track `PENDING`; accept only with a valid client context or guide the customer to accept.

**Meta side:**

- Connect Meta via configured Login for Business.
- Verify granted `business_management` and required Ads/Page permissions.
- Discover `/me/businesses`, relevant Pages, and accessible Ad Accounts.
- Let customer choose existing Business Portfolio/Page/Ad Account.
- If creating a Business Portfolio: require selected primary Page and user confirmation; call documented Business creation endpoint; persist returned Business ID.
- Discover owned/shared/pending Ad Accounts under that Business.
- If creating an Ad Account: validate Business Admin, Page/business status, remaining API creation capacity, currency/timezone, and required advertiser/agency/partner fields; call the documented endpoint; persist the returned `act_{id}` immediately.
- For an external account owned elsewhere, prefer a provider-supported access request. Do not auto-claim ownership.

### 9.4 Idempotency and unknown outcomes

External create APIs may succeed while AdSyntra times out before receiving the response. Do not blindly retry and create duplicates.

For every create step:

- create a deterministic idempotency key from `runId + provider + assetType + normalizedBusinessIntent`;
- persist `running` before the external call;
- use provider request deduplication fields where available (GBP location create supports `requestId`);
- persist response IDs immediately;
- if timeout occurs after request submission, mark `unknown_needs_reconciliation`;
- re-query the provider by external ID or a carefully reviewed matching candidate before retrying;
- if no reliable match can be established, stop and ask for review instead of guessing.

Do not use only business name/address fuzzy match as proof that two assets are the same. Present possible duplicates for user confirmation.

### 9.5 Partial success

One provider's failure must not roll back a successful asset from another provider.

Example:

- Google Ads: active.
- GBP: waiting for verification.
- Meta Business Portfolio: linked.
- Meta Ad Account: blocked by Business Admin permission.

Overall run status: `partially_completed` or `requires_user_action`, not `failed`.

Each provider step must have its own result, safe error code, next action, and retry eligibility.

---

## 10. Manual tasks and customer-facing explanations

Use plain language and direct next actions. Never show only a raw provider API error.

| State | Customer-facing message | Action |
|---|---|---|
| Google Ads account not present and API create unavailable | “Google needs you to create your first Ads account. Open Google Ads, finish the initial setup, then return and refresh.” | Open Google Ads; refresh discovery. |
| Google Ads manager invite pending | “Your Manager Account invitation is waiting for acceptance.” | Accept from the client account or wait for acceptance. |
| GBP verification pending | “Your business location is created, but Google still needs to verify it.” | Show eligible method; guide PIN/video/manual task. |
| GBP not eligible | “This business type does not currently qualify for a Google Business Profile.” | Mark not applicable; do not keep prompting. |
| Meta Page missing | “Meta requires a Facebook Page to set up this Business Portfolio.” | Create/select a Page; return to AdSyntra. |
| Meta Business Admin missing | “You need Business Admin access to create this Ad Account.” | Request access from an existing admin. |
| Meta app permission missing | “AdSyntra needs additional Meta permission to manage this asset.” | Reauthorize after the app permission is approved. |
| Meta account creation limit reached | “Meta's API account-creation limit has been reached. Create another account in Meta, then reconnect it.” | Open Meta; refresh discovery. |
| Payment method missing | “Your advertising account exists, but the provider still needs a payment method before ads can run.” | Open official provider billing page. |
| Provider review pending | “The provider is reviewing this business or asset. AdSyntra cannot speed up or bypass that review.” | Wait and refresh status. |

Manual tasks should be stored as step states so the customer can leave and return without losing progress.

---

## 11. Security, privacy, and compliance

1. Clerk remains the identity authority. Use `getAuth(req)` (or the current project equivalent) and derive the owner ID server-side.
2. Reuse the existing AES-256-GCM token envelope and `select: false` credential behavior.
3. Never put provider tokens or app secrets in frontend state, business profile documents, `BusinessAsset`, onboarding logs, URL parameters, or API error messages.
4. Store only the minimum business and provider metadata needed for the product.
5. Encrypt sensitive provider credentials at rest. Consider field-level encryption for sensitive business verification data if such data is ever stored; prefer not to collect the documents at all.
6. Persist OAuth state with a single-use nonce, provider, intended scope/capability, Clerk user ID, redirect target, creation time, and expiration. Use TTL cleanup and validate callback state.
7. Enforce owner/workspace authorization for every read, update, asset selection, verification action, retry, and download.
8. Validate all provider IDs against the connected identity and local ownership records before mutating or linking assets.
9. Use allow-lists when storing provider response metadata. Do not persist entire provider responses.
10. Log request IDs, operation IDs, provider status codes, and safe error codes. Redact access tokens, refresh tokens, app secrets, customer-provided verification PINs, and business documents.
11. Require confirmation for irreversible or consequential actions: account create, currency/timezone selection, ownership claim, business access changes, and campaign launch.
12. AdSyntra must not store card numbers, CVV, bank login, UPI credentials, or provider passwords.

---

## 12. Frontend information architecture

### 12.1 Proposed pages/components

- `/dashboard/onboarding` — entry point and resumable onboarding wizard.
- `OnboardingModeSelect` — beginner vs existing-account path.
- `BusinessProfileForm` — shared intake form.
- `ProviderConnectStep` — connect Google/Meta, show permission scope explanation.
- `AssetDiscoveryReview` — display found assets, duplicates, ownership, eligibility and proposed actions.
- `ProvisioningReview` — confirm create/link operations, parent account, currency, timezone, and other irreversible selections.
- `ProvisioningProgress` — step-by-step live status.
- `ManualTaskCard` — external provider action, why it is needed, and completion guidance.
- `OnboardingSummary` — list successful, pending, failed, skipped and not-applicable assets.

### 12.2 UX rules

- Do not show four mandatory account-creation forms.
- Do not force beginners to understand MCC, Business Portfolio, asset ownership, or API permissions. Explain them in simple terms.
- Do not make experienced customers complete unnecessary education or the full business form before connecting existing accounts.
- Clearly distinguish `Connected`, `Asset found`, `Created`, `Pending provider review`, `Verification required`, `Action required`, `Not applicable`, and `Failed`.
- Offer `Continue later` and resume functionality.
- Do not show a green “All done” state if payment/verification/provider action is still required for the user's intended next task.
- Keep provider settings available for future connections and account refresh.
- When a provider portal is required, show the exact task, why it cannot be completed in AdSyntra, the official destination link, and a `I've completed this` / `Refresh status` action where technically possible.
- Preserve the current onboarding run and its progress while the user completes a provider-side task; do not make the user restart or re-enter business details.
- Avoid suggesting that users must routinely operate both provider dashboards after setup. The intended default is to return to AdSyntra for supported daily work.
- Do not display the planning percentages in the onboarding UI as promises or guaranteed automation rates.

### 12.3 Suggested beginner copy

**Headline:** Grow your business with AdSyntra  
**Supporting text:** Tell us what your business does. We'll help set up the advertising tools you need.  
**Primary action:** Get started  
**Secondary path:** I already have advertising accounts

### 12.4 Suggested experienced copy

**Headline:** Bring your advertising accounts into one workspace  
**Supporting text:** Connect Google and Meta accounts you already use. Keep your existing campaigns and manage supported actions from AdSyntra.  
**Primary action:** Connect accounts

---

## 13. Integration with existing AdSyntra modules

After an Ad Account is discovered, linked, or created:

1. Save it through the existing `AdAccount` storage path, preserving the current provider-specific ID format.
2. Ensure the account is associated with the exact `ProviderConnection` used to authorize it.
3. Preserve `currency`, `timezone`, provider status, and a normalized display name.
4. Keep existing account-selection semantics working.
5. Make campaign creation use the selected account only after verifying it is active and authorized.
6. Make Billing read the same local AdAccount identity; do not create a parallel billing account table for ad accounts.
7. Store GBP locations and Meta Business Portfolios/Pages in `BusinessAsset`, not `AdAccount`.
8. Do not alter campaign execution, AI creative generation, billing, or reporting code in the first onboarding phase unless required for a narrow integration.

An onboarding completion does not mean a campaign is created, a payment method exists, or the provider has approved all assets. Those states must remain separate.

---

## 14. Implementation phases

### Current implementation checkpoint (30 November 2026)

A first set of standalone Phase 1A backend files was prepared in prior work for the shared BusinessProfile foundation (types, Mongoose model, validation, validation tests, and onboarding routes). The user has not confirmed that these files are integrated into the active working tree. Before implementing or replacing any of these files:

1. inspect the active repository and current `BusinessProfile`/onboarding files;
2. compare the prepared standalone files with the active code;
3. reuse, adapt, or replace only after checking existing imports, route mounts, model indexes, and consumers;
4. do not create duplicate models or mount duplicate `/api/onboarding` routers.

### Phase 0 — Platform access and repository safety audit

Before feature coding:

- confirm the current Google Ads API access level/permissible use for production;
- confirm AdSyntra's Business Profile API approval and enabled APIs;
- confirm Meta app Live mode, app review, required permissions, and Marketing API access level;
- inspect the active code branch (not only the supplied ZIP);
- reconcile the `ProviderConnection` indexes and actual MongoDB indexes;
- decide whether the first release supports one OAuth identity per provider or multiple identities;
- move OAuth state out of process memory before multi-instance production rollout;
- verify redirect URIs, environment variables, and consent configuration.

**Exit criteria:** AdSyntra's own app-level access blockers are known; no unsupported API operation is presented as guaranteed.

### Phase 1 — Shared profile and dual-path frontend

- Create `BusinessProfile` model and validation.
- Create onboarding run/step storage.
- Build beginner and experienced entry paths.
- Build shared form and save/edit functionality.
- Add resumable status UI.
- No external asset creation yet; preserve current provider flows.

**Exit criteria:** profile saves securely; both paths work; no existing account/campaign/billing behavior regresses.

### Phase 2 — Discovery and normalization

- Reuse Google Ads and Meta account discovery services.
- Add GBP account/location discovery.
- Add Meta Business Portfolio/Page/Ad Account discovery.
- Normalize results into `DiscoveredAsset` contract.
- Add duplicate checks and ownership labels.

**Exit criteria:** user sees existing eligible assets and no duplicate create requests are made.

### Phase 3 — User confirmation and safe linking

- Add review/confirmation screen.
- Add Google manager invite flow with pending/accepted states.
- Add Meta access-request flow where documented and authorized.
- Save links in `BusinessAsset` and existing `AdAccount`.

**Exit criteria:** only user-approved link/access actions are submitted and pending approvals are visible.

### Phase 4 — Eligible account/location provisioning

- Implement GBP location create + verification-state management.
- Implement Google Ads client creation eligibility gate and call.
- Implement Meta Business Portfolio creation with selected Page.
- Implement Meta Ad Account creation with strict validation and quota/limit check.
- Persist each provider result immediately.

**Exit criteria:** test accounts and approved production test cases can create eligible assets; ineligible cases receive useful manual guidance.

### Phase 5 — Recovery, production hardening, and workspace integration

- Idempotent execution and timeout reconciliation.
- Retry policy by provider error type.
- Provider rate-limit handling and backoff.
- Token expiry/revocation and missing-scope recovery.
- Audit trail and support diagnostics.
- Connect assets into campaign, account selector, billing, reporting, and dashboard navigation.
- Production acceptance tests and rollout feature flag.

**Exit criteria:** partial failures do not lose successful assets; retries do not create duplicate resources; all customer-visible statuses reflect provider state.

---

## 15. Acceptance criteria and QA checklist

### Product journeys

- [ ] A beginner can finish the shared business profile without knowing provider terminology.
- [ ] A beginner can select Google only, Meta only, or both.
- [ ] An experienced user can connect existing accounts without being forced through the full profile form.
- [ ] A user can leave onboarding and resume later.
- [ ] An optional GBP step does not block Google Ads or Meta Ads use.
- [ ] Both paths converge into the existing AdSyntra workspace.
- [ ] The beginner path explains provider terms and the purpose of each required step in plain language.
- [ ] The experienced path can connect existing accounts without mandatory full-profile completion or introductory education.
- [ ] A user can switch between guided and advanced workflows later without recreating profile data or provider connections.
- [ ] Provider-only tasks have a clear reason, official link, saved progress, and a return-to-AdSyntra path.
- [ ] Supported routine campaign and reporting tasks can be performed from AdSyntra without requiring the user to navigate provider dashboards for every operation.
- [ ] Planning coverage estimates are not presented as guarantees; telemetry captures actual in-platform completion and provider handoffs.

### Google

- [ ] Existing Google Ads direct accounts are discovered.
- [ ] Accessible MCC client accounts are expanded and labeled.
- [ ] Manager accounts are never treated as advertiser spend accounts by default.
- [ ] Eligible Google Ads creation is gated by the current Google policy requirements.
- [ ] Manager-link invitations remain `pending` until accepted.
- [ ] GBP accounts/locations are discovered before creating a new location.
- [ ] GBP location create uses an idempotency/request ID.
- [ ] GBP verification methods shown to the user come from the API response.
- [ ] A pure online-only business is not prompted to create an ineligible GBP.

### Meta

- [ ] Meta Login for Business grants are checked after callback.
- [ ] Existing Business Portfolios and Pages are discovered where authorized.
- [ ] Business creation cannot run without an eligible primary Page and proper access.
- [ ] Existing Ad Accounts are discovered and deduplicated.
- [ ] Account claim is never automatic; it requires explicit user confirmation.
- [ ] Ad Account creation checks Business Admin, Page/business setup, creation limits, currency/timezone, and required relationship fields.
- [ ] More than five API-created Ad Accounts results in a manual path rather than repeated failed API calls.

### Security/data integrity

- [ ] Clerk user ID is derived on the backend.
- [ ] OAuth state is persisted, signed, one-time, and expires.
- [ ] Tokens never appear in JSON, logs, or browser storage.
- [ ] Every asset lookup/mutation checks owner and connection identity.
- [ ] Duplicate create retries are reconciled before resubmission.
- [ ] Partial success is represented accurately.
- [ ] No provider payment details are collected or stored.

### Onboarding product metrics

- [ ] Track onboarding starts and completion by `mode` (beginner / existing_accounts).
- [ ] Track provider connection success and granted scopes separately from asset discovery and asset provisioning.
- [ ] Track in-platform completion versus provider-portal handoff for each onboarding step.
- [ ] Track the reason for manual handoff (verification, payment, access/ownership, initial account creation, provider review, unsupported operation).
- [ ] Track drop-off and resume rates after a provider-portal handoff.
- [ ] Track time to first connected advertiser account and time to first campaign draft/launch approval.
- [ ] Report measured rates by provider and customer segment; do not combine unlike steps into a single misleading percentage.

### Regression

- [ ] Existing Google Ads account discovery continues to work.
- [ ] Existing Meta Ads account discovery continues to work.
- [ ] Existing `AdAccount` records and selected-account behavior remain valid.
- [ ] Campaign creation/editing/pause/resume continues to work.
- [ ] Billing and invoice downloads continue to use existing AdAccount IDs.
- [ ] AI creative generation is unaffected.

---

## 16. Environment and configuration checklist

Do not put secrets in documentation or frontend environment variables. Confirm the presence/configuration of:

### Google

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- Google Ads API access level and permissible use for the Google Cloud project (developer tokens were sunset on 9 September 2026; do not use a legacy `GOOGLE_ADS_DEVELOPER_TOKEN` value as proof of project access)
- `business.manage` scope added to the correct Google OAuth consent configuration
- Business Profile APIs enabled and project approval confirmed
- correct API versions/endpoints verified against current docs

### Meta

- `META_APP_ID`
- `META_APP_SECRET`
- `META_LOGIN_CONFIG_ID`
- `META_REDIRECT_URI`
- `META_GRAPH_API_VERSION`
- Meta Login for Business configuration includes the approved requested permissions
- app is Live and relevant App Review/access approvals are complete

### Shared

- `TOKEN_ENCRYPTION_KEY`
- `OAUTH_STATE_SECRET` (or existing approved signing secret, with a dedicated secret preferred)
- `FRONTEND_URL`
- MongoDB connection and TTL index support
- Clerk backend auth middleware

Only variable names are documented here; never paste actual values into tickets, code snippets, or logs.

---

## 17. Development-agent instructions

When implementing this specification in the repository:

1. Read the current root and frontend agent instructions, README files, and relevant Next.js version documentation before coding.
2. Reinspect the active branch and compare it with this source snapshot. Do not assume paths or model definitions are unchanged.
3. Work in small phases. Start with Phase 0 and Phase 1; do not implement four provider creation flows in a single large patch.
4. Do not remove or rename existing routes/models until all consumers and migrations are audited.
5. Do not silently migrate MongoDB unique indexes. Provide an explicit, reversible migration plan and duplicate detection first.
6. Use existing Material UI + Tailwind conventions; avoid adding UI dependencies without a reason.
7. Keep Google and Meta provider-specific rules in provider services; keep orchestration/provider-neutral status mapping in the onboarding module.
8. Add unit tests for eligibility, state transitions, idempotency, deduplication, and partial failures. Add mocked provider tests before live tests.
9. Run API typecheck/build and frontend lint/typecheck/build where scripts exist. Report precisely what passed and what could not be run.
10. Test with test/sandbox accounts first; do not use production account creation as a routine test.
11. Deliver only standalone changed files and migrations with exact replacement paths. Do not provide a full project ZIP unless explicitly requested.
12. Do not modify the Billing page as part of onboarding work unless a separate, explicitly scoped integration task requires it.

---

## 18. Official documentation references

**Research checked:** 30 November 2026. Re-check the exact API version, field masks, permissions, account eligibility, and App Review requirements immediately before implementation because provider documentation and access rules can change.

### Google Business Profile

1. [Business Profile API prerequisites and API access approval](https://developers.google.com/my-business/content/prereqs)
2. [Account Management API — accounts.create](https://developers.google.com/my-business/reference/accountmanagement/rest/v1/accounts/create)
3. [Business Information API — accounts.locations.create](https://developers.google.com/my-business/reference/businessinformation/rest/v1/accounts.locations/create)
4. [Business Profile — manage location verification](https://developers.google.com/my-business/content/manage-verification)
5. [Verification API — fetch verification options](https://developers.google.com/my-business/reference/rest/v4/accounts.locations/fetchVerificationOptions)
6. [Verification API — complete a pending verification](https://developers.google.com/my-business/reference/rest/v4/accounts.locations.verifications/complete)

### Google Ads

7. [Google Ads API — create an account](https://developers.google.com/google-ads/api/docs/account-management/create-account)
8. [Google Ads API — link Manager Accounts](https://developers.google.com/google-ads/api/docs/account-management/linking-manager-accounts)
9. [Google Ads API — access levels and permissible use](https://developers.google.com/google-ads/api/docs/api-policy/access-levels)
10. [Google Ads API — developer token/access requirements](https://developers.google.com/google-ads/api/docs/api-policy/developer-token)

### Meta

11. [Meta Business Management APIs — Business Manager get started and creation](https://developers.facebook.com/docs/business-management-apis/business-manager/get-started/)
12. [Meta Business Asset Management — Ad Accounts](https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/)
13. [Meta Business Asset Management — overview and permitted roles](https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview)
14. [Meta 2-Tier Business Manager — requirements](https://developers.facebook.com/docs/business-management-apis/2tier-bm-solution/get-started/)
15. [Meta System Users — permissions and limits](https://developers.facebook.com/docs/business-management-apis/system-users/overview)

---

## 19. Final product decision

AdSyntra is the customer's **unified advertising operating platform and guided setup layer**, not a replacement for Google Ads or Meta Ads and not merely a tool for creating provider accounts.

- **Beginners:** AdSyntra helps them understand what they need, connect or create eligible assets, complete campaign preparation, and move toward launch with guidance.
- **Experienced advertisers:** AdSyntra lets them connect existing Google and/or Meta accounts, import supported assets and campaigns, and manage supported work from one place.
- **Agencies/operators:** AdSyntra provides a consolidated operating surface for the client accounts and permissions they are authorized to manage. Full agency workspaces, client isolation, and team roles remain separate future work unless explicitly brought into MVP scope.
- **One shared destination:** both onboarding paths converge into the existing AdSyntra workspace and reuse its campaign management, AI creative, reporting, audiences, conversion, asset, and billing-related modules.
- **Progressive provider coverage:** users may start with Google only, Meta only, or both. Google Business Profile is optional and eligibility-dependent. No user must create all four assets to begin using AdSyntra.
- **Provider authority remains intact:** Google and Meta control identity, account eligibility, verification, billing, policy reviews, and ad delivery. AdSyntra automates only what the approved APIs and granted permissions allow.
- **Minimize, do not hide, manual steps:** provider-portal visits should be limited to required sign-in/security, verification, payment, invitation acceptance, or unsupported provider operations. Preserve progress and return the user to AdSyntra afterwards.
- **No campaign side effects:** account onboarding never creates or activates campaigns or spends money. Campaign creation and activation remain separate explicit customer decisions.

### 19.1 Coverage planning targets

Use these only as internal planning hypotheses until actual usage data is available:

| Customer journey | Initial AdSyntra-handled workflow target |
|---|---:|
| Existing advertiser | 85–90% |
| Agency/operator with accessible client accounts | 85–90% |
| Beginner / first-time advertiser | 65–80% |

Actual coverage depends on account state, provider access, app approvals, eligibility, user roles, verification, payment setup, and provider review. Measure real in-platform completion and manual handoff rates before making any public claim.

**Recommended first build:** complete Phase 0 platform-access verification, then implement the dual-path welcome experience and shared BusinessProfile/onboarding state. Prioritize existing-account connection and discovery alongside the beginner path. Do not start with provider account-creation endpoints before discovery, eligibility, user confirmation, and recoverable state tracking exist.

## 20. Google Ads access status, beginner account fallback, and domain-verification decision — 2 December 2026

This section records the current external status and is the controlling product requirement for the Google Ads beginner path until a later dated decision supersedes it.

### 20.1 Current project status

- The Google Ads API Overview currently shows **Explorer** access for the AdSyntra Google Cloud project.
- The previous Basic Access application was denied because OAuth brand verification was incomplete. Google's verification feedback specifically identified the homepage `https://adsyntra.vercel.app` as a domain not registered to the applicant.
- Explorer permits supported calls against test and production accounts within its documented limits (2,880 production operations and 15,000 test-account operations per rolling 24-hour period). It does not permit all API operations.
- Explorer restricts account-creation/linking methods, including `CustomerService.CreateCustomerClient`, `CustomerClientLinkService`, and `CustomerManagerLinkService`. It also restricts specified user-management, planning, and billing services. A `validateOnly: true` request does not bypass a method-level access restriction.
- Basic Access requires completed Google OAuth brand verification before application. It has a 15,000-operation daily limit for test and production accounts and removes the Explorer-specific restrictions, subject to Google's separate permissible-use rules and account eligibility.
- Google Ads API access levels are currently assigned to the Google Cloud project. Developer tokens were sunset on 9 September 2026; legacy developer-token configuration must not be treated as evidence that the project has Basic access or permission to invoke restricted services.

### 20.2 OAuth brand verification and custom-domain decision

- Continue hosting the application on Vercel. There is no requirement to migrate hosting providers to solve the current issue.
- The shared `vercel.app` domain is not a domain the user can register/verify as their own for Google's homepage-ownership requirement. This is why the current `https://adsyntra.vercel.app` homepage was rejected for brand verification.
- The user currently has no budget for a custom domain and has not decided on a domain name. Custom-domain purchase and OAuth brand verification are therefore **deferred**, not a reason to stop development or existing-account onboarding work.
- When budget and domain selection are ready, purchase a domain controlled by AdSyntra, connect it to the existing Vercel project, update OAuth App Domain/Authorized domains plus homepage/privacy/terms URLs, and verify domain ownership in Google Search Console with a Google account that has the required role on the OAuth Cloud project.
- Do not resubmit the same shared `vercel.app` homepage for verification. Do not claim the brand is verified or Basic Access is granted until the relevant Google consoles show approval.
- Keep the existing Vercel deployment available for development/testing. Public production OAuth readiness remains a separate verification gate.

### 20.3 Required beginner flow when the customer has no Google Ads account

1. The beginner may select Google Ads during AdSyntra onboarding without first understanding Manager Accounts/MCCs.
2. AdSyntra requests Google OAuth consent and discovers the advertiser accounts directly accessible to that identity using currently permitted discovery operations.
3. If an existing advertiser account is found, show it for explicit selection and connect that account to AdSyntra. Do not silently select a Manager Account as the advertiser account.
4. If no advertiser account is found, show a friendly manual task such as **"Create your Google Ads account with Google, then return here to connect it."** Provide the official destination: [Google Ads signup](https://ads.google.com/home/).
5. Preserve the user's onboarding run, shared business profile, and progress while the external Google setup is completed. On return, allow reconnect/refresh and rerun account discovery so the newly created advertiser account can be selected.
6. Do not treat an empty account inventory as OAuth failure. Distinguish `no_account_found`, `manual_setup_required`, `reconnect_required`, and provider/API access errors.
7. OAuth connection and account discovery are different from creating a new MCC client account or linking a client to a Manager Account. Do not present restricted MCC create/link operations as available under Explorer.
8. Account onboarding must not create a campaign, activate ads, add a payment method, or spend money.

### 20.4 Rules for MCC-based account creation

- `CustomerService.CreateCustomerClient` creates a client under a Manager Account; it does not create a personal Google login or create the first standalone Google Ads identity from nothing.
- Google currently documents that API client-account creation is available only to advertisers with more than USD 1,000 in historical spend and good standing with Google Ads policies. A first-time advertiser with no such history should use Google's manual initial account setup.
- Even when Basic Access is approved, AdSyntra must separately verify direct access to an eligible MCC, project access/permissible use, customer/account eligibility, policy standing, required account settings, and explicit customer confirmation before considering API provisioning.
- Keep `GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED=false`; keep Google account-creation and manager-link API actions unavailable until all gates are met.
- Add a backend access-level guard before any restricted method. Under Explorer, never call `CreateCustomerClient` (including validate-only) or either manager-link service. Return a clear manual-setup/restricted-access result instead.
- After any future successful provider-side operation, persist the returned IDs immediately, make retries idempotent, reconcile uncertain timeouts, and rediscover the account before showing it as connected.

### 20.5 Acceptance criteria for the updated beginner flow

- [ ] A beginner with an existing eligible advertiser account can OAuth-connect, discover, select, and link that account locally.
- [ ] A beginner with no advertiser account sees a Google-hosted manual setup task and can return to the same saved AdSyntra onboarding run.
- [ ] Returning from Google triggers refresh/re-discovery and lets the user select the newly accessible advertiser account.
- [ ] An empty account list is not misreported as OAuth failure.
- [ ] Explorer-level restricted create/link methods are not invoked, even in validate-only mode.
- [ ] MCC creation remains disabled unless the project access level, direct MCC eligibility, historical-spend/policy rules, user confirmation, idempotency, and recovery checks all pass.
- [ ] The UI distinguishes account connected, manual setup required, brand verification pending, Basic Access pending, and provider provisioning unavailable.
- [ ] No campaign, ad activation, payment-method change, or spend is triggered during onboarding.

### 20.6 Official references

- [Google Ads API access levels and restricted services](https://developers.google.com/google-ads/api/docs/api-policy/access-levels)
- [Google Ads API — create an account](https://developers.google.com/google-ads/api/docs/account-management/create-account)
- [Google OAuth brand-verification policy](https://developers.google.com/identity/verification/authentication-policy-compliance)
- [Google OAuth app homepage requirements and ownership findings](https://support.google.com/cloud/answer/13807376?hl=en)

### 20.7 Implementation update — Explorer access guard (2 December 2026)

The source now enforces the access-level decision above:

- Added `api/src/config/google-ads-api-access-level.ts` and `GOOGLE_ADS_API_ACCESS_LEVEL=EXPLORER` to `api/.env.example`. Runtime defaults to `EXPLORER` when unset and maps unrecognized values to `UNKNOWN`; only Basic or Standard permits the onboarding service to attempt the restricted MCC validation method.
- The eligibility route avoids fetching a Google user token or calling `CreateCustomerClient` when access is Test, Explorer, missing, or unknown. The service itself repeats the guard so future callers cannot accidentally send the request.
- The UI receives `platform_configuration_required` with the Google Ads manual setup link and the official API access-level guidance link. Existing advertiser-account discovery and OAuth connection remain available.
- Focused access-level and eligibility tests were added to `npm run test:onboarding-provider-access`. They have **not yet been executed** in the current implementation session.
- The environment setting is an operator assertion, not a provider API query. Change it to `BASIC` or `STANDARD` only after the Google Ads API Overview page confirms that access level for the Cloud project owning the OAuth client. Do not let an end user set this value.
- This change does not perform provider calls during implementation, enable account provisioning, create accounts, or change campaign/billing functionality.

**Next work:** run the focused onboarding-provider-access tests and typecheck/build when the user is ready for the agreed validation pass; verify the end-to-end beginner manual handoff and returning discovery flow using an authorized test identity. The new feature source must not be labelled production-ready until those checks pass.




## Google Ads first-account setup guide UI — implementation note (2 December 2026)

The existing beginner asset-readiness eligibility panel now provides a guided Google Ads first-account handoff:

1. It shows progress across Google identity connection, account discovery, and advertiser-account availability.
2. It displays the manual Google-hosted step only when the backend eligibility response returns the corresponding first-account action.
3. The Google Ads task opens in a separate tab and instructs the user to keep using the same Google identity.
4. Returning focus to AdSyntra triggers a fresh Google Ads discovery request and eligibility reload. The user can also request that check manually.
5. Progress is server-derived. The UI does not mark an account as created because the user claims to have completed the external step; an active advertiser account must be rediscovered.

The implementation reuses the existing onboarding run ID, persisted business profile and provider discovery fields. It does not add a duplicate onboarding page, a local-only completion record, any account creation call, or any campaign/billing side effect.

This is a frontend manual-handoff slice only. The cross-provider provisioning operation model, shared coordinator, explicit creation confirmation, provider adapters, persistent operation retries/reconciliation and full Meta guided setup remain outside this change. Phase 2 Shared Provisioning Foundation remains pending; the canonical architecture tracks unified UI/resume separately. Frontend lint/typecheck/build and end-to-end provider validation remain pending.
