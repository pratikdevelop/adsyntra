# Google and Meta Creative Asset Requirements Compliance

**Source:** repository-root `Google_Meta_Ads_assets_requiremmennt.docx`
**Scope:** AdSyntra AI Creative Studio first release
**Purpose:** distinguish locally generated/reviewable assets from provider-owned resources and provider ad-creation work.

## Important interpretation of the source document

The DOCX primarily describes provider object models, asset roles, linkage points, resource prerequisites and format-specific constraints. It does **not** provide general pixel dimensions, aspect-ratio tables, image file-size limits, video duration limits or most headline/description character limits. Those numbers currently present in the capability registry and copy service must be supported by a separate, versioned provider specification or be labelled as implementation assumptions; they must not be attributed to this DOCX.

The explicit numeric rules in the DOCX include:

- Meta carousel: 2–10 cards.
- Meta Dynamic Creative/Flexible asset feeds: up to 10 images, up to 10 videos and up to 5 each of bodies, titles and descriptions.
- Meta Poll Ads: 2 poll choices, with a maximum of 25 characters per choice.

The DOCX also states that Meta Single Video requires a video uploaded to `/advideos` in the same ad account before the resulting `video_id` can be used, and that the thumbnail is supplied separately as an image hash or URL. A local silent motion-video file is not itself a provider `video_id`.

## Meta Ads format coverage

| DOCX format | Registry capability | Current first-release coverage | Remaining requirement / boundary |
|---|---|---|---|
| Single Image (Link Ad) | `meta-single-image` | Generatable image and copy pack | Page/Instagram identity, final destination and provider creative linkage remain outside Studio. |
| Single Video | `meta-single-video` | Partial: silent local storyboard motion and copy | Same-account `/advideos` upload and provider thumbnail (`image_hash`/`image_url`) are not implemented in Studio. |
| Carousel (Multi-Card) | `meta-carousel` | Generatable 2–10 card media and card copy | Per-card URLs, per-card CTA selection and fallback root destination are advertiser-supplied fields; Studio must not invent them. |
| Collection / Instant Experience | `meta-collection-instant-experience` | Resource required | Page identity plus Instant Experience/canvas or eligible catalog/product set. |
| Advantage+ Catalog / Dynamic Product Ads | `meta-catalog-dynamic` | Feed-driven | Requires real selected Catalog and Product Set; inventory values and product imagery must come from that catalog. |
| Dynamic Creative / Flexible / Placement Customization | `meta-flexible-dynamic` | Not implemented | Requires asset-feed cardinality, arrays, placement/customization rules and provider validation. |
| Boosted / Existing Organic Post | `meta-existing-organic-post` | Resource required | Must select a real authenticated Page/Instagram post; do not synthesize `object_story_id`. |
| Photo-Only Page Post | `meta-photo-only-post` | Not implemented | Requires selected Page identity and the separate Page-post workflow. |
| Lead Gen Form Ad | `meta-lead-form` | Resource required | Requires selected Page and active Page-owned Instant Form. |
| Click-to-Message | `meta-click-to-message` | Resource required | Requires a real Messenger, WhatsApp or Instagram Direct destination identity. |
| Partnership Ads | `meta-partnership-ads` | Resource required | Requires eligible creator identity, branded-content permission and approved post/media. |
| Playable Ads | `meta-playable-ads` | Resource required | Requires app destination, HTML5 playable bundle and intro video. |
| Advantage+ Creative Enhancements | `meta-advantage-creative-enhancements` | Not implemented | Provider-version-aware enhancement controls are not yet connected. Music-related enhancement is excluded from first release. |
| Click-to-Call | `meta-click-to-call` | Resource required | Requires advertiser-supplied verified phone number and eligible objective/destination. |
| Slideshow Ads | `meta-slideshow` | Partial | Local silent motion rendering is not Meta's `/advideos` slideshow upload and does not create the provider slideshow resource. |
| Text-Only Status Post (Legacy) | `meta-text-only-post` | Deprecated | Do not add a new first-release Studio flow. |
| Poll Ads | `meta-poll` | Not implemented | Requires supported placement/account and interactive poll configuration; DOCX says two choices, max 25 characters each. |
| Offer / Event / Reminder Ads | `meta-offer-event-reminder` | Resource required | Requires a real Page-owned Offer/Event/Reminder resource and validated schedule/resource IDs. |
| Catalog Carousel / Multi-Product | `meta-catalog-carousel` | Feed-driven | Requires selected Catalog and Product Set; do not fabricate catalog products. |

## Google Ads format coverage

| DOCX campaign / format family | Registry capability | Current first-release coverage | Remaining requirement / boundary |
|---|---|---|---|
| Search / Responsive Search Ad | `google-search-responsive-search` | Partial: RSA headlines, descriptions, display paths and limited callout suggestions | The DOCX also lists sitelinks, structured snippets, call, price, promotion, lead form, mobile app, image and business-message assets. The Studio does not generate or validate every extension type. |
| Search extensions and additional assets | `google-search-extension-assets` | Partial / generation disabled | Only a subset of callout suggestions is connected; each extension type needs its own field validation and provider linkage. |
| Performance Max asset group | `google-performance-max-asset-group` | Generatable images, optional draft logo concepts and text assets | YouTube video and provider-owned resource linkage remain separate. AI logo concepts are drafts, not verified brand logos. |
| Performance Max video assets | `google-performance-max-video-assets` | Partial: local silent motion variants from storyboard images | Local video must be uploaded and verified as a YouTube resource before provider use. |
| Demand Gen multi-asset image | `google-demand-gen-single-image` | Generatable image set and text pack | Provider campaign/ad linkage and any account-owned resources remain outside Studio. |
| Demand Gen carousel | `google-demand-gen-carousel` | Generatable 2–10 card image set and card copy | Card final URLs are advertiser-supplied; no destinations may be invented. |
| Demand Gen responsive video | `google-demand-gen-video-responsive` | Partial: local silent motion variants | YouTube upload and provider processing are separate and not implemented in Studio. |
| Display / Responsive Display | `google-display-responsive-display` | Generatable image and text assets | Provider campaign/ad linkage remains outside Studio. |
| Multi-Channel / App | `google-app` | Not implemented | Requires authenticated app listing and app-store destination. |
| Hotel | `google-hotel` | Feed-driven | Requires Hotel Center property/rate/availability data. |
| Travel | `google-travel` | Feed-driven | Requires eligible travel/hotel feed and account linkage. |
| Shopping | `google-shopping-product-feed` | Feed-driven | Product title, price, availability and image must come from linked Merchant Center inventory. |
| Video / YouTube | `google-classic-video` | Not implemented | Requires a real YouTube video resource and eligible Google Ads account. A local motion file is not a YouTube resource. |
| Local Services | `google-local-services` | Not supported in this Studio model | Profile, verification and provider-managed lead/service inventory are not normal generated creative assets. |
| Smart / legacy Local | `google-smart-local-legacy` | Deprecated | Keep any supported existing-management path separate; do not build a new legacy Studio flow. |

## First-release boundaries

- AI Studio creates reviewable assets and copy only. It does not create, publish, activate or upload campaigns/ads to Google or Meta.
- Registry `UPLOAD_TO_PROVIDER` is disabled by default. A `GENERATABLE` status means the local asset/copy generation path is available; it is not proof of provider upload readiness, account eligibility or campaign-create readiness.
- Motion video is silent browser-rendered movement from reviewed storyboard stills. It is not text-to-video, a YouTube resource, a Meta `/advideos` upload or a Meta slideshow resource.
- Audio Studio, music, voiceovers, TTS, sound effects, audio upload/mixing/tracks and soundtrack are excluded.
- Tracking pixels, conversion events, tags and attribution setup are excluded from AI Studio. Unrelated campaign tracking features elsewhere in AdSyntra must remain untouched.
- Destination URLs, provider account resources, Page identities, catalog/product-set IDs, active forms, phone numbers, event IDs and creator permissions are advertiser/provider-owned inputs. Never synthesize these values.

## Verification note

This matrix is based on the contents of the repository DOCX and the registry/source review. It is not a substitute for live provider validation. Any aspect ratios, pixel dimensions, file-size/duration limits or character limits not explicitly stated in the DOCX must be backed by a separate current provider specification before they are described as DOCX-derived requirements.
