# AdSyntra — Unified Google Ads + Meta Ads Account Provisioning Architecture

**Architecture status:** Approved and frozen implementation reference  
**Research date:** 1 December 2026  
**Repository reviewed:** `pratikdevelop/adsyntra`, current `main` at review time  
**Scope:** Beginner onboarding for users who may not yet have Google Ads or Meta Ads accounts.

---

## 1. Final architecture decision

AdSyntra will use **one shared provider-account setup and provisioning framework**, with a dedicated adapter for each advertising provider.

The framework owns the common workflow: authentication checks, asset discovery, eligibility, setup plan, customer confirmation, provisioning operation tracking, failure recovery, and final account verification.

Each provider adapter owns only the provider-specific rules and API calls.

### Ownership model to freeze for the MVP

| Provider | Default automated route | Fallback | Who owns the advertiser/business assets? |
|---|---|---|---|
| Google Ads | Create a client account under an eligible AdSyntra Manager Account (MCC), then invite the customer directly as an Admin | Customer completes Google's first-time Ads account setup manually; AdSyntra reconnects/discovers it | Customer gets direct Admin access to the advertiser account; the account remains under AdSyntra MCC management |
| Meta Ads | Reuse the customer's Business Portfolio; if none exists, create a customer-owned Business Portfolio via the customer's Meta user token when the Page and app prerequisites pass; then create the Ad Account inside it | Customer creates or gains Admin/Manage access to a Facebook Page, fixes Business permissions/ownership, or completes any blocked Business setup manually; then AdSyntra retries | Customer-owned Business Portfolio and customer-owned Ad Account; AdSyntra operates through the customer's approved OAuth and asset permissions |

**Do not use Meta's 2-Tier Business Manager model as the MVP default.** That is a separate commercial/finance arrangement: the Parent Business Manager owns a Line of Credit, pays for activity in Child Business Managers, and bills clients separately. It is not equivalent to creating a customer-owned Business Portfolio. Keep it as a possible future enterprise/managed-spend product only if AdSyntra deliberately adopts that financial model.

**Do not make AdSyntra-owned Meta Business Portfolios or Ad Accounts the default.** This keeps customer asset ownership and billing separate from AdSyntra's platform operations.

---

## 2. What is already in the repository — retain it

The current implementation already contains useful discovery and eligibility foundations. Do not replace them with a new onboarding architecture.

| Existing source | Current responsibility | Decision |
|---|---|---|
| `api/src/services/meta-asset-discovery.service.ts` | Reads Meta permissions, Business Portfolios, Pages, Instagram assets and Pixels/Datasets | Retain and extend only where provisioning needs verified fields |
| `api/src/services/onboarding/provider-account-creation-eligibility.service.ts` | Shared eligibility types and Google/Meta provider-specific readiness decisions | Retain; separate eligibility from provisioning lifecycle |
| `api/src/routes/onboarding-creation-eligibility.routes.ts` | Authenticated, read-only onboarding eligibility endpoint | Retain as read-only; never create assets in this GET route |
| `api/src/routes/provider-auth.routes.ts` | Google and Meta OAuth, token persistence and ad-account discovery | Retain; fix/extend scoped OAuth and discovery only as required |
| `api/src/services/google-ads-api-request.service.ts` | Explicit Google Ads REST requests and auth error handling | Retain |
| `frontend/src/app/dashboard/onboarding/assets/ProviderAccountCreationEligibilityPanel.tsx` | Current provider eligibility UI | Extend this UI for shared setup plans and operation status; do not create a parallel onboarding page |
| `docs/unified-ads-platform/plan.md` | Product and implementation roadmap | Add this final cross-provider architecture and phases |

The existing Meta discovery code currently uses the configured Graph API version (default `v26.0`), and the Login for Business flow uses a Meta `config_id`. The current permission catalogue covers `ads_management`, `ads_read`, `business_management`, `pages_show_list`, `pages_read_engagement`, and `instagram_basic`. It does not include `pages_manage_metadata`, which is only relevant if the app later qualifies to create Pages through the restricted Page-creation API.

The current Google eligibility code validates a directly accessible Manager Account with `CreateCustomerClient(validateOnly=true)`. That check is currently tied to the connected customer's discovered Manager Account; the final hybrid design must additionally check AdSyntra's **separate platform MCC credentials**.

---

## 3. Target system architecture

```text
Beginner Onboarding UI
        |
        v
Authenticated Onboarding API
        |
        v
Provider Account Setup Coordinator
        |
        +---------------- Shared workflow ----------------+
        |                                                   |
        |  1. validate onboarding run and business profile  |
        |  2. verify provider connection/authentication     |
        |  3. discover existing provider assets             |
        |  4. evaluate prerequisites and eligibility        |
        |  5. produce a setup plan (read-only)               |
        |  6. require explicit customer confirmation         |
        |  7. create/resume an idempotent operation          |
        |  8. execute provider adapter                       |
        |  9. reconcile partial/unknown outcomes             |
        | 10. verify account access and mark provider ready  |
        +---------------------------------------------------+
             |                                      |
             v                                      v
   Google Ads Provisioning Adapter       Meta Ads Provisioning Adapter
             |                                      |
   Customer OAuth: discovery             Customer Meta OAuth token
   AdSyntra platform MCC OAuth           User's Business Portfolio
   CreateCustomerClient                  Create Business if required
   Invite customer Admin                 Create Ad Account
   Verify direct account access          Verify asset and user access
             |                                      |
             +------------------+-------------------+
                                |
                                v
                 Shared Provisioning Operation Store
                                |
                                v
                   Unified Onboarding Completion
                                |
                                v
                     Unified Ads Dashboard
```

### Architectural rules

1. **One coordinator, provider adapters.** The UI and onboarding coordinator must not contain provider-specific API payload logic.
2. **Discovery is not provisioning.** Existing discovery endpoints remain read-only.
3. **Eligibility and provisioning are separate state machines.** `ready_for_confirmation` does not mean an account has already been created.
4. **Customer approval is mandatory.** The preview must show provider, Business/Manager container, account name, currency, time zone, access/invitation details and any irreversible fields.
5. **No automatic publishing or spend.** This feature may create provider account containers only. It does not create campaigns, publish ads, set budgets, attach a payment method or start spend.
6. **Provider truth wins.** AdSyntra may report `eligible_to_attempt`; only a successful provider response and subsequent verification can report `created` or `ready`.
7. **No blind retries.** If a create request times out or its response is lost, reconcile provider assets before attempting creation again.
8. **No duplicate Business Portfolio creation.** Meta Business creation is not a harmless retry. Meta documentation says Business Managers cannot be deleted. Persist each successful step and resume from it.
9. **No credential mixing.** Google customer OAuth and AdSyntra platform MCC credentials are separate. Meta's customer OAuth token is used for customer-owned business setup. Do not use one customer's token or a platform token as a substitute for another identity.
10. **Provider version centralization.** All Meta calls use `getMetaOAuthConfig().graphApiVersion`; no endpoint should hardcode a Graph API version.

---

## 4. Provider-specific final flows

### 4.1 Google Ads — Hybrid AdSyntra MCC / customer first-time setup

#### Discovery and decision order

1. Connect the customer's Google identity.
2. Run `ListAccessibleCustomers` and expand any directly accessible Manager Account hierarchy.
3. If an enabled advertiser account is available, reuse it; do not create a duplicate.
4. If no advertiser account exists, use AdSyntra's dedicated platform MCC credentials to check the configured Manager Account.
5. Run `CreateCustomerClient(validateOnly=true)` using the platform Manager Account ID and separately authorized platform OAuth access token.
6. If the platform MCC passes the provider validation and the platform configuration is enabled, show the account creation preview.
7. If the platform MCC is missing, auth fails, the API validation fails, or Google rejects eligibility, show the appropriate blocked state and route the customer to Google's first-time setup. Do not treat a 401/403 as an empty customer account list.
8. After manual setup, reconnect/refresh customer discovery and reuse the new advertiser account.

#### Actual creation and customer access

- Use `CustomerService.CreateCustomerClient` under AdSyntra's Manager Account.
- Supply the approved account name, currency and time zone. These account settings are not changeable after account creation, so they must be reviewed before confirmation.
- Create the account using platform credentials, not customer credentials.
- Create a separate customer Admin invitation. Do not rely on Manager Account creation to grant the customer direct account access.
- Store the created Customer ID before attempting the invitation, so an invitation failure does not cause a second account to be created.
- Keep invitation-pending separate from account-created and customer-access-confirmed.
- Customer completes payment/billing setup with Google; account creation does not mean billing is ready.

#### Platform prerequisites

- An existing AdSyntra Google Ads Manager Account (MCC); the API cannot create the root MCC.
- Direct manager access and a platform operator identity.
- Google Ads API access level for the Google Cloud project that owns the platform OAuth client. Developer tokens were sunset on 9 September 2026 and are no longer a required API credential.
- Server-side platform OAuth credentials with the Google Ads scope.
- Successful live `validateOnly` test before provisioning is enabled.
- Secure secret storage and redacted logs.

Google's official account-creation guide says the new customer is created under a specified Manager Account and that account creation is available only to advertisers with more than USD 1,000 spend and good policy standing. The `validateOnly` option checks the request/manager eligibility without creating the account.

### 4.2 Meta Ads — Customer-owned Business Portfolio / Ad Account

Meta does not have the same account hierarchy as Google MCC. Separate the Meta **Business Portfolio** (business container), **Facebook Page** (business presence/primary Page), and **Ad Account** (advertising account). These are separate assets and may require separate actions.

#### Discovery and decision order

1. Connect the customer's Facebook identity through the configured Meta Login for Business flow.
2. Read the actual granted permissions using `me/permissions`; do not infer granted permission from the requested Login configuration.
3. Discover the user's Ad Accounts (`me/adaccounts`), Business Portfolios (`me/businesses`), directly accessible Pages (`me/accounts`) and Business-owned Pages (`/{business_id}/owned_pages`).
4. If an active Ad Account is available and the customer can use it, reuse it. If an existing account is disabled, in review, unsettled or closed, do not create another account to bypass the restriction; guide the customer to resolve the provider state.
5. If a Business Portfolio exists, prefer it over creating another one:
   - Require the connected identity to have the Business Admin role for account creation.
   - Require a suitable Page owned by that Business Portfolio and the required Page management access.
   - If the Page is missing, not business-owned, unpublished/restricted, or its role cannot be verified, show the relevant manual action and re-run discovery afterwards.
6. If no Business Portfolio exists but the customer has a suitable Page with `MANAGE` access, and the app/user permissions and app-level review/access are verified, offer API-assisted creation of a **customer-owned** Business Portfolio.
7. The customer reviews and confirms the Business name, primary Page, business vertical and time zone mapping. Then call `POST /{user_id}/businesses` using the customer's access token.
8. Persist the new Business ID immediately and re-discover/verify it. The creating user becomes the Business Admin; do not create a second Business if the next step fails.
9. With the Business Admin and Page prerequisites verified, show a separate Ad Account preview. After customer confirmation call `POST /{business_id}/adaccount` using the customer's token.
10. Persist the returned Ad Account ID immediately, then refresh `me/adaccounts` and Business asset discovery. Mark the account ready only after its status and required access are verified.

#### Meta Business Portfolio creation API

Official endpoint: `POST /{user_id}/businesses`.

Required concepts/fields include:

- User access token and the user's app-scoped ID.
- `business_management` granted to the user and approved for the app, plus the appropriate Marketing API access level.
- A primary Facebook Page ID.
- Business name and supported Meta business `vertical`.
- Numeric Meta `timezone_id`, mapped from the saved IANA time zone.
- Business email where the current endpoint/configuration requires or supports it.

The Page is the public primary representation of the business. The user who creates the Business becomes its Admin. Reuse an existing Business Portfolio where possible: Meta specifically says not to create another Business Manager just to get another Ad Account or Page access, and Business Manager deletion is not supported.

#### Meta Ad Account creation API

Official endpoint: `POST /{business_id}/adaccount`.

Preconditions include:

- The customer token belongs to a user who is an Admin of the target Business.
- A valid Business and Page setup exists.
- No incomplete Ad Accounts or Pages unpublished by Meta are blocking creation.
- The app has the required Marketing API access and approved permissions for users outside the app's roles.
- The target Business has not exceeded Meta's currently documented API-created Ad Account allowance and remains in provider-good-standing.

The creation request requires `name`, `currency`, `timezone_id`, `end_advertiser`, `media_agency` and `partner`. The `end_advertiser`, `media_agency` and `partner` values must be resolved from the actual customer/business relationship and the endpoint's accepted entity formats. Use `NONE` or `UNFOUND` only when the official field semantics actually apply. Do not invent these IDs or set a convenient value by default. Some advertiser identity values cannot be changed after being set, so display them in the confirmation preview.

Meta's Business Asset Management guide currently documents an API limit of five Ad Accounts and says more must be created manually. Meta can also reject creation when account limits are exceeded, the Business has accounts in bad standing/in review, two-factor authentication is required, or the request contains invalid values. Treat these as provider-enforced outcomes, not as a promise that every account below five is eligible.

Meta's Ad Account creation endpoint does not expose an equivalent of Google's `validateOnly`. AdSyntra can perform read-only preflight checks, but the final result remains conditional until Meta accepts the create request.

#### Facebook Page creation — explicit manual prerequisite

The Graph API Page-creation edge is `POST /{user_id}/accounts` and requires `pages_manage_metadata` and `pages_show_list`. Meta's current documentation limits Page creation to test users or apps explicitly allowlisted by Meta. AdSyntra has not verified that allowlisting and the current implementation does not request `pages_manage_metadata`.

Therefore:

- MVP behavior: if no suitable Page exists, ask the user to create a Page manually or gain the required Page Admin/Manage access, then refresh discovery.
- Do not silently add `pages_manage_metadata` or assume App Review alone makes Page creation available.
- Only add API-based Page creation in a later phase if Meta explicitly allowlists the AdSyntra app and the permission is reviewed/granted.

#### Meta app-level access requirements

For a public SaaS user who is not an AdSyntra app admin/developer, verify the app's production configuration before enabling API provisioning:

- App is public and no longer in Development Mode for the reviewed production use case.
- `business_management` has the appropriate Advanced Access/App Review approval for external users.
- `ads_management` has the appropriate Advanced Access/App Review approval.
- Ads Management Standard Access is available/approved for external users to create and manage Ad Accounts where required by the Meta Business Management / 2-Tier documentation.
- The Login for Business configuration actually requests the needed scopes and `me/permissions` confirms the user's grants.

Current OAuth/discovery scope purpose:

| Permission | Use in AdSyntra |
|---|---|
| `business_management` | Discover/manage Business Portfolios and business assets; create a Business Portfolio where app/user eligibility permits |
| `ads_management` | Ad Account and advertising asset management; needed for account creation path |
| `ads_read` | Read advertising data and discover Pixels/Datasets; not a substitute for `ads_management` |
| `pages_show_list` | Discover Pages the user can access; required by Page-creation API too |
| `pages_read_engagement` | Read supported Page information/engagement metadata |
| `instagram_basic` | Discover basic Instagram identity details where relevant |
| `pages_manage_metadata` | Not part of MVP provisioning; only relevant if a separately approved/allowlisted Page-creation capability is later implemented |

The Login for Business URL uses a `config_id`; consequently, permissions must be checked and managed in the Meta app's Login for Business configuration/App Dashboard, not assumed from a `scope` parameter in the backend route.

#### Why Meta 2-Tier Business Manager is deferred

Meta's 2-Tier solution allows a platform Parent Business Manager to create/manage Child Business Managers for clients. However, Meta's official setup guide says the Parent Business Manager must own the Line of Credit and pays for activity in Child Business Managers; the platform then bills its clients. It also requires a parent Business Manager, a Marketing App, app permissions/access, an Admin System User and finance configuration.

This is a different product/billing/credit-risk model. It would make AdSyntra responsible for payment flow and client billing rather than simply connecting users to their own assets. Do not implement it in the current MVP. Revisit only with an explicit commercial, legal, finance and support decision.

---

## 5. Shared state model

Keep the **eligibility state** separate from the **provisioning operation state**.

### Eligibility state (read-only assessment)

- `not_connected`
- `discovery_required`
- `existing_account_available`
- `prerequisite_required`
- `permission_required`
- `platform_configuration_required`
- `ready_for_confirmation`
- `manual_setup_required`
- `not_eligible`
- `unable_to_verify`

### Provisioning operation state (persistent lifecycle)

- `not_started`
- `awaiting_confirmation`
- `in_progress`
- `business_created` (Meta only; persisted intermediate step)
- `account_created`
- `invitation_pending` (Google customer invitation)
- `access_pending`
- `ready`
- `manual_action_required`
- `failed`
- `outcome_unknown` (request may have succeeded; reconcile before retry)
- `cancelled_before_creation`

A provider can move through different operations: Meta may create a Business Portfolio successfully and then fail to create the Ad Account. The persisted operation must resume at the Ad Account step without creating another Business Portfolio. Google may create the Ad Account and then fail to invite the customer; retry only the invitation.

---

## 6. Shared data model

Add one provider-neutral `ProviderProvisioningOperation` model/collection. Do not create unrelated Google and Meta onboarding databases.

Suggested fields:

```ts
interface ProviderProvisioningOperation {
  _id: ObjectId;
  clerkUserId: string;
  onboardingRunId: ObjectId;
  provider: "google" | "meta";
  ownershipModel:
    | "adsyntra_manager_customer_account" // Google
    | "customer_owned_business_portfolio"; // Meta
  status: ProvisioningStatus;
  currentStep: string;
  idempotencyKey: string;
  approvedPlan: {
    businessName: string;
    accountName: string;
    currency: string;
    timezone: string;
    providerTimezoneId?: number;
    providerVertical?: string;
    primaryPageId?: string;
    endAdvertiser?: string;
    mediaAgency?: string;
    partner?: string;
    customerAdminEmail?: string;
  };
  providerResources: {
    managerCustomerId?: string; // Google MCC
    businessId?: string;        // Meta Business Portfolio
    pageId?: string;            // Meta Page
    adAccountId?: string;       // Meta act_... or Google Customer ID
  };
  invitation?: {
    email: string;
    status: "not_required" | "pending" | "accepted" | "failed";
  };
  providerRequestId?: string;
  safeError?: { code?: string; message: string; retryable: boolean };
  attempts: number;
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
```

Implementation notes:

- Enforce a unique idempotency key scoped to user + onboarding run + provider + requested operation.
- Store only normalized identifiers and safe response metadata; never persist access tokens in this model.
- Keep secrets in the existing encrypted provider-connection storage or deployment secret manager.
- Store the approved immutable account details snapshot. A retry must not silently change currency, timezone, primary Page or Meta advertiser/agency/partner fields.
- Store provider IDs as soon as they are returned, before executing a subsequent step.
- Make all write operations authenticated and scoped to the signed-in user and beginner onboarding run.

---

## 7. Backend structure and API contract

### Shared services

```text
api/src/services/onboarding/
  provider-account-setup.coordinator.ts
  provider-account-provisioning.types.ts
  provider-account-provisioning.service.ts
  provider-account-provisioning.repository.ts
  adapters/
    google-ads-provisioning.adapter.ts
    meta-ads-provisioning.adapter.ts
  platform/
    google-ads-platform-credentials.service.ts
```

Provider-specific Meta API helpers may live under the existing Meta API service layout if that is already the established convention. Avoid duplicating Graph API request/error/pagination helpers.

### Adapter contract (conceptual)

```ts
interface ProviderAccountProvisioningAdapter {
  discoverExistingAssets(context): Promise<ProviderAssetSnapshot>;
  assessEligibility(context, snapshot): Promise<ProviderEligibility>;
  buildSetupPlan(context, snapshot): Promise<ProviderSetupPlan>;
  provision(context, approvedPlan, operation): Promise<ProvisioningStepResult>;
  reconcile(context, operation): Promise<ReconciliationResult>;
  getManualSetupInstructions(context, reason): ManualSetupInstructions;
}
```

The adapters may implement different internal steps. The coordinator owns lifecycle, authorization, idempotency, audit metadata and response shape.

### Routes

Retain:

- `GET /api/onboarding/runs/:runId/creation-eligibility` — read-only, no provider assets created.

Add a provider-neutral API surface (exact route names can follow existing routing conventions):

- `POST /api/onboarding/runs/:runId/providers/:provider/provisioning/preview` — build or refresh a read-only setup plan; no creation.
- `POST /api/onboarding/runs/:runId/providers/:provider/provisioning/confirm` — validates the approved plan and starts/resumes an idempotent provider operation.
- `GET /api/onboarding/runs/:runId/providers/:provider/provisioning/:operationId` — retrieves operation progress.
- `POST /api/onboarding/runs/:runId/providers/:provider/provisioning/:operationId/reconcile` — safe reconciliation of uncertain provider outcomes; do not blindly repeat the create call.
- `POST /api/onboarding/runs/:runId/providers/:provider/provisioning/:operationId/retry-invitation` — Google invitation-only retry when account creation already succeeded.

All POST operations require authenticated ownership checks, explicit confirmation, request validation, idempotency protection, rate limits, and redacted audit logs.

---

## 8. Phased implementation plan — final sequence

### Google platform OAuth implementation note (1 December 2026)

The platform operator authorization is separate from customer Google OAuth:

- Start: `GET /api/auth/google/platform` (authenticated Clerk user must be listed in `GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS`).
- Callback: `GET /api/auth/google/platform/callback`; register the exact `GOOGLE_ADS_PLATFORM_REDIRECT_URI` in the Google Cloud OAuth client.
- Status: `GET /api/auth/google/platform/status`.
- Validation: `POST /api/auth/google/platform/validate`; this uses `customers:listAccessibleCustomers` to verify that the platform Google identity can directly access the configured MCC. It is read-only and creates no assets.
- OAuth state is one-time, signed, persisted and uses a dedicated `googleAdsPlatform` provider discriminator.
- The platform refresh token is encrypted with AES-256-GCM using the existing `TOKEN_ENCRYPTION_KEY` and stored in `google_ads_platform_oauth_credentials`. It is never stored in customer `provider_connections`, returned to the browser, or added to `.env`.
- The platform OAuth Client ID/Secret may reuse the customer OAuth client, but the dedicated callback URI must also be registered. Authorize using the Google identity with direct access to the configured MCC.
- If Google does not return a new refresh token, the callback does not reuse an old credential from a potentially different Google identity. Revoke the old AdSyntra app grant if required, then authorize again.
- `GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED` remains false. OAuth authorization and MCC access verification do not create customer accounts or authorize account provisioning.

Google sunset developer tokens on 9 September 2026. The developer-token header is optional and ignored for compatibility; API access levels are now associated with the Google Cloud project that owns the OAuth credentials. Verify the project's access level in Google Cloud before using production accounts.

### Phase 0 — External provider readiness

**Status — IN PROGRESS (1 December 2026):** the separate Google platform-operator OAuth foundation and encrypted MCC credential storage are implemented in source; external project access, operator authorization and provider eligibility remain NOT VERIFIED. Do not enable account provisioning.

**Implementation completed in this slice:**
- Added `api/src/config/google-ads-platform.ts` for separate platform OAuth settings, MCC ID, operator allowlist and a fail-closed provisioning switch.
- Added operator-only `GET /api/auth/google/platform`, `GET /api/auth/google/platform/callback`, `GET /api/auth/google/platform/status` and read-only `POST /api/auth/google/platform/validate` routes. OAuth state uses a dedicated `googleAdsPlatform` provider discriminator.
- Added `google_ads_platform_oauth_credentials`, a separate singleton MongoDB record. The platform refresh token is AES-256-GCM encrypted with the existing `TOKEN_ENCRYPTION_KEY`; it is not stored in customer `provider_connections`, `.env`, frontend state or API responses.
- Added a platform OAuth section in Provider Settings visible only to Clerk user IDs in `GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS`. The existing customer Google reconnect flow is unchanged.
- Added Meta Business Portfolio and Ad Account provisioning switches. Both default to disabled.
- The read-only Google MCC validator checks that the configured customer is directly accessible and verifies `customer.manager=true` and `customer.status=ENABLED` through a customer query; merely entering an accessible advertiser account ID cannot satisfy the platform MCC check.
- Expanded `api/.env.example` to include the Meta settings already required by `getMetaOAuthConfig()` and separate platform-only Google settings. No secrets or real IDs were added to the repository.
- Added focused configuration tests; execution remains pending because no runnable local dependency environment is attached to this session.

**External verification still pending:**
- Google MCC existence/eligibility, direct operator access, successful platform OAuth grant and Google Cloud project API access level.
- A real `CreateCustomerClient(validateOnly=true)` using the AdSyntra platform identity.
- Meta app Live mode, Login for Business configuration, actual external-user grants, `business_management` and `ads_management` Advanced Access/App Review, and Ads Management Standard Access.
- Meta endpoint/version compatibility using the production app.

**Google:**
- Create/identify AdSyntra's actual Google Ads MCC.
- Confirm the Google Cloud project API access level, direct Manager Account access and platform OAuth identity.
- Run the real read-only MCC check and confirm the configured ID resolves to a directly accessible, enabled Manager Account; only then consider the separately gated `CreateCustomerClient(validateOnly=true)` check when the project access level permits it.
- Decide whether the platform MCC is enabled for the first customer cohort.

**Meta:**
- In Meta App Dashboard, verify public/live mode and the Login for Business configuration.
- Verify app-level Advanced Access/App Review for `business_management` and `ads_management`, and Ads Management Standard Access for external users as required.
- Confirm test/production users can grant the required scopes and that `me/permissions` returns them.
- Confirm the app is not relying on the restricted Page-creation API; do not request/assume allowlisting.
- Check the Meta Graph/Marketing API version policy. The repository currently defaults to `v26.0`; Meta's documentation lists `v27.0` as latest on the research date. Test the relevant endpoints and existing feature suite before changing the deployed version. New provisioning code must use the central configured version, never a hardcoded version.

**Exit criteria:** external requirements are documented with verified state (available / pending / unavailable). Provisioning feature flags remain off until provider prerequisites pass.

### Phase 1 — Stabilize authentication and discovery

**Status — IN PROGRESS (1 December 2026):** targeted source hardening and regression tests have been added; the phase is not complete until the focused suite, backend typecheck/build and live OAuth/discovery checks pass.

**Implemented in this slice:**
- Google account discovery now treats the old developer-token setting as optional; a repeated OAuth 401/refresh rejection remains `409 reconnect_required`, and a provider 403 is reported as `provider_access_denied`. A 403 must be investigated as a Google Cloud project access-level or identity-permission issue, not as an empty account list.
- Meta Graph discovery now captures HTTP status and classifies invalid/expired sessions separately from permission-denied errors. An invalid Meta token stops discovery and returns a reconnect-required response.
- Beginner eligibility reports an explicit Meta reconnect action for authentication rejection rather than a generic asset-discovery failure.
- Meta tokens with no returned expiry timestamp are treated as expiry-unknown and reach Graph API validation; Google tokens with unknown expiry continue through the refresh-token path.
- Added focused tests for Google platform configuration gates, Meta provisioning defaults, Meta auth-vs-permission classification and provider-token expiry handling.

**Still required before Phase 1 can be marked COMPLETED:**
- Run `npm run test:onboarding-provider-access`, `npm run typecheck` and `npm run build` in the API environment.
- Run authenticated Google and Meta OAuth/discovery against real provider test identities, including denied/missing permissions and zero-account responses.
- Confirm the frontend reconnect/configuration/error states are understandable and do not present failed discovery as an empty inventory.

- Resolve Google 401/refresh/discovery issue separately from empty account inventory.
- For Meta, keep using Login for Business `config_id`; verify actual granted scopes after OAuth.
- Ensure a discovery error, missing permission, empty asset inventory and provider restriction produce distinct outcomes.
- Ensure no account provisioning can start from failed/incomplete discovery.
- Add targeted discovery tests for Google direct vs manager hierarchy and Meta Page/Business ownership/tasks.

**Exit criteria:** for both providers, AdSyntra can reliably distinguish existing account, no account, missing prerequisite, insufficient permission and unknown/error.

### Phase 2 — Shared provisioning foundation

- Add provider-neutral operation types and persistent operation model.
- Add idempotency key and unique index.
- Implement shared setup coordinator, adapter contract and common API response shape.
- Add read-only setup-plan preview and explicit customer confirmation contract.
- Add safe error taxonomy, operation audit fields and reconciliation framework.
- Keep the current eligibility GET endpoint read-only.

**Exit criteria:** mocked adapter tests prove the coordinator can handle multi-step work, duplicate confirmations, partial completion, unknown outcomes and retry without duplicates.

### Phase 3 — Google hybrid adapter

- Add separate AdSyntra platform MCC credential service.
- Move platform MCC validation out of customer discovery and run it with platform credentials.
- Add preview with immutable account fields and customer admin email.
- Implement `CreateCustomerClient` under the platform MCC.
- Persist account ID, then create/track the customer Admin invitation.
- Implement invitation retry and customer access verification.
- If platform MCC is unavailable/ineligible, show first-time Google setup guidance; after the customer completes setup, rediscover and reuse that account.

**Exit criteria:** mock tests cover all Google routes; real `validateOnly` passes; approved low-risk real test account creation and invitation acceptance are verified before production enablement.

### Phase 4 — Meta customer-owned Business Portfolio + Ad Account adapter

- Extend discovery to retain the exact Page ID, Page tasks, Page source/ownership, Business Admin role, Business ID and required account status facts.
- Add a mapping layer for saved business industry → supported Meta vertical and IANA time zone → Meta numeric timezone ID. Validate the mappings before showing a confirm button.
- Existing Business Portfolio path: require Admin access and a suitable Business-owned Page; use the existing Business rather than create another one.
- No Business Portfolio path: if a suitable Page and app/user access exist, create the customer-owned Business Portfolio using `POST /{user_id}/businesses`; persist its ID immediately and verify by fresh discovery.
- Create the Ad Account using `POST /{business_id}/adaccount` only after separate preview and confirmation.
- Persist the `act_...` account ID immediately and verify with fresh discovery.
- If no Page exists, route to manual Page creation/admin access. If a Business exists but Page ownership/roles are incomplete, route to Business Settings and refresh discovery.
- Map known Meta errors (invalid token, missing permission, 2FA, account cap, bad standing, invalid immutable advertiser relationship, provider technical error) to recoverable customer-facing states.
- Do not add a Meta platform-owned Parent/Child Business Manager or LOC billing model in this phase.

**Exit criteria:** mocked tests cover the full Meta branch matrix; App Review/access prerequisites are verified; API-assisted Business creation and Ad Account creation are separately tested with explicit approval; Page-manual fallback works.

### Phase 5 — Unified onboarding UI and resume experience

- Extend the existing eligibility panel rather than build a second provider onboarding page.
- Display a distinct setup plan for Google and Meta (because their asset containers differ).
- Display customer-owned vs AdSyntra-MCC relationship clearly.
- Add explicit review/confirm UI; disclose immutable currency/timezone/Meta entity fields.
- Show persistent operation progress, Business created / account created / invitation pending / manual action required / unknown outcome.
- Allow safe resume and refresh discovery.
- Keep Google and Meta results independent when both are selected; one provider's failure must not block the other provider's completed setup.

**Exit criteria:** customer can complete Google, Meta or both; the UI survives reloads and resumes from the persisted operation step.

### Phase 6 — Security, QA and production release gate

- Run backend typecheck/build, frontend lint/build and all onboarding/provider tests.
- Run adapter contract tests with recorded provider response fixtures.
- Test OAuth revocation, missing/declined permissions, expired token, API throttling, invalid business details, 2FA requirement and provider account restrictions.
- Test duplicate confirmations, concurrency, timeouts after provider success, partial operations and safe reconciliation.
- Perform real-provider sandbox/test business validation where permitted; then explicitly approve a real test account. Never use a real customer's assets without informed consent.
- Verify logs contain no access tokens, refresh tokens, app secrets or sensitive OAuth data.
- Verify no campaign, ad, payment method, budget or spend is created by the onboarding provisioning feature.
- Enable provider provisioning flags only for providers whose prerequisites and real verification passed.

**Exit criteria:** both complete journeys work end-to-end, the fallbacks work, no duplicate assets are created by retry, and release evidence is recorded in `docs/unified-ads-platform/plan.md`.

---

## 9. Acceptance criteria — feature is complete only when

### Google automated route

Customer connects Google → discovery confirms no advertiser account → AdSyntra platform MCC passes `validateOnly` → customer reviews and confirms → AdSyntra creates client account → Google Admin invitation is sent → customer accepts → AdSyntra verifies direct account access → onboarding completes.

### Google fallback route

Customer connects Google → platform MCC is absent/ineligible/unavailable → customer completes first-time Google Ads setup → returns to AdSyntra → discovery finds advertiser account → account is selected and onboarding completes.

### Meta automated route

Customer connects Meta → discovery confirms no usable Ad Account → existing customer Business Portfolio is reused OR, if none exists, a suitable Page and app/user approvals allow API creation → customer-owned Business Portfolio is created/verified if needed → customer reviews and confirms Ad Account settings → Ad Account is created/verified → onboarding completes.

### Meta fallback route

Customer connects Meta → no suitable Page or required Business role/ownership/app permission exists → AdSyntra clearly explains the exact manual prerequisite → customer completes it in Meta → returns and refreshes discovery → AdSyntra resumes from the completed step → onboarding completes.

### Shared safety criteria

- No duplicate account or Business Portfolio from repeated clicks/retries.
- Account creation cannot occur without a saved customer confirmation.
- Google invitation failure does not re-create the account.
- Meta Ad Account failure after Business creation does not re-create the Business Portfolio.
- Unknown timeout outcome is reconciled before another create attempt.
- No campaigns, creatives, payment setup, budgets, publishing or advertising spend are initiated.
- Google and Meta provisioning results remain independent within one onboarding run.

---

## 10. Explicit non-goals for this feature

- Meta 2-Tier Parent/Child Business Manager with AdSyntra-owned Line of Credit and client billing.
- API-based Facebook Page creation unless Meta explicitly allowlists AdSyntra and approves the required permission.
- Google root MCC creation through the Google Ads API.
- Customer-owned Google MCC creation automation.
- Campaign/ad/creative creation or publishing.
- Payment method creation, credit lines, billing collection or spend automation.
- Multi-workspace, multi-tenant agency client management, LinkedIn Ads and TikTok Ads.

---

## 11. Official documentation reviewed

All provider behavior should be rechecked against the live docs during implementation, because permissions, access levels, endpoints, limits and API versions can change.

### Google Ads

- Create an account: https://developers.google.com/google-ads/api/docs/account-management/create-account
- Google OAuth web-server flow / offline access: https://developers.google.com/identity/protocols/oauth2/web-server
- Google Ads developer-token sunset: https://developers.google.com/google-ads/api/docs/api-policy/developer-token
- CustomerService / CreateCustomerClient: https://developers.google.com/google-ads/api/reference/rpc/v22/CustomerService/CreateCustomerClient
- CustomerUserAccessInvitationService: https://developers.google.com/google-ads/api/docs/account-management/access-levels

### Meta

- Business Manager API — requirements and create Business Manager: https://developers.facebook.com/docs/business-management-apis/business-manager/get-started/
- Meta 2-Tier Business Manager overview: https://developers.facebook.com/docs/business-management-apis/2tier-bm-solution/
- Meta 2-Tier prerequisites: https://developers.facebook.com/docs/business-management-apis/2tier-bm-solution/get-started/
- Parent Business Manager / Line of Credit requirements: https://developers.facebook.com/docs/business-management-apis/2tier-bm-solution/guides/setup-pbm
- Ad Account creation requirements and API limit: https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/
- Graph API Business `/{user_id}/businesses`: https://developers.facebook.com/docs/graph-api/reference/user/businesses/
- Graph API Business `/{business_id}/adaccount`: https://developers.facebook.com/docs/graph-api/reference/business/adaccount/
- Graph API Page creation restrictions: https://developers.facebook.com/docs/graph-api/reference/user/accounts/
- Business asset access / task roles: https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview/
- Graph API version changelog: https://developers.facebook.com/docs/graph-api/changelog/v27.0

---

## 12. Working agreement for implementation

1. Freeze this architecture as the reference for the Google + Meta account setup feature.
2. Implement one phase at a time without changing the agreed ownership model unless a provider policy makes the chosen path impossible.
3. Before each implementation phase, inspect the current `main` branch and the affected files; do not assume source remains unchanged.
4. Do not rewrite working discovery, OAuth or onboarding components merely to match a new folder naming preference.
5. Add any newly discovered provider limitation to this document and the roadmap before changing code behavior.
6. Accumulate all changes for this feature, execute the agreed checks, then create **one single logical Git commit** when the feature's agreed implementation scope is complete. Do not commit each file/phase separately unless the product owner explicitly changes this instruction.

## 13. Phase 2 API contract — preview and customer confirmation

The first shared provisioning API slice is mounted under the authenticated `/api/onboarding` router.

| Method | Route | Purpose |
|---|---|---|
| POST | `/runs/:runId/provisioning-operations` | Persist a provider setup preview for an owned, active beginner onboarding run after the provider is selected, connected and marked discovered. |
| GET | `/provisioning-operations/:operationId` | Retrieve operation status for the authenticated owning user only. |
| POST | `/provisioning-operations/:operationId/confirm` | Require `{ "confirmed": true }` and persist explicit customer approval. |
| POST | `/provisioning-operations/:operationId/cancel` | Cancel only a preview or known-safe operation for which no provider create has started or succeeded.

The create-preview request accepts only `provider`, `kind`, `idempotencyKey` and a provider-operation-specific `setupSnapshot`. The backend rejects unknown keys and non-string snapshot values, applies basic format validation to currencies, numeric Meta asset IDs and IANA time zones, and defines workflow step keys on the server. The request fingerprint includes the onboarding run ID, provider, operation kind and canonical setup snapshot.

The operation response intentionally omits the Clerk user ID, raw idempotency key and request fingerprint. Operation data is scoped to the authenticated user. A confirmation response explicitly returns `executionStarted: false` and `providerAssetsCreated: false`.

**Execution boundary:** this API currently persists a preview and a customer-approval record only. It does not call provider create endpoints, automatically claim operations, start a background worker, or mutate a campaign, budget, payment method or advertising asset. The synchronous provider adapter re-checks the current OAuth token, actual granted permissions, app access, asset ownership/roles, existing inventory, eligibility and provider limits immediately before every create call. It persists each returned provider resource ID atomically with the completed create step, then re-discovers the resource before marking that step complete.


## 14. Shared execution coordinator and recovery lifecycle

The authenticated operation lifecycle is implemented as a synchronous, user-triggered workflow. It does not depend on a detached background job for the MVP setup flow.

1. **Prepare preview:** validate the authenticated Clerk identity, owned beginner onboarding run, selected provider, completed OAuth connection/discovery and strict provider-specific setup fields. Persist the operation and server-defined step list.
2. **Confirm:** record `customerConfirmedAt` and move the operation from `awaiting_confirmation` to `confirmed`. This action does not call a provider.
3. **Execute:** atomically claim the confirmed operation with a random execution lock token and lease. Re-check current provider readiness in the adapter before any side effect.
4. **Preflight:** rediscover current permissions, identity access, asset inventory, provider roles, existing accounts, Business/Page prerequisites, feature flags, and provider eligibility. Reuse an exact AdSyntra-tagged asset from the same customer where one is found. Do not create a second account when an existing active or restricted account needs reuse/provider resolution.
5. **Create:** send one provider create request. Immediately persist the returned resource ID and the completed create step before continuing.
6. **Provider-specific continuation:** Google sends an Admin invitation to the explicitly selected customer Google identity and verifies the invitation; Meta verifies the Business Portfolio or Ad Account through fresh asset discovery. A verified Meta Ad Account is also saved into AdSyntra's Account Connections inventory.
7. **Complete:** mark the operation complete only after provider-side asset verification succeeds.

### Failure and replay rules

- The database lease prevents two API requests from concurrently executing one operation. A partial unique MongoDB index enforces one unresolved provisioning operation per AdSyntra user across both providers; this matches the single-operation onboarding panel and prevents hidden simultaneous workflows.
- The user/provider/idempotency-key unique index protects request replay. Matching retries reuse the active operation; a different provider or changed setup is rejected until the current operation is completed or safely cancelled.
- Each created asset name includes a non-secret customer-specific marker and operation suffix. AdSyntra uses that marker for later-run reuse and provider-side reconciliation. The marker is not a credential or a substitute for a provider resource ID.
- A known provider rejection can move the operation to `requires_user_action`. After the customer fixes the blocker and acknowledges the retry, only failed/pending steps are re-armed; completed create steps are not repeated.
- Network timeout, process interruption or another ambiguous create result moves the operation to `reconciliation_required`. The reconciliation endpoint only reads the provider inventory and searches the marker. It never sends another create request.
- If the provider confirms the resource exists, the operation records its ID and resumes only the remaining invitation/verification steps. If provider inventory has not converged, the operation remains reconcilable; the UI does not offer a blind create retry.
- If an execution lease expires during a preflight, invitation or verification step, the non-create step is atomically reset and safely rerun under a new lease. If the interrupted step is a create request, the next action is read-only provider reconciliation. The operation is not automatically reclaimed for another create execution.
- Cancellation is atomic against the execution claim and is allowed only before a provider create call can have started or succeeded. An operation with a resource ID, completed create step, active lease or ambiguous create result cannot be discarded.

## 15. Provider adapter behavior and current feature gates

### Google Ads
- The adapter uses the separately encrypted platform MCC OAuth credential, not a customer's Google token, to create a client account under the AdSyntra MCC.
- The operation requires the MCC provisioning setting, complete platform OAuth configuration, recent validation of direct access to an enabled Manager Account, and Google Ads API Basic or Standard access. The project currently reports Explorer; its server-side access gate therefore prevents the create call.
- The customer name is suffixed with a non-secret, customer-specific AdSyntra marker and operation suffix. Preflight searches the MCC hierarchy for that customer's existing tagged client and reuses it rather than creating a duplicate.
- Google documents that API-created client accounts are available only to advertisers with more than USD 1,000 spend and good policy standing. Google may reject account creation for MCC or customer policy eligibility even when the API project access tier is sufficient.
- The customer selects the exact Google identity email for the Admin access invitation. AdSyntra verifies the invitation status under the MCC. The invitee must accept the invitation; Google may require separate multi-party approval by a second administrator, and accepted invitation status can take up to 24 hours to update. The user then reconnects/refreshes Google Ads so the advertiser appears in their Account Connections inventory.
- Existing active customer advertiser accounts discovered from the customer's identity block new-account creation and should be reused instead.

### Meta
- Both `META_BUSINESS_CREATION_ENABLED` and `META_AD_ACCOUNT_CREATION_ENABLED` default to false. The adapter still re-reads actual granted user permissions and fresh asset inventory; requested Login for Business scopes are not treated as proof that Meta granted them. Meta's current Business Management documentation requires the appropriate Marketing API access level and `business_management` permission for both the app and the user; some use cases require Advanced Access.
- Business Portfolio creation requires no existing accessible Business Portfolio, a selected Facebook Page with MANAGE access, `business_management`, `pages_show_list`, `ads_management`, a supported vertical and an explicit customer-approved setup snapshot. The API call uses the customer's user token and creates a customer-owned Business Portfolio.
- Ad Account creation requires Business Admin access to the selected Portfolio, a Page verified as owned by that Business Portfolio with MANAGE access, no existing active or restricted Ad Account requiring reuse/provider resolution, and available Business account-creation capacity.
- After creation, the adapter re-discovers and verifies the Business Portfolio or active Ad Account. The Ad Account is added to AdSyntra's saved Meta Account Connections inventory.
- Meta's Graph API expects a numeric timezone ID. The current adapter has an explicit allowlist mapping only `Asia/Kolkata` and `Asia/Calcutta` to ID 71. Any other timezone is blocked before a create request; no offset-based guessing is allowed.
- Creating a Business Portfolio and creating an Ad Account remain separate operations and separate approvals. Neither operation adds a payment method or starts advertising.

**External readiness remains separate from source implementation:** Meta Development Mode / unavailable verification documentation and Google Explorer access continue to block external-customer/live account creation. Do not enable either provider flag based solely on the presence of this adapter code.
