# AdSyntra — Meta Business Portfolio + Ad Account Relationship Workflow

**Status:** Active implementation specification  
**Research checked:** 3 December 2026  
**Current app Graph API default:** v26.0 (from `META_GRAPH_API_VERSION`; keep configurable and validate against Meta app access before release)

## 1. Product decision

Provider Settings must show the existing **Business Portfolio inventory and its discovered assets**, not hide them behind an Ad Account-only view. The user may have several Business Portfolios and several Ad Accounts. AdSyntra must help them select the Portfolio they want to work with and then explain whether the currently selected Ad Account belongs to it, already has agency access through it, is unconnected, or is owned by a different Business.

Keep these ideas separate:

- **Meta identity connection:** which Facebook identity authorized AdSyntra.
- **Business Portfolio:** a business container the identity can access.
- **Ad Account:** the selected advertising account used to create campaigns.
- **Ownership:** the Business that owns the Ad Account.
- **Agency/partner access:** a Business that can use an Ad Account owned by another Business.
- **Asset inventory:** Pages, Instagram business assets, Pixels/Datasets and other assets surfaced through a Business.
- **Campaign availability:** whether the selected Ad Account's own campaign-facing API edge returns an asset.

Showing an asset in a Business Portfolio does not prove that it can be selected in a campaign under the current Ad Account. Keep that relationship check visible.

## 2. Provider Settings UX

### 2.1 Show Business Portfolios and their assets

Show all Business Portfolios returned to the connected identity. Keep the previous asset sections:
- Business Portfolios.
- Facebook Pages discovered through accessible identity/Business Portfolio relationships.
- Instagram identities discovered through Pages and Business Portfolio owned/client asset relationships.
- Pixels/Datasets discovered through Business Portfolios and selected Ad Account inventory.

Deduplicate the same Page, Instagram profile or Pixel by its canonical ID, retaining its discovery sources instead of presenting it as multiple unrelated assets. Keep the Business Portfolio ID and the asset's source where the API exposes it.

The Business Portfolio selector is a **workspace context choice**; it does not automatically change Meta ownership or access. The user chooses which Portfolio they want AdSyntra to use for this setup.

### 2.2 Compare the selected Ad Account to the chosen Business Portfolio

For the selected Business Portfolio, show a clear relationship result:

| Status | Meaning | Recommended action |
|---|---|---|
| `owned_by_selected_business` | The selected Ad Account's live `business{id,name}` points to this Portfolio. | Continue. |
| `agency_access` | The selected account appears in this Business's `/owned_ad_accounts` inventory with `access_type=AGENCY`. It has access, but is not necessarily the owner. | Continue with the existing partner access; do not claim ownership. |
| `not_connected` | A live Ad Account read returned no owning Business, and a successful read of the chosen Business's `/owned_ad_accounts` inventory did not return this Ad Account. | Offer a one-time ownership claim only when the user is a Business Admin. Also offer switching to another Ad Account already owned by the chosen Portfolio. |
| `owned_by_another_business` | The Ad Account's live `business{id,name}` points to a different Portfolio and the chosen Business's `/owned_ad_accounts` inventory does not show this account as `AGENCY`. | Do not claim/move the account. Show the current owner and offer to switch to an Ad Account already owned by the chosen Portfolio. Partner access can be requested by the owner/admin in Meta. |
| `unable_to_verify` | A required read failed, permission is missing, or the API response was ambiguous. | Do not offer a claim. Ask the user to refresh, reconnect or verify in Meta. |
| `not_selected` | No Ad Account is selected. | Ask the user to select an Ad Account first. |

Never infer a Business Portfolio relationship just because a Page or Instagram profile appears in that Portfolio.

### 2.3 Switch Ad Account

The account selector already lists Ad Accounts discovered through the connected Meta identity. When the user chooses a Business Portfolio, find discovered Ad Accounts whose saved Meta `business{id,name}` relation matches that Portfolio.

A switch:
1. Saves the chosen Ad Account as the active Meta Ad Account in AdSyntra.
2. Does not change ownership or access in Meta.
3. Refreshes the selected Ad Account checks, including its Business owner, Pages relationship, connected Instagram identities, and account-scoped Pixel inventory.

Do not call this “Switch Meta account”: the Facebook login stays the same; only the active advertising account changes.

If no matching Ad Account is in the current discovered inventory, tell the user to refresh Meta accounts or ask the Portfolio Admin for access. Do not invent a matching account.

## 3. Ownership claim — high-risk, explicit action only

Meta's `POST /{business_id}/owned_ad_accounts` is a one-time **ownership claim**, not a reversible “connect” toggle. Meta's Ad Account guide says that once claimed, the account can only be managed in that Business. A claim must therefore be presented as a consequential ownership operation.

### Eligibility check

Offer the claim only when all of the following are true:
1. A Meta Ad Account is selected.
2. A live GET of `/act_<AD_ACCOUNT_ID>?fields=id,name,business{id,name}` succeeded.
3. The Ad Account response did not return an owning Business.
4. A successful GET of `/<BUSINESS_ID>/owned_ad_accounts` did not return the selected Ad Account with `access_type=AGENCY` or `OWNER`.
5. The target Business was returned through `/me/businesses` and its `permitted_roles` includes `ADMIN`.
6. The account ID is normalized to `act_<numeric_id>`.

If any required read fails, set `unable_to_verify` and do not offer claim. A cached/no-owner value is not enough.

### Confirmation UI

Before the POST, show:
- Selected Ad Account name and ID.
- Target Business Portfolio name and ID.
- A clear warning: this is an ownership claim, not a temporary link. A confirmed claim makes the account managed by that Business.
- The possibility of `PENDING` approval by an Ad Account Admin.
- A separate final action such as **“I understand — confirm claim”** and a Cancel action.

Do not trigger the claim on dropdown selection, account refresh, page load or any other implicit action.

### Server-side execution

The server must:
1. Authenticate the AdSyntra user and load the currently selected Meta Ad Account from the database. Do not trust an Ad Account ID supplied by the browser.
2. Re-fetch `/me/businesses` and verify that the requested target Business is returned with `ADMIN` in `permitted_roles`.
3. Re-read the selected Ad Account's `business{id,name}` and verify it has no owner.
4. Re-read `/<BUSINESS_ID>/owned_ad_accounts` and verify that the selected Ad Account is not already listed with `access_type=AGENCY` or `OWNER`.
5. Only then POST to `/{BUSINESS_ID}/owned_ad_accounts` with `adaccount_id=act_<AD_ACCOUNT_ID>`.
6. Treat `access_status=CONFIRMED` as a provisional response until a follow-up Ad Account read verifies `business.id === targetBusinessId`.
7. Treat `access_status=PENDING` as pending, never as connected.
8. If Meta returns error 3936 (a claim was already attempted), show a pending/previously submitted message and do not send another POST.
9. If the request times out or the response is ambiguous, do not retry automatically. Reconcile through a fresh read and Meta Business notifications first.

### Result states

| Meta result | AdSyntra result |
|---|---|
| `CONFIRMED` and follow-up read points to target Business | `owned_by_selected_business` |
| `PENDING` | `claim_pending`; wait for Ad Account Admin approval in Meta |
| `CONFIRMED` but follow-up read has not caught up | `unable_to_verify`; refresh before further action |
| Owner points to a different Business | `owned_by_another_business`; no claim attempt |
| Unknown Meta status / conflicting reads | `unable_to_verify`; never mark connected or auto-retry |
| 3936 / ambiguous POST result | `claim_pending` or `unable_to_verify`; never auto-retry |
| Permission, account-type or Meta restriction | Show exact provider error/manual fallback; do not misreport as unlinked |

Meta documents that an Ad Account Admin can receive immediate confirmation, while an eligible Business Admin without the required Ad Account permission may trigger a pending request to the Ad Account Admin. Creative Accounts and Ad Account Groups are not claimable. Meta also documents eligibility restrictions for personal Ad Accounts without activity history. The API/app must handle Meta's actual error response rather than assuming every unowned account can be claimed.

## 4. Read-only Business Portfolio asset inventory

Use the configured Graph API version and the connected Meta token, with the token kept on the backend.

| Purpose | Endpoint | Notes |
|---|---|---|
| Business Portfolios visible to identity | GET `/me/businesses?fields=id,name,verification_status,permitted_roles` | Requested/granted `business_management` must be checked. |
| Account's owning Business | GET `/act_<id>?fields=id,name,business{id,name}` | Authoritative owner relationship returned by the Ad Account. |
| Business Ad Account access inventory | GET `/<business-id>/owned_ad_accounts?fields=id,account_id,name,account_status,access_type` | Returns accounts the Business can access; `access_type` distinguishes `OWNER` and `AGENCY`. |
| User-accessible Pages | GET `/me/accounts` | Read Page identity/tasks and linked Instagram fields where permitted. |
| Business-owned Pages | GET `/<business-id>/owned_pages` | Business-owned asset inventory. |
| Business client/shared Pages | GET `/<business-id>/client_pages` | Shared Page access. |
| Business-owned Instagram assets | GET `/<business-id>/owned_instagram_assets` | Normalize `ig_user_id` separately from Business Asset `id`. |
| Business client Instagram assets | GET `/<business-id>/client_instagram_assets` | Shared Instagram access. |
| Business Pixels/Datasets | GET `/<business-id>/adspixels` | Business inventory; not proof of selected Ad Account availability. |
| Selected-account Pixels/Datasets | GET `/act_<id>/adspixels` | Campaign Creation's active Pixel selector source. |
| Previously promoted Pages | GET `/act_<id>/promote_pages` | Historical promoted-Page relationship only; absence is not universal incompatibility. |

Keep Pages/Instagram/Pixel inventories deduplicated. Preserve source details. A Business Portfolio Pixel being visible must not automatically make it available in Campaign Creation; that selector continues using the selected Ad Account's own `/adspixels` inventory.

For Facebook Pages, the selected Ad Account's `/promote_pages` edge only shows Pages previously promoted under that account. Do not interpret an absent Page as proof that it cannot be selected for a new campaign. The current Ads Manager Ad → Identity Page selector remains the final check.

## 5. Permissions and app access

Inspect `/me/permissions` and show actual granted scopes, not merely requested OAuth permissions.

Relevant scopes used by the discovery flow:
- `business_management`: Business Portfolio and business asset discovery/management.
- `ads_management`: advertising account and supported Business asset operations.
- `ads_read`: read-only advertising data and Pixel/Dataset inventory.
- `pages_show_list`: Pages visible to the connected identity.
- `pages_read_engagement`: additional Page information where permitted.
- `instagram_basic`: basic Instagram identity information where exposed.

Meta Business-to-Business access endpoints are separately documented, but Meta states access to those endpoints is limited for some apps. Do not assume an app can request partner access programmatically. In the current UX, if an Ad Account is owned by another Business, show the owner and offer an account switch; direct the customer to request partner access from the owner/admin through Meta when appropriate.

The repo currently defaults to Graph API v26.0 via `META_GRAPH_API_VERSION`. Meta's live developer documentation at research time shows v27.0. Do not blindly bump the app version. Confirm the app's supported version, Login for Business configuration, permissions, Advanced Access/App Review, Business verification and actual endpoint behaviour in a Meta test Business before release.

## 6. Code boundaries and Google Ads

Keep Google Ads account discovery, selection and campaigns unchanged.

For Meta:
- Keep OAuth and `/me/adaccounts` discovery.
- Keep the Business Portfolio and asset inventory in Provider Settings.
- Keep selected Ad Account status/tasks and relationship checks.
- Keep selected-account Pixel inventory for Campaign Creation.
- Keep claim ownership behind a backend endpoint, Admin check and a separate explicit UI confirmation.
- Keep Business-to-Business partner access as a separate Meta workflow; do not label agency access as ownership.
- Never show Pending as connected.

## 7. Official Meta references

- Ad Account Asset Management (claim accounts, pending requests, view owned accounts): https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/
- Business-to-Business Functions (request/accept partner access and access limitations): https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/business-to-business/
- Graph API Ad Account reference: https://developers.facebook.com/docs/graph-api/reference/ad-account/
- Business Owned Ad Accounts edge: https://developers.facebook.com/docs/graph-api/reference/business/owned_ad_accounts/
- Business Asset Management overview: https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview

**Release gate:** The claim endpoint and the Business `/<business-id>/owned_ad_accounts` inventory have not been tested with this Meta app, its granted permissions or a real test Business. Run unit tests, API tests, frontend lint/build, and a controlled Meta test-account walkthrough before merging.

## 8. Optional Business Portfolio ownership and migration eligibility

A Business Portfolio is an optional organization layer for AdSyntra's basic Meta Ads workflow. The essential connection is an accessible Meta Ad Account with the required advertising permissions. Do not block campaign workflows solely because the selected Ad Account is not owned by a Business Portfolio or has not been claimed. The Portfolio inventory and relationship panel are useful for asset organization, ownership visibility and optional account-management workflows.

Ownership claims remain explicit and optional. If Meta returns Graph API error `3994` with subcode `1690113`, classify the account as `NOT_ELIGIBLE_FOR_MIGRATION`. This means Meta will not migrate that personal Ad Account because it has no advertising activity history. Do not automatically retry the same Ad Account/Business Portfolio claim. Explain that the user may continue using the existing Ad Account in AdSyntra when their Meta permissions allow. Only if they specifically want a Business-owned account should they create a new Ad Account inside the selected Business Portfolio (Meta Business Settings → Accounts → Ad Accounts → Add → Create a new ad account), then refresh available Meta accounts and select that new account. Keep this eligibility result separate from transient, permission, authentication, pending and ambiguous claim errors.


## 9. Beginner onboarding: Ad Account first, Business Portfolio optional

The beginner Meta setup path must prioritize reuse of an accessible active Ad Account. If one is found, mark the provider account as available even when Business Portfolio discovery is unavailable or returns an incomplete inventory. Do not require `business_management`, Business Portfolio ownership, or an ownership claim to continue with an existing Ad Account. The campaign builder separately checks the selected Facebook Page and campaign-specific resources through its server-side prerequisite validation.

If no active Ad Account is found, the beginner guide should:
- Verify `pages_show_list` and `ads_management` permissions, and discover a Page with `ADVERTISE` or `MANAGE` access.
- If there is no Page with known advertising access, ask the user to create a Page or request the appropriate Page permissions.
- Otherwise, direct the user to Meta Ads Manager using the same Facebook identity to finish setting up a personal Ad Account or request access to an existing account.
- Ask the user to return and refresh account discovery, then select the account.
- Explain that payment setup is completed with Meta before ads can run, while Instagram identity, Pixel/Dataset and WhatsApp are needed only for campaign choices that use them.

Business Portfolio creation, Business-owned Ad Account creation, and Ad Account ownership claims remain optional advanced workflows. A failure in Business Portfolio asset discovery must not override the ready state of an already-discovered active Ad Account. Google Ads onboarding remains unchanged.
