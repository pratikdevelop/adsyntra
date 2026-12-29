# Campaign Builder validation refactor plan

## Review scope

- Target source: `frontend/src/app/dashboard/campaigns/new/page.tsx` (the active Dashboard → Create Campaign route on `feature/ai-campaign-setup`). The current conversation has no attached file; the only saved `page.tsx` is the template picker, so this plan targets the live builder route.
- Inventory: 135 error-producing `setError(...)` calls across the five requested validators, plus five `setError("")` success resets.
- Add `CampaignFieldKey`, `FieldErrors`, a ref registry and `InlineFieldError` in `frontend/src/features/campaign-builder/campaign-builder-field-errors.tsx`.
- Use `fieldRefs.current.<key>` as the focus/scroll ref for each field or composite control. MUI `TextField` roots and non-TextField group wrappers will register refs; `InlineFieldError` will render immediately below non-TextField controls.
- Keep API/network, connection, account capability/lookup and backend-support blockers in the top-level `error` alert. Do not modify payload construction, capability decisions, or provider validation predicates.
- On invalid validation, retain field errors, increment `submitAttemptCount`, record the first invalid key in step order, then scroll/focus its ref. Clear only the edited field with `clearFieldError(key)`.

## Mapping inventory

Ref convention: `fieldRefs.current.<key>`. Keys not currently present in the page will be introduced as `CampaignFieldKey`; each ref will attach to the input or its enclosing control group. `GLOBAL` means a non-field blocker that stays in the top-level alert and has no field ref. `RESET` is a success-path `setError("")`, not a validation error.

### `validateBasics`

| Source line | Existing `setError(...)` | `CampaignFieldKey` → ref |
|---:|---|---|
| 9108 | Select Google Ads, Meta Ads, or both connected platforms. | `platforms` → `fieldRefs.current.platforms` (platform selector group) |
| 9116 | Select an active advertising account for every chosen platform. | `googleAccountId` / `metaAccountId` → corresponding account selector refs (first missing selected provider in the UI order) |
| 9128 | Selected Google Ads account differs from the account resolved for this AI draft. | `googleAccountId` → `fieldRefs.current.googleAccountId` |
| 9138 | Selected Meta Ad Account differs from the account resolved for this AI draft. | `metaAccountId` → `fieldRefs.current.metaAccountId` |
| 9142 | Enter a campaign name. | `campaignName` → `fieldRefs.current.campaignName` |
| 9146 | Enter your business name. | `businessName` → `fieldRefs.current.businessName` |
| 9150 | Select a campaign objective. | `objective` → `fieldRefs.current.objective` |
| 9158 | Enter a valid website URL, including https://. | `websiteUrl` → `fieldRefs.current.websiteUrl` |
| 9162 | `setError("")` | `RESET` |

### `validateMetaPageIdentityStep`

| Source line | Existing `setError(...)` | `CampaignFieldKey` → ref |
|---:|---|---|
| 9179 | Select a Facebook Page returned by your connected Meta account. | `metaPageId` → `fieldRefs.current.metaPageId` |
| 9190 | Selected Facebook Page does not include the ADVERTISE task. | `metaPageId` → `fieldRefs.current.metaPageId` |
| 9196 | `setError("")` | `RESET` |

### `validatePlatformSettings`

| Source line | Existing `setError(...)` | `CampaignFieldKey` → ref / disposition |
|---:|---|---|
| 9206 | Enter a Google Ads average daily budget greater than zero. | `googleDailyBudget` → `fieldRefs.current.googleDailyBudget` |
| 9214 | Enter a Google Ads campaign total budget greater than zero. | `googleCampaignTotalBudget` → `fieldRefs.current.googleCampaignTotalBudget` |
| 9222 | Google campaign total budgets require a start date and an end date later than the start date. | `googleDateRange` → `fieldRefs.current.googleDateRange` (start/end date group) |
| 9234 | Portfolio bidding is available only for automated Search and Shopping campaigns. | `googleBiddingMode` → `fieldRefs.current.googleBiddingMode` |
| 9244 | Enter an existing Google portfolio bidding strategy resource name. | `googlePortfolioStrategyResourceName` → `fieldRefs.current.googlePortfolioStrategyResourceName` |
| 9251 | Declare whether the Google campaign contains EU political advertising. | `googleEuPoliticalStatus` → `fieldRefs.current.googleEuPoliticalStatus` |
| 9263 | Enter a valid Google Custom Conversion Goal resource name. | `googleCustomConversionGoalResourceName` → `fieldRefs.current.googleCustomConversionGoalResourceName` |
| 9274 | Google campaign end date must be later than its start date. | `googleDateRange` → `fieldRefs.current.googleDateRange` |
| 9303 | One or more Google location or language selections are invalid or no longer belong to the selected Google Ads account. | `googleLocationTargets` / `googleLanguageTargets` → their selector-group refs; use the first invalid resource in the existing validation order |
| 9328 | Google remarketing lists must use user-list resource names. | `googleAdGroupUserLists` → `fieldRefs.current.googleAdGroupUserLists` |
| 9339 | Performance Max and Demand Gen audience signals must use Audience resource names. | `googleAudienceSignals` → `fieldRefs.current.googleAudienceSignals` |
| 9349 | Google local store visit goals should use Performance Max. | `googleCampaignType` → `fieldRefs.current.googleCampaignType` |
| 9364 | Select a Merchant Center account linked to the selected Google Ads customer. | `googleMerchantCenterId` → `fieldRefs.current.googleMerchantCenterId` |
| 9375 | Select at least one Demand Gen channel. | `googleDemandGenChannels` → `fieldRefs.current.googleDemandGenChannels` |
| 9386 | Select an accepted Hotel Center account linked to the selected Google Ads customer. | `googleHotelCenterId` → `fieldRefs.current.googleHotelCenterId` |
| 9392 | Enter a positive Hotel CPC bid ceiling. | `googleHotelBidCeiling` → `fieldRefs.current.googleHotelBidCeiling` |
| 9396 | Enter a Hotel Ad Group name. | `googleHotelAdGroupName` → `fieldRefs.current.googleHotelAdGroupName` |
| 9400 | Choose a target country and language for the Hotel campaign. | `googleHotelTargetCountry` / `googleHotelLanguage` → respective refs |
| 9412 | Enter at least one Hotel Center property ID, or choose All hotels. | `googleHotelPropertyIds` → `fieldRefs.current.googleHotelPropertyIds` |
| 9427 | Google App identity validation message (`appIdentity.message`). | `googleAppIdentity` → `fieldRefs.current.googleAppIdentity` (app ID/store group) |
| 9434 | App pre-registration is available for Google Play apps; select Google Play Store. | `googleAppStore` → `fieldRefs.current.googleAppStore` |
| 9445 | App engagement requires an existing Google Audience resource name. | `googleAppEngagementAudienceResource` → `fieldRefs.current.googleAppEngagementAudienceResource` |
| 9460 | Add at least one eligible conversion action resource. | `googleAppSelectiveConversionActions` → `fieldRefs.current.googleAppSelectiveConversionActions` |
| 9470 | Enter the target CPA / CPI required by the selected App campaign goal. | `googleAppTargetCost` → `fieldRefs.current.googleAppTargetCost` |
| 9479 | Enter a positive target ROAS for the selected App campaign goal. | `googleAppTargetRoas` → `fieldRefs.current.googleAppTargetRoas` |
| 9486 | Choose a performance goal supported by the selected Google campaign type. | `googlePerformanceGoal` → `fieldRefs.current.googlePerformanceGoal` |
| 9504 | For Target Impression Share, enter a target between 1 and 100 and a positive maximum CPC bid ceiling. | `googleImpressionSharePercent` / `googleImpressionShareMaxCpc` → corresponding refs |
| 9518 | Target CPA must be a positive amount. | `googleTargetCpa` → `fieldRefs.current.googleTargetCpa` |
| 9534 | Target ROAS must be greater than zero. | `googleTargetRoas` → `fieldRefs.current.googleTargetRoas` |
| 9544 | Enter a Meta daily budget greater than zero. | `metaDailyBudget` → `fieldRefs.current.metaDailyBudget` |
| 9552 | Enter a Meta lifetime budget greater than zero. | `metaLifetimeBudget` → `fieldRefs.current.metaLifetimeBudget` |
| 9560 | Lifetime budgets require a valid start time and an end time later than the start time. | `metaSchedule` → `fieldRefs.current.metaSchedule` (start/end time group) |
| 9575 | For a daily budget schedule, provide both start and end times and make the end later than the start. | `metaSchedule` → `fieldRefs.current.metaSchedule` |
| 9584 | Meta Reserved buying requires a separate Reach & Frequency reservation workflow; choose Auction. | `metaBuyingType` → `fieldRefs.current.metaBuyingType` |
| 9602 | Select at least one placement position for every selected Meta publisher platform. | `metaPlacementPositions` → `fieldRefs.current.metaPlacementPositions` |
| 9611 | Choose a Meta optimization goal for the selected objective. | `metaOptimizationGoal` → `fieldRefs.current.metaOptimizationGoal` |
| 9616 | Wait for Meta billing-event compatibility options to finish loading. | `GLOBAL` — lookup still loading; keep in top-level alert |
| 9620 | Unable to load Meta billing-event options. | `GLOBAL` — account lookup/network failure; keep in top-level alert |
| 9624 | Meta billing-event compatibility has not been verified for the selected account, objective and optimization goal. | `GLOBAL` — capability/lookup state not ready; keep in top-level alert |
| 9628 | Current Meta billing event is not supported for this setup. | `metaBillingEvent` → `fieldRefs.current.metaBillingEvent` |
| 9646 | Enter a valid Meta age range, with minimum age no greater than maximum age. | `metaAgeMin` / `metaAgeMax` → corresponding age input refs |
| 9670 | `locationError` from Meta targeting validation. | `metaIncludedLocations` or `metaExcludedLocations` → corresponding selector-group ref, chosen from the included/excluded message; included country requirement maps to included locations |
| 9677 | Included and excluded city radius values must be greater than zero. | `metaCityRadius` / `metaExcludedCityRadius` → corresponding radius refs |
| 9685 | Unable to determine a valid three-letter currency for the selected Meta account. | `GLOBAL` — account currency metadata blocker; keep in top-level alert |
| 9699 | Enter a valid positive Meta budget. | `metaDailyBudget` or `metaLifetimeBudget` → active budget input ref |
| 9709 | Campaign-level Meta budget supports LOWEST_COST_WITHOUT_CAP only. | `metaBidStrategy` → `fieldRefs.current.metaBidStrategy` |
| 9719 | Meta Minimum ROAS requires VALUE optimization. | `metaOptimizationGoal` → `fieldRefs.current.metaOptimizationGoal` |
| 9728 | Enter a positive bid amount for the selected Meta bid strategy. | `metaBidAmount` → `fieldRefs.current.metaBidAmount` |
| 9741 | Meta Minimum ROAS requires VALUE optimization and a positive ROAS floor. | `metaMinimumRoas` / `metaOptimizationGoal` → corresponding refs |
| 9747 | `setError("")` | `RESET` |

### `validateAdStructure`

| Source line | Existing `setError(...)` | `CampaignFieldKey` → ref |
|---:|---|---|
| 9755 | Enter a name for the Performance Max Asset Group. | `pmaxAssetGroupName` → `fieldRefs.current.pmaxAssetGroupName` |
| 9760 | Enter a Google Ads Ad Group name. | `googleAdGroupName` → `fieldRefs.current.googleAdGroupName` |
| 9769 | Add at least one keyword for this Search Ad Group. | `googleKeywordLines` → `fieldRefs.current.googleKeywordLines` |
| 9774 | Google positive keyword line validation message. | `googleKeywordLines` → `fieldRefs.current.googleKeywordLines` |
| 9783 | Google negative keyword line validation message. | `googleNegativeKeywordLines` → `fieldRefs.current.googleNegativeKeywordLines` |
| 9795 | Enter a positive default CPC bid for the Manual CPC Search Ad Group. | `googleDefaultCpcBid` → `fieldRefs.current.googleDefaultCpcBid` |
| 9806 | Enter a positive Ad Group-level bid for the manual Display bidding method. | `googleDefaultCpcBid` → `fieldRefs.current.googleDefaultCpcBid` |
| 9812 | Enter a Hotel Ad Group name. | `googleHotelAdGroupName` → `fieldRefs.current.googleHotelAdGroupName` |
| 9820 | Enter a Meta Ad Set name. | `metaAdSetName` → `fieldRefs.current.metaAdSetName` |
| 9838 | Selected Meta Custom Conversion is unavailable or does not belong to the selected Pixel. | `metaCustomConversionId` → `fieldRefs.current.metaCustomConversionId` |
| 9855 | Website conversion optimization requires a valid Pixel with a standard event or an available Custom Conversion. | `metaPixelId` / `metaConversionEvent` / `metaCustomConversionId` → corresponding refs |
| 9862 | `setError("")` | `RESET` |

### `validateAdCreation`

| Source line | Existing `setError(...)` | `CampaignFieldKey` → ref / disposition |
|---:|---|---|
| 9922 | Enter a valid final URL for the Google Search ad. | `googleSearchFinalUrl` → `fieldRefs.current.googleSearchFinalUrl` |
| 9930 | Add 3–15 Google Search headlines, each no longer than 30 characters. | `googleSearchHeadlines` → `fieldRefs.current.googleSearchHeadlines` |
| 9940 | Add 2–4 Google Search descriptions, each no longer than 90 characters. | `googleSearchDescriptions` → `fieldRefs.current.googleSearchDescriptions` |
| 9955 | Enter a valid final URL for the Performance Max Asset Group. | `pmaxFinalUrl` → `fieldRefs.current.pmaxFinalUrl` |
| 9969 | Performance Max needs 3–15 headlines, each no longer than 30 characters. | `pmaxHeadlines` → `fieldRefs.current.pmaxHeadlines` |
| 9979 | Add 1–5 Performance Max long headlines, each no longer than 90 characters. | `pmaxLongHeadlines` → `fieldRefs.current.pmaxLongHeadlines` |
| 9989 | Performance Max needs 2–5 descriptions, each no longer than 90 characters. | `pmaxDescriptions` → `fieldRefs.current.pmaxDescriptions` |
| 9995 | At least one Performance Max description must be 60 characters or fewer. | `pmaxDescriptions` → `fieldRefs.current.pmaxDescriptions` |
| 10001 | Enter a Performance Max business name (maximum 25 characters). | `pmaxBusinessName` → `fieldRefs.current.pmaxBusinessName` |
| 10017 | Attach at least one approved logo from the Asset Library for Performance Max. | `pmaxLogoAssets` → `fieldRefs.current.pmaxLogoAssets` (asset slot group) |
| 10023 | Attach at least one Landscape image from the Asset Library for Performance Max. | `pmaxLandscapeAssets` → `fieldRefs.current.pmaxLandscapeAssets` |
| 10029 | Attach at least one Square image from the Asset Library for Performance Max. | `pmaxSquareAssets` → `fieldRefs.current.pmaxSquareAssets` |
| 10050 | Performance Max asset counts exceed allowed limits / brand guideline logo limits. | `pmaxAssetSlots` → `fieldRefs.current.pmaxAssetSlots` (PMax asset-slot group) |
| 10062 | Performance Max supports up to 15 YouTube video assets per Asset Group. | `pmaxYoutubeVideoIds` → `fieldRefs.current.pmaxYoutubeVideoIds` |
| 10070 | Each YouTube video ID must be an 11-character YouTube ID. | `pmaxYoutubeVideoIds` → `fieldRefs.current.pmaxYoutubeVideoIds` |
| 10087 | Enter a valid final URL for the responsive Display ad. | `googleDisplayFinalUrl` → `fieldRefs.current.googleDisplayFinalUrl` |
| 10095 | Responsive Display requires 1–5 headlines, each no longer than 30 characters. | `googleDisplayHeadlines` → `fieldRefs.current.googleDisplayHeadlines` |
| 10104 | Enter one Display long headline (maximum 90 characters). | `googleDisplayLongHeadline` → `fieldRefs.current.googleDisplayLongHeadline` |
| 10112 | Responsive Display requires 1–5 descriptions, each no longer than 90 characters. | `googleDisplayDescriptions` → `fieldRefs.current.googleDisplayDescriptions` |
| 10121 | Enter a Display business name (maximum 25 characters). | `googleDisplayBusinessName` → `fieldRefs.current.googleDisplayBusinessName` |
| 10141 | Responsive Display requires an attached Landscape and Square image, or valid image URLs for validation. | `googleDisplayImages` → `fieldRefs.current.googleDisplayImages` (both image slots) |
| 10152 | Enter a valid final URL for the Demand Gen ad. | `googleDemandGenFinalUrl` → `fieldRefs.current.googleDemandGenFinalUrl` |
| 10156 | Enter the Demand Gen business name. | `googleDisplayBusinessName` → `fieldRefs.current.googleDisplayBusinessName` |
| 10164 | Live Demand Gen creation requires 1–5 square logo Asset resources. | `googleDemandGenLogoResources` → `fieldRefs.current.googleDemandGenLogoResources` |
| 10208 | Demand Gen Multi-asset needs headlines, descriptions and marketing images within slot limits. | `googleDemandGenAssets` → `fieldRefs.current.googleDemandGenAssets` (copy/assets group) |
| 10214 | Demand Gen Product Feed is not enabled in the current creation API; choose a supported format. | `googleDemandGenFormat` → `fieldRefs.current.googleDemandGenFormat` |
| 10230 | Demand Gen Responsive video needs valid copy, YouTube video assets and a selected logo. | `googleDemandGenVideoAssets` → `fieldRefs.current.googleDemandGenVideoAssets` |
| 10247 | Demand Gen Carousel needs headline, description, logo and permitted card assets. | `googleDemandGenCarousel` → `fieldRefs.current.googleDemandGenCarousel` |
| 10263 | App campaigns need at least two text headlines and one description. | `googleAppHeadlines` / `googleAppDescriptions` → corresponding refs |
| 10276 | Select a Facebook Page available to your connected Meta account. | `metaPageId` → `fieldRefs.current.metaPageId` |
| 10283 | Selected Facebook Page does not include the ADVERTISE task. | `metaPageId` → `fieldRefs.current.metaPageId` |
| 10294 | Choose the Instagram professional account linked to the selected Facebook Page. | `metaInstagramActorId` → `fieldRefs.current.metaInstagramActorId` |
| 10300 | Choose the App Promotion objective when using a Meta App destination. | `objective` → `fieldRefs.current.objective` |
| 10306 | Initial Meta App Install execution requires a Meta-only campaign. | `platforms` → `fieldRefs.current.platforms` |
| 10310 | Instant Form destination requires the Leads objective. | `objective` → `fieldRefs.current.objective` |
| 10317 | Instant Form ads require the Lead Generation performance goal. | `metaOptimizationGoal` → `fieldRefs.current.metaOptimizationGoal` |
| 10324 | Choose a call-to-action supported by Meta Instant Forms. | `metaCallToAction` → `fieldRefs.current.metaCallToAction` |
| 10330 | Meta Catalog Dynamic Product Ads currently require a Meta-only campaign. | `platforms` → `fieldRefs.current.platforms` |
| 10336 | Meta Catalog Dynamic Product Ads require the Sales objective and Website destination. | `objective` / `metaDestinationType` → corresponding refs |
| 10340 | Select an accessible Meta Product Catalog that is not a catalog segment. | `metaCatalogId` → `fieldRefs.current.metaCatalogId` |
| 10344 | The selected Meta Product Catalog does not contain products. | `metaCatalogId` → `fieldRefs.current.metaCatalogId` |
| 10348 | Select a Product Set belonging to the selected Meta Product Catalog. | `metaProductSetId` → `fieldRefs.current.metaProductSetId` |
| 10352 | The selected Meta Product Set is empty. | `metaProductSetId` → `fieldRefs.current.metaProductSetId` |
| 10356 | Meta Catalog Dynamic Product Ads require Link Clicks optimization and Link Clicks billing. | `metaOptimizationGoal` / `metaBillingEvent` → corresponding refs |
| 10360 | The initial Meta Catalog Dynamic Product Ad workflow requires Automatic placements. | `metaPlacementMode` → `fieldRefs.current.metaPlacementMode` |
| 10365 | Enter the Meta ad primary text and headline. | `metaPrimaryText` / `metaAdHeadline` → corresponding refs |
| 10377 | Select a published post from the chosen Facebook Page. | `metaExistingPostId` → `fieldRefs.current.metaExistingPostId` |
| 10390 | Selected Meta template requires its declared objective, optimization goal, destination and creative format. | `metaTemplateConfiguration` → `fieldRefs.current.metaTemplateConfiguration` (related settings group) |
| 10400 | Choose an image from the Asset Library or enter a valid HTTPS image URL. | `metaCreativeImage` → `fieldRefs.current.metaCreativeImage` (upload/URL group) |
| 10404 | Choose one private video from the AdSyntra Asset Library. | `metaCreativeVideo` → `fieldRefs.current.metaCreativeVideo` |
| 10411 | Meta Carousel currently requires a Website destination. | `metaDestinationType` → `fieldRefs.current.metaDestinationType` |
| 10416 | Meta Carousel requires 2–5 different ordered image cards. | `metaCarouselCards` → `fieldRefs.current.metaCarouselCards` |
| 10427 | Every Meta Carousel card needs a headline and a private Meta-compatible image. | `metaCarouselCards` → `fieldRefs.current.metaCarouselCards` |
| 10436 | Enter a valid Meta website destination URL. | `metaDestinationUrl` → `fieldRefs.current.metaDestinationUrl` |
| 10455 | Select an available Instant Form belonging to the selected Facebook Page. | `metaInstantFormId` → `fieldRefs.current.metaInstantFormId` |
| 10473 | Select an available messaging identity belonging to the selected Facebook Page. | `metaMessagingDestinationId` → `fieldRefs.current.metaMessagingDestinationId` |
| 10486 | Select an application returned by the advertisable applications lookup. | `metaAppId` → `fieldRefs.current.metaAppId` |
| 10493 | Meta app store identity validation message (`metaAppStoreIdentity.message`). | `metaAppStoreIdentity` → `fieldRefs.current.metaAppStoreIdentity` |
| 10498 | Initial Meta App workflow supports App Install campaigns. | `metaOptimizationGoal` → `fieldRefs.current.metaOptimizationGoal` |
| 10505 | Initial Meta App Install workflow uses Impressions billing. | `metaBillingEvent` → `fieldRefs.current.metaBillingEvent` |
| 10512 | Initial Meta App Install workflow uses Automatic placements. | `metaPlacementMode` → `fieldRefs.current.metaPlacementMode` |
| 10520 | Meta messaging ads in this workflow require the Engagement objective. | `objective` → `fieldRefs.current.objective` |
| 10524 | Meta messaging ads require the Conversations performance goal. | `metaOptimizationGoal` → `fieldRefs.current.metaOptimizationGoal` |
| 10528 | Meta messaging ads in this workflow require Impressions billing. | `metaBillingEvent` → `fieldRefs.current.metaBillingEvent` |
| 10532 | Use Automatic placements for this first Meta messaging workflow. | `metaPlacementMode` → `fieldRefs.current.metaPlacementMode` |
| 10537 | Enter a valid website URL before using it as the Meta ad destination. | `websiteUrl` → `fieldRefs.current.websiteUrl` (fallback destination source) |
| 10544 | `setError("")` | `RESET` |

## Planned edits

1. Add the `CampaignFieldKey` union, `FieldErrors` alias, `InlineFieldError`, animation styles and reduced-motion behavior in `campaign-builder-field-errors.tsx`.
2. Add `fieldErrors`, `submitAttemptCount`, `lastInvalidField`, a stable ref registry, `clearFieldError(key)`, and an ordered `reportValidationErrors(...)` / focus helper to the Builder page.
3. Convert the actionable field checks above to `FieldErrors`; leave only `GLOBAL` blockers on `setError(...)`. Success paths clear field errors for the validated step and continue to clear only the global alert where appropriate.
4. Attach root/input refs and MUI `error`, `helperText`, `aria-invalid`, `aria-describedby` props to matching `TextField`s. Add `InlineFieldError` beneath selectors, `Autocomplete`s, and asset/upload groups.
5. Clear each field's error from its corresponding `onChange`; when validation fails, increment the animation trigger, set `lastInvalidField` to the first invalid field in step order, scroll it into view, and focus its first focusable descendant.
6. Add tests for the field-error helper (error accumulation, clear behavior, step order, focus target selection); run the focused frontend test and TypeScript/build checks if the environment permits.

## Non-goals / constraints

- No API request shape, campaign execution payload, capability-registry check, or provider-side validation rule changes.
- No database operations.
- Top-level alert remains for authentication/connection, API/network, selected-account lookup and non-field system blockers only.

## Review status

- Mapping inventory written before implementation. Field keys and refs above are the implementation contract.