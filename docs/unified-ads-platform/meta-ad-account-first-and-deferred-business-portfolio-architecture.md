# AdSyntra — Meta Ad Account-First Workflow and Deferred Business Portfolio Architecture

**Status:** Updated implementation direction — Ad Account-only active scope  
**Research checked:** 3 December 2026

## 1. Decision summary

### Active implementation: Meta Ad Account only

The active Meta workflow is limited to the customer's advertising account:

1. Connect the Meta identity.
2. Discover accessible Ad Accounts through GET /me/adaccounts.
3. Select one Ad Account.
4. Read its status, granted user tasks, Business relationship when returned, and campaign-relevant inventory such as Pixels/Datasets exposed through that account.
5. Verify whether the selected Ad Account reports a Business relationship.
6. If no Business relationship is returned, allow the user to supply a target Business Portfolio ID and review an explicit claim-ownership preview.
7. Submit a claim only after explicit confirmation and only where Meta's API and permissions allow it.
8. Persist CONFIRMED or PENDING; re-read the selected Ad Account relationship before showing verified success.
9. If blocked or unsupported, preserve the Ad Account connection and provide clear manual fallback instructions.

The active UI must not provide full Business Portfolio management. Do not list/manage Business Portfolios, Pages, Instagram business assets, Business-owned Pixels, Business creation, Business asset assignment, or Business Portfolio provisioning. Campaign setup uses only assets available through the selected Ad Account.

### Deferred: full Business Portfolio integration

Preserve the architecture below for future implementation. Do not call Business Portfolio discovery endpoints or expose those workflows in the active Ad Account-only experience. The only current exception is the minimal Business ID supplied by the user as the target of an Ad Account claim; this is not full Business Portfolio discovery.

## 2. Ownership vs access — critical distinction

Meta's POST /{business_id}/owned_ad_accounts operation is a claim/ownership operation, not a generic reversible "connect" toggle.

Meta documents:
- The requester must be an Admin of the Business that is claiming the Ad Account.
- An Ad Account managed outside a Business Portfolio can be claimed for the Business.
- If the requester is an Ad Account Admin, Meta can immediately approve the claim and return access_status=CONFIRMED.
- If the requester lacks the required Ad Account permission, Meta can send an ownership request to the Ad Account admins and return access_status=PENDING.
- A confirmed owner account cannot simply be removed through the documented business ad-account removal operation.
- Ad Account Groups cannot be claimed; Creative Accounts are not claimable.
- Meta documents an eligibility error for personal Ad Accounts without any activity history and recommends creating a new Ad Account inside the Business instead.
- Duplicate/ambiguous claim attempts must not be retried blindly.

Therefore label this action **Claim ownership into Business Portfolio**, not simply "Connect". Explain the consequence before confirmation.

If the Ad Account is already owned by another Business, do not attempt to claim it into a second Business. Agency/client use may require Meta's separate partner/business access-sharing flow, which belongs to the deferred module.

## 3. Active Ad Account-only architecture

    Meta OAuth identity
           |
           v
    GET /me/adaccounts
           |
           v
    Ad Account selection
           |
           +--> GET /act_<ID>?fields=id,name,account_status,business{id,name}
           |
           +--> GET /act_<ID>/adspixels
           |
           v
    Business relationship status
           |
           +--> business{id,name} present --> relationship reported
           |
           +--> business absent --> not returned / potentially unlinked
                                          |
                                          v
                            User supplies Business Portfolio ID
                                          |
                                          v
                              Explicit claim preview + consent
                                          |
                                          v
                 POST /<BUSINESS_ID>/owned_ad_accounts
                      adaccount_id=act_<AD_ACCOUNT_ID>
                                          |
                            +-------------+-------------+
                            |                           |
                       CONFIRMED                     PENDING
                            |                           |
                    Re-read account              Await admin approval
                    relationship                 Do not report linked
                            |                           |
                            +---------- refresh --------+

### Active data model

    type MetaBusinessRelationshipStatus =
      | "linked"
      | "not_linked"
      | "claim_pending"
      | "claim_confirmed_unverified"
      | "permission_missing"
      | "unsupported"
      | "unable_to_verify";

    interface MetaAdAccountBusinessRelationship {
      adAccountId: string; // numeric ID, normalized without act_ prefix
      status: MetaBusinessRelationshipStatus;
      businessId: string | null;
      businessName: string | null;
      claimRequestStatus: "CONFIRMED" | "PENDING" | null;
      checkedAt: string | null;
      message: string;
    }

Rules:
- A missing business field is not proof that an account is claimable. Treat it as "not returned" until the current API contract and account type establish otherwise.
- Permission, authentication, rate-limit and network errors must remain distinct from a successful response with no Business relationship.
- Do not infer that a Business Portfolio is absent globally.
- PENDING is a pending ownership request, not a completed link.
- CONFIRMED must be followed by a fresh Ad Account read before displaying verified relationship status.
- After a timeout during POST, do not replay automatically. Reconcile first.

## 4. Active API endpoints and permissions

Use the configured Graph API version and the connected user's Meta OAuth token. Keep tokens server-side.

### 4.1 Discover accessible Ad Accounts

GET /{version}/me/adaccounts?fields=id,name,account_status,currency,timezone_name,timezone_id,business{id,name}

Purpose: discover accounts accessible to the identity and read the Business relationship where Meta returns it.

### 4.2 Refresh one Ad Account relationship

GET /{version}/act_<AD_ACCOUNT_ID>?fields=id,name,account_status,business{id,name}

A populated business relationship is evidence of a returned relationship. A missing field is only "not returned" unless the current API contract supports a stronger conclusion. Permission/API errors mean unable to verify.

### 4.3 Claim an eligible Ad Account

POST /{version}/<BUSINESS_ID>/owned_ad_accounts

Form parameter:
- adaccount_id=act_<AD_ACCOUNT_ID>

Documented result:
- access_status=CONFIRMED: claim immediately approved.
- access_status=PENDING: ownership request awaits Ad Account admin action.

Prerequisites:
- Connected user must be Admin of the target Business.
- Immediate approval requires Ad Account Admin access.
- App must have appropriate Marketing API access and business_management permission; the user token must have the necessary Business and Ad Account access.
- Meta may require 2FA or provider-side review.
- Account type and account history can make the account unclaimable.

Do not use this endpoint to claim an account already owned by another Business. Do not call it from a GET/read-only route.

### 4.4 Campaign-usable Pixel inventory

GET /{version}/act_<AD_ACCOUNT_ID>/adspixels?fields=id,name

Only this selected-account inventory feeds the active Campaign Creation Pixel selector. Business Portfolio-only Pixels are outside the active workflow until the future module is implemented.

## 5. Claim UX and safety

Before claim, show:
- Selected Ad Account name and ID.
- Target Business Portfolio ID supplied by the customer.
- Warning that this is an ownership claim and the account will be managed under that Business if confirmed.
- Warning that confirmed ownership is not a simple reversible connection.
- Explicit acknowledgement checkbox and separate final confirmation action.

Numeric ID validation is syntax validation only; it does not prove that the Business exists or that the user is its Admin.

### Result handling

| Provider result | AdSyntra state | Customer message |
|---|---|---|
| CONFIRMED | claim_confirmed_unverified until refresh | Meta accepted the claim. Refreshing the account relationship. |
| PENDING | claim_pending | Meta sent an ownership request. A Business/Ad Account admin must approve it in Meta. |
| Missing/unknown status | unable_to_verify | Meta returned an unclear result. Do not retry automatically; refresh and check Meta notifications. |
| Permission denied | permission_missing | Business Admin rights are required on the target Business; Ad Account Admin access is needed for immediate approval. |
| Already owned by another Business | unsupported/manual fallback | Do not attempt a second ownership claim; use the appropriate Meta access-sharing process. |
| Creative Account / Ad Account Group | unsupported | This account type cannot be claimed through the documented endpoint. |
| Inactive personal account with no history | unsupported | Meta does not allow migration; create a new Ad Account inside the Business manually. |
| 2FA / review / restriction | requires_user_action | Complete the provider action in Meta, then refresh. |
| Timeout after POST | unable_to_verify | Claim outcome is unknown. Reconcile before any further claim attempt. |

Manual fallback should direct the user to Meta Business Settings and, for PENDING, to the Ad Account admin's Meta notification/Ads Manager approval flow. Never show "linked" until a fresh account read verifies it.

## 6. Active codebase exclusions

Keep:
- Meta OAuth and /me/adaccounts discovery.
- Selected Ad Account status and user-task checks.
- Selected-account Pixel inventory.
- Read-only Business relationship check.
- Explicit claim preview/confirm/execute/reconcile workflow.
- Existing Google Ads workflow unchanged.

Exclude from active Meta execution/UI:
- /me/businesses and Business Portfolio inventory.
- Business-owned/client Pages and Instagram assets.
- Business Portfolio Pixel/Dataset discovery.
- Business Portfolio creation and Ad Account creation under a Business.
- Business asset assignment and sharing.
- Any automatic claim without explicit approval.

Before removing existing Business Portfolio code, inspect every active consumer and campaign dependency. Move reusable logic to a clearly separated future module or keep it behind an explicitly disabled feature flag. Do not leave old routes callable from active UI.

## 7. Deferred full Business Portfolio integration — future technical reference

This is a future module, not part of the current active workflow.

### 7.1 Future architecture

1. Discover Business Portfolios accessible to the identity.
2. Classify relationships as owned, client/shared or other access; do not conflate access with ownership.
3. Discover owned/shared Pages, Instagram business assets, Pixels/Datasets, catalogs and other supported assets.
4. Show ownership and access source separately.
5. Verify relationships to the selected Ad Account using documented read edges only.
6. For relationship changes, require explicit consent and use the correct asset-specific mutation.
7. Preserve partial discovery and permission-specific states.

### 7.2 Future endpoints inventory

| Purpose | Graph API endpoint (version omitted) | Notes |
|---|---|---|
| List businesses | GET /me/businesses | Requires business_management access. |
| Read Business details | GET /{business-id}?fields=id,name,verification_status,permitted_roles | Verify current field support. |
| Owned Ad Accounts | GET /{business-id}/owned_ad_accounts | Business Asset guide documents inventory; validate current version support. |
| Pending owned Ad Accounts | GET /{business-id}/pending_owned_ad_accounts | Reconciliation where supported. |
| Client/shared Ad Accounts | GET /{business-id}/client_ad_accounts | Validate current edge and permissions. |
| Owned Pages | GET /{business-id}/owned_pages | Business-owned Pages. |
| Client Pages | GET /{business-id}/client_pages | Shared Pages. |
| Owned Instagram assets | GET /{business-id}/owned_instagram_assets | Preserve Business Asset ID separately from Instagram User ID. |
| Client Instagram assets | GET /{business-id}/client_instagram_assets | Shared Instagram access. |
| Business Pixels/Datasets | GET /{business-id}/adspixels | Business inventory; does not prove selected Ad Account availability. |
| Selected-account Pixels | GET /act_<id>/adspixels | Campaign-usable selected-account inventory. |
| Page relationship evidence | GET /act_<id>/promote_pages | Previously promoted Pages only; absence is not universal incompatibility. |
| Pixel sharing mutation | POST /{pixel-id}/shared_accounts | Changes access; never use for read-only verification. |
| Remove Pixel sharing | DELETE /{pixel-id}/shared_accounts | Access mutation; require explicit consent. |
| Assign Ad Account tasks | POST /act_<id>/assigned_users | Admin permission; mutation. |
| Read assigned users | GET /act_<id>/assigned_users | Read-only roster where supported. |

### 7.3 Future permissions

Validate actual granted scopes and current app access level:
- business_management: Business Portfolio and business asset management.
- ads_management: Ad Account management and supported business asset operations.
- ads_read: advertising data and Pixel/Dataset inventory.
- pages_show_list: discover Pages visible to the identity.
- pages_read_engagement: additional Page information where permitted.
- instagram_basic: basic Instagram identity information where exposed.

Some operations require Advanced Access, App Review, Business Verification, app-business association, Business Admin or asset-specific admin tasks. Requested OAuth scopes are not proof of granted access.

### 7.4 Future setup and verification

1. Confirm Meta App Live mode and required Advanced Access/App Review.
2. Confirm Business Management API access and Graph API version.
3. Connect an authorized Meta identity.
4. Read /me/permissions and show granted scopes.
5. Read /me/businesses; distinguish empty success from permission/error.
6. Discover owned and shared asset edges separately.
7. Read selected Ad Account relationships and asset inventories.
8. Preview every ownership/access mutation.
9. Require explicit user confirmation.
10. Execute through an idempotent operation record.
11. Re-read the relationship; never infer success only from mutation response.
12. Preserve pending, denied, unsupported and ambiguous outcomes with manual fallback.

### 7.5 Future relationship model

Keep separate:
- Ownership: which Business owns the asset.
- Access: which Business/person can use it and with which tasks.
- Campaign availability: whether the selected Ad Account's own campaign-facing inventory exposes it.
- Verification: whether the relationship was read successfully or is unknown.

A Business Portfolio Pixel being visible does not prove it is usable by the selected Ad Account. Campaign Creation must use selected-Ad-Account inventory.

## 8. Official Meta references

- Ad Account asset management, claim accounts and view owned accounts: https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/ad-accounts/
- Graph API Ad Account reference: https://developers.facebook.com/docs/graph-api/reference/ad-account/
- Business Owned Ad Accounts edge: https://developers.facebook.com/docs/graph-api/reference/business/owned_ad_accounts/
- Business Asset Management overview and tasks: https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview
- Business Management API getting started: https://developers.facebook.com/docs/business-management-apis/business-manager/get-started/

**Implementation caveat:** Meta's Business Asset guide and current Graph API reference can differ on GET support for owned Ad Accounts. Validate read edges against the app's actual Graph API version and production permissions. The claim POST is documented, but it is an ownership change requiring eligibility checks and explicit consent.
