# AdSyntra — Canva-Informed Dynamic Campaign Playbook & Production Architecture

**Prepared:** 4 December 2026  
**Repository:** pratikdevelop/adsyntra  
**Planning branch:** feature/default-campaign-template-catalog  
**Document status:** Proposed architecture — review required before implementation  
**Platforms in initial scope:** Google Ads and Meta Ads  
**Architecture intent:** Turn the static campaign playbook gallery into a contextual discovery, personalization, validation and campaign-draft workflow. This document does not authorize implementation.

---

## 1. Executive recommendation

Do not solve the current static-template limitation by simply moving the six frontend objects into MongoDB and adding CRUD APIs. That would make the catalogue editable, but it would not make the product meaningfully smarter or production-ready.

Build a **Dynamic Campaign Playbook & Plan Engine** with three distinct layers:

1. **Reusable Campaign Playbook (the catalogue item):** A curated, versioned strategy for a particular job-to-be-done and business situation. It explains the audience intent, customer journey, offer/message angle, destination-page requirements, measurement and provider-specific approaches.
2. **Personalized Campaign Plan (the user's working copy):** An instance of a playbook adapted to one business profile, selected product/service, website evidence, user inputs and selected advertising accounts. It records what is known, what is suggested, where each fact came from, and what the user still needs to confirm.
3. **Campaign Builder Draft (the execution hand-off):** A safe mapping from the reviewed plan into the existing AdSyntra campaign builder. The current builder, provider validators, capability registry and campaign execution services remain authoritative.

Add a separate, optional **Creative Design Integration** boundary. A user may create a visual ad asset from a creative direction or connect Canva and autofill an eligible Canva Brand Template. A Canva design template is not the same thing as an AdSyntra campaign playbook; keep those entities separate.

The product should have two connected stages:

**One-time Business Setup:** Describe the business → confirm a business snapshot → generate a small Business Starter Kit → edit and save reusable starter configurations.

**Repeatable Campaign Creation:** Choose a saved starter (or browse/start blank) → add campaign-specific context → discover and preview a detailed playbook → personalize a Campaign Plan → resolve provider readiness → apply to the existing builder → explicitly create.

The Business Starter Kit is a quick-start layer, not the detailed playbook catalogue and not a provider campaign. It gives the user immediately useful, editable defaults for their business. The detailed playbook and builder flow begins when the user chooses to create a particular campaign.

This takes inspiration from Canva's discovery and customization workflow without copying Canva's editor or making Canva a required dependency.

### Key decision

A dynamic database catalogue is necessary, but a database alone is not the product improvement. AdSyntra should first create reusable business context and starter configurations, then use the playbook and plan engine to guide each actual campaign.

---

## 2. Canva reference: what is useful for AdSyntra

This section is based on Canva's published Help Centre and Developers SDK documentation. It describes observable product patterns, not Canva's private recommendation or ranking algorithms.

### 2.1 Discover by the work the user wants to do

Canva lets users discover templates from the homepage or editor, browse by design type/category, and search with keywords. Users can preview a template before choosing to customize it. Canva also documents an AI-assisted route when a user cannot find a suitable template, using a multi-keyword prompt and optional context such as uploads, existing designs and brand assets.

**AdSyntra lesson:** Separate one-time business onboarding from campaign-specific discovery. First ask the user to describe the business in ordinary language, optionally add a website, and review the business snapshot. Use this context to suggest a small Business Starter Kit with basic campaign configurations that the user can edit and save. Do not ask the user to know the advertising objective or provider hierarchy during onboarding.

When the user later starts a campaign, ask what they want that particular campaign to achieve. Then refine through industry, objective, channel, funnel stage and destination, and show detailed playbooks.

Example business description: “We provide home cleaning and deep-cleaning services for homes and small offices. Customers can request a quote through our website.”

Possible business-specific starter configurations:
- Generate qualified service enquiries — Leads, a suggested Search channel, quote/contact destination and quote-request conversion idea.
- Promote the service locally — Awareness, a suggested visual channel, service overview destination and engagement/visit measurement idea.
- Bring relevant visitors to a service page — Website Traffic, channel alternatives and a service-page destination.

These are editable starting points, not launch-ready campaigns. Keep search and browse available later for experienced marketers.

### 2.2 Preview first, then customize a working copy

Canva's documented template workflow lets users inspect a result and then choose to customize it in the editor. The important distinction is that the template is a starting point, not a finished artifact that should be used without context.

**AdSyntra lesson:** There are two customization moments. During Business Setup, users can edit the basic goal, suggested channel, destination type, conversion idea and creative direction for each starter configuration, then save the Business Starter Kit for later. When they choose a starter to create a specific campaign, “Use and customize” opens the detailed playbook and creates a user-owned Campaign Plan. Show the source and status of each value. Preserve user edits when the profile, evidence or recommendation is refreshed.

### 2.3 Brand context and guardrails are first-class

Canva Brand Kits organize approved logos, colours, fonts and assets. Brand Templates provide reusable starting points for teams. Canva's published guidance recommends visible placeholders, simple reusable layouts and locks for brand-critical elements such as logos, brand colours, legal disclaimers and fixed layout structures.

**AdSyntra lesson:** A business profile should eventually become a structured Brand & Business Context, not only a business name and industry. It should include verified products/services, approved claims, prohibited claims, brand voice, brand assets, website destinations and measurement context. Reusable campaign plans should distinguish editable suggestions from values that must be protected or explicitly confirmed.

AdSyntra's locks are not Canva-style design-element locks. They are product-level safeguards:
- Never let a playbook overwrite account/customer IDs, Page IDs, Pixel/Dataset IDs, conversion IDs or other account-owned resources.
- Never infer numeric spend, currency, campaign schedule or budget split.
- Never replace user-confirmed business facts with generated copy.
- Mark regulated or legally required disclaimers as required inputs where applicable.
- Make every suggested headline, audience theme, keyword theme or creative angle editable before launch.

### 2.4 Structured autofill is stronger than loose placeholder replacement

Canva's Autofill APIs use a dataset contract: the app first retrieves the supported fields and their data types, then submits values to an asynchronous job and retrieves the generated design. Canva's Brand Template APIs can list templates and inspect available autofill fields. Access to Brand Templates and Autofill depends on eligible Canva plans and OAuth permissions.

**AdSyntra lesson:** Give every playbook a typed input/slot contract. A field should say what it is, what type it expects, whether it is required, where a proposed value may come from, how it is validated, whether it is editable, and whether it must be confirmed. Do not rely on string replacement over arbitrary JSON.

### 2.5 The platform can own the workflow while Canva owns design editing

Canva documents “Canva for your platform” integrations and reference apps. Its Nourish reference app is a marketing platform that uses platform data with Brand Templates and Autofill to create branded campaign materials, then hands the user into Canva to continue editing. The Realty Commercial reference app demonstrates the same integration pattern for listing-based marketing materials.

**AdSyntra lesson:** Keep campaign strategy, business context, campaign validation and provider execution inside AdSyntra. If a Canva integration is added, let Canva own the rich visual editor. AdSyntra should exchange approved structured data and assets, retain references to the resulting design, and import validated exports into its existing asset library.

Canva integration should be an optional creative tool, not a prerequisite for creating Google or Meta campaigns.

### Canva comparison table

| Product pattern | Current AdSyntra approach | Proposed AdSyntra improvement |
|---|---|---|
| Browse templates by category and search by keywords | Wizard starts with industry, then business goal and provider | Task-first discovery, natural-language search, facets and guided recommendations |
| Preview before customization | Full playbook preview exists | Keep preview; add a persistent, editable, user-owned Campaign Plan |
| Brand Kit / Brand Templates | Basic Business Profile exists | Add Brand & Business Context with verified facts, approved claims, tone and reusable assets |
| Typed Autofill data fields | Playbook contains arrays and string placeholders | Versioned typed input slots with source, validation, editability and confirmation metadata |
| Protect important brand elements | General user-input and account-resource warnings | Explicit protected fields, immutable account resources and confirmation gates |
| Marketing platform hands user into Canva editor | AdSyntra has its own campaign builder | Optional Canva connector for visual creative production; return exports to AdSyntra |
| Template lifecycle and team publishing | Static frontend catalog | Admin draft/review/publish/archive lifecycle with immutable published revisions |
| Search/relevance | Local frontend filtering and A–Z sorting | Server-side indexed search plus explainable, deterministic recommendation ranking |

**What not to copy:** Canva is a visual design editor and marketplace. AdSyntra is an advertising strategy and execution platform. Do not build a Canva-like canvas editor, do not treat visual design files as provider campaign recipes, and do not claim that Canva's API makes ad campaigns eligible for Google or Meta.

---

## 3. Current AdSyntra baseline and observed gaps

The repository was reviewed on the feature branch before preparing this proposal. The following are source-level observations, not claims of live provider verification.

### 3.1 Existing foundations to reuse

- Frontend campaign-template types, catalog and validation currently live under the campaign-templates feature directory.
- The current curated catalog has six industry-specific playbooks and a versioned catalog constant.
- The current UI has industry, goal, provider, gallery and preview steps, including provider warnings and a Start from scratch route.
- The API is Express 5 with TypeScript. MongoDB is already connected through the existing Mongoose configuration.
- Clerk middleware is registered centrally in the API server. Existing authenticated routes use Clerk user identity.
- A Campaign Capability Registry already owns provider campaign types, source-operation coverage, feature requirements, provider hierarchy, options and API-version metadata.
- A campaign capability resolver already maps an AI-generated campaign blueprint against that registry. It does not perform account-specific eligibility checks or create provider resources.
- Website research utilities already handle URL safety, robots rules, sitemap discovery, HTML extraction and evidence records.
- AI Campaign Setup types, a strict blueprint schema, validation, versioned prompts and provider capability mapping exist as foundations.
- The existing Business Profile model stores one default profile per Clerk user. Its current fields cover business name, industry, business model, website, contact details, country/address, service areas, timezone, currency and description.
- The existing Campaign model represents one logical cross-channel campaign, stores a shared brief and keeps Google and Meta configuration separate.
- Existing campaign validation and provider campaign-creation services already exist.

### 3.2 Important gaps

1. **The catalogue is frontend-owned.** The static catalogue is the source of truth, so it cannot yet be managed or published as dynamic content by an authorized administrator.
2. **Discovery is too taxonomy-led.** Industry and goal are useful facets, but they do not express the exact job, product/service, funnel stage, customer intent or destination.
3. **A playbook is not personalized.** The current playbook has useful strategic content, but the user does not yet receive a persisted business-specific plan with evidence, source attribution, missing fields and editable overrides.
4. **The data contract is not a full autofill contract.** Existing placeholders and required-input arrays do not define typed fields, source precedence, field-level validation, user-confirmation rules or locked values.
5. **Business context is relatively shallow.** The existing Business Profile does not yet model a verified product/service catalogue, approved brand claims, voice, reusable creative assets or brand rules.
6. **Recommendation is not an explicit product service.** Filtering a gallery is not the same as recommending a playbook for a specific job and explaining the match.
7. **Readiness layers need to remain distinct.** A recipe marked implemented in source is not proof that the selected account, resource IDs, billing setup, policy or live provider request will pass.
8. **Template application must have a defined boundary.** Applying a playbook should populate a campaign draft through an adapter; it must not create provider resources directly.
9. **Admin governance and lifecycle are missing.** Published content needs review, version snapshots, deprecation and auditability.
10. **Creative direction and creative files are conflated easily.** A strategy playbook should describe the creative requirement; a separate creative template or external design should produce the actual asset.

### 3.3 Scope implication

Do not replace the current campaign builder, provider orchestration or capability registry. Do not introduce a second campaign-creation pipeline. Do not add a new database technology. Build a playbook/plan domain beside the existing campaign domain, then integrate it through a small, explicit adapter.

---

## 4. Proposed product experience

The experience has two stages. Business Setup happens once per business profile (and can be revisited). Campaign Creation happens each time the user wants to launch a new campaign.

### Stage A — One-time Business Setup

#### Step 1 — Describe the business

Show one plain-language text area:

“What does your business do?”

The user can describe what they sell, who they serve, what services they provide and what customers can do next. A website URL is optional. If a Business Profile already exists, use it as prefilled context instead of asking the user to re-enter the same information.

Keep the first screen lightweight. Do not start with campaign objectives, Google/Meta account selection, budgets or technical provider settings.

#### Step 2 — Build and confirm the Business Snapshot

Reuse the existing Business Profile and website-research foundation. Extract candidate fields such as:
- Business name, business type and business model.
- Products/services and their descriptions.
- Customer needs and business value proposition.
- Website pages that may be useful as destinations.
- Markets or service areas only when the user supplied or confirmed them.

Show the source of each value: existing approved profile, user description, website evidence or AI suggestion. Let the user edit and confirm. Unknown fields are allowed and must not be guessed.

The confirmed snapshot becomes reusable Business Context for later campaigns. It does not yet become a campaign plan.

#### Step 3 — Generate a Business Starter Kit

After the snapshot is confirmed, recommend a small set (normally two to four) of useful starter configurations for this specific business. Avoid generating a full Cartesian matrix of every industry, goal and provider combination.

Each starter configuration may include:
- A user-friendly starter name and job-to-be-done.
- Suggested AdSyntra business goal.
- Suggested channel/provider options, with source capability caveats.
- A destination type or evidence-backed website page suggestion.
- A primary conversion idea.
- A short customer-intent summary.
- A creative/message direction.
- The main user inputs still needed before a real campaign can be built.

Example for a local home-services business:
- Generate qualified service enquiries — Leads; suggested Search channel; quote/contact destination; quote-request conversion idea.
- Promote services locally — Awareness; suggested visual channel; service overview destination; engaged visit/interaction measurement idea.
- Bring relevant visitors to a service page — Website Traffic; channel alternatives; service-page destination.

These starter configurations are business-specific starting points. They are not the full strategy playbooks and not final provider payloads.

#### Step 4 — Edit and save the starter configuration

Allow the user to edit the basic values immediately:
- Starter name.
- Goal/objective suggestion.
- Suggested channel or provider preference.
- Destination type and optional destination URL.
- Conversion idea.
- Customer-intent summary.
- Creative direction or starter message.

The user can save the whole Business Starter Kit and return to edit any starter later from the Business Kit area. The user may skip a suggestion, remove it, add a manually created starter or browse the full playbook catalogue.

Do not prefill or generate numeric spend, assumed currency, start/end dates, budgets or budget splits, account/customer IDs, Meta Page IDs, Pixel/Dataset IDs, conversion IDs, location IDs, audience IDs or other provider-owned resources. The starter kit does not create or modify campaigns.

### Stage B — Repeatable Campaign Creation

#### Step 5 — Start a campaign from a saved starter (or choose another path)

When the user chooses “Create campaign,” offer:
- Use one of the saved Business Starter Kit configurations.
- Describe a different campaign task in plain language.
- Browse all detailed campaign playbooks.
- Start from scratch using the existing builder.

The saved Business Snapshot and starter configuration should be prefilled. Do not ask the user to describe the business again unless a key business fact is missing or stale.

#### Step 6 — Add only campaign-specific context

Ask for the subject of this particular campaign, such as one product, service, collection, course, property project or SaaS workflow. Collect the chosen outcome, destination and conversion event only when the starter does not already contain a reviewed suggestion or when the user wants to override it.

Separate reusable business facts from campaign-specific values. The selected offer, launch period or promoted product may change from campaign to campaign.

#### Step 7 — Recommend detailed playbooks

Return published playbooks ranked against:
- The user's actual campaign task.
- Confirmed business type and model.
- The specific product/service or campaign subject.
- Desired outcome, destination and customer intent.
- Selected provider options and known source capability.
- Required inputs the user can reasonably supply.

Show a match label, a short reason, relevant limitations, required inputs and manual filters. The recommendation engine must remain explainable and deterministic for its core ranking. AI may parse the task or explain matches, but cannot silently invent objectives or provider capabilities.

#### Step 8 — Preview the playbook

The preview explains the complete strategy:
- Business problem and “best for” fit.
- Customer journey and intent segments.
- Suggested channel role and why.
- Destination-page checklist.
- Conversion event and quality signals.
- Provider-specific recipes and creative format.
- Required user inputs, account resources and policy warnings.

A Google + Meta selection must show independent provider plans rather than copying one generic recipe to both platforms.

#### Step 9 — Create the personalized Campaign Plan

“Use and customize” creates a campaign-specific working copy. Resolve each field using its allowed source policy:
1. Explicit user input for this plan.
2. User-approved Business/Brand Context.
3. Trusted website research evidence.
4. Clearly labelled strategic suggestion.
5. Unresolved input requiring the user.

A user-confirmed value in this Campaign Plan must not be overwritten by a profile refresh or AI regeneration. Save field-level source and confirmation status.

#### Step 10 — Review and fill remaining gaps

Group the editor into:
- Business facts and campaign subject.
- Customer intent and strategy.
- Destination and conversion measurement.
- Provider-specific configuration.
- Creative copy and asset requirements.
- Account-owned resources and prerequisites.

Users may accept, edit, reject or leave suggestions unresolved. Required fields and unsupported provider combinations remain visible.

#### Step 11 — Run provider readiness and validation

Resolve each provider plan against:
- Current Campaign Capability Registry version and API target.
- Current source implementation status.
- Selected account and live access/eligibility.
- Provider-native objective and optimization options.
- Required account resources.
- Creative capability and media/text constraints.
- Existing campaign request validation and relevant policy constraints.

Show blockers and warnings independently. A plan may be ready for Google while Meta still requires review or is unsupported.

#### Step 12 — Apply to the existing campaign builder and create

Present a field-level diff. Apply only supported, reviewed fields; preserve existing user edits; ask before overwriting conflicts; and leave missing account-owned resources unresolved. Applying a plan only populates a draft.

The existing builder and validate-only flow remain authoritative. The user checks the selected accounts and configuration, runs validation and explicitly confirms creation. Only then may the existing campaign services call provider APIs.

#### Step 13 — Learn from outcomes carefully

Record appropriately scoped events such as business setup completion, starter-kit generation, starter edits, campaign search, recommendation impression, preview, plan edits, readiness results, builder application and campaign creation.

If performance metrics later influence recommendations, use explicitly linked outcomes and adequate sample sizes. Do not market a starter or playbook as a performance guarantee.


---

## 5. Target architecture

### 5.1 Logical components

| Component | Responsibility | Must not do |
|---|---|---|
| Playbook Catalog API | Search, browse, facets, versioned playbook detail | Create a provider campaign |
| Playbook Admin API | Draft, validate, review, publish, archive and audit content | Allow arbitrary client-side publishing |
| Business Starter Kit Service | Generate a small business-specific set of editable basic configurations and persist user edits | Create campaigns, invent budgets or fabricate provider resources |
| Recommendation Service | Rank published detailed playbooks for a campaign task and business context; return reasons | Bypass capability or account checks |
| Business Context Service | Read approved Business Profile and future Brand Context data | Treat scraped website content as verified truth |
| Website Research Adapter | Reuse the existing safe research pipeline and persist evidence references | Crawl unrestricted URLs or infer sensitive targeting |
| Plan Orchestrator | Create/update a user-owned Campaign Plan from a selected playbook | Mutate Google/Meta resources |
| Personalization / Blueprint Adapter | Reuse the existing AI blueprint schema, prompts, validation and evidence provenance | Treat AI output as provider-authoritative |
| Capability Resolver | Reuse Campaign Capability Registry and add account/resource readiness | Replace registry definitions or silently translate provider enums |
| Builder Adapter | Map reviewed plan fields to the existing builder contract | Create a second campaign model or execution engine |
| Creative Adapter | Describe creative needs; optionally connect Canva or other creative tools | Make Canva mandatory for campaign creation |
| Analytics / Audit | Track usage, content revisions, validation outcomes and actions | Store unnecessary personal or provider secrets |

### 5.2 High-level request path

One-time business description  
→ Business Snapshot and user confirmation  
→ Business Starter Kit generation, editing and save  
→ User starts a specific campaign and chooses a saved starter (or another path)  
→ Campaign-specific brief  
→ Detailed playbook search and recommendation  
→ Playbook detail and preview  
→ Personalized Campaign Plan  
→ Evidence-aware field resolution and user edits  
→ Per-provider capability + account readiness  
→ Existing campaign builder adapter  
→ Existing campaign validation  
→ Explicit user confirmation  
→ Existing provider campaign services

Creative lane (optional):  
Campaign Plan creative brief  
→ AdSyntra creative capability and asset requirements  
→ Optional Canva OAuth / Brand Template dataset / Autofill job  
→ User edits design in Canva  
→ Export or approved asset returned to AdSyntra Asset Library  
→ Existing provider creative validation

### 5.3 Boundaries and source of truth

- Business Profile / Brand Context owns reusable, user-approved business information.
- Business Starter Kit owns the user's editable business-specific basic campaign starting configurations. It is not a published global playbook and does not contain provider execution payloads.
- The Playbook Catalog owns reusable, reviewed strategy content and taxonomy.
- Website Research owns source records and extracted evidence, not the truth of unverified claims.
- Campaign Plan owns the user-specific, campaign-level, reviewable snapshot and field provenance.
- Campaign Capability Registry owns provider source capability and supported builder options.
- Account readiness services own connection and account-resource eligibility.
- Existing campaign validation owns request correctness.
- Existing Campaign model and provider services own created campaign records and provider mutations.
- Canva owns visual editing and its own design records if the user chooses to connect it.

---

## 6. Proposed data model

Use the existing MongoDB/Mongoose setup. These are proposed collections/contracts, not code changes. Confirm indexes and model conventions during implementation.

### 6.1 CampaignPlaybook

One record per published revision, with immutable revisions after publication.

Suggested fields:
- Identity: slug, revision, schemaVersion, contentVersion, title, summary, description.
- Lifecycle: DRAFT, IN_REVIEW, PUBLISHED, ARCHIVED; createdBy, reviewedBy, publishedBy, timestamps.
- Taxonomy: jobToBeDone, industry codes, business models, goals, funnel stages, customer intent types, destination types, languages/markets, tags.
- Fit rules: suitableFor, notSuitableFor, prerequisites, exclusions, confidence notes.
- Strategy: customer journey, intent segments, landing page guidance, primary conversion, quality signals, experiments, caution/policy notes.
- Typed inputs: field key, label, description, data type, required flag, allowed source types, default policy, validation contract, editable flag and confirmation rule.
- Provider recipes: provider, capability ID, creative capability ID, provider objective, optimization suggestion, format, required features, readiness note, creative copy/asset direction, source version constraints.
- Search metadata: normalized terms, synonyms, search tokens and ranking tags.
- Migration metadata: original static catalog ID/version and seed checksum.

Published revisions must be immutable. A content edit creates a new revision; old Campaign Plans retain the exact source revision they used.

### 6.2 CampaignPlan

A plan is the user's working instance, not a new campaign-execution object.

Suggested fields:
- Owner: ownerUserId, businessProfileId, optional future workspace scope.
- Source: playbook slug/revision and catalog schema version.
- Optional source starter: starterKitId, starterId and starter configuration revision.
- User brief: task text, selected job-to-be-done, industry/model, primary goal, product/service, destination and selected providers.
- Context snapshot: business profile reference plus selected approved fields copied into the plan for auditability.
- Evidence: website research run ID, evidence source IDs, fetched timestamps, trust levels and limitations.
- Resolved fields: field key/value, type, source kind/reference, confidence, status (SUGGESTED, USER_CONFIRMED, NEEDS_INPUT, REJECTED, LOCKED), last edited timestamp.
- Strategy output: customer intent, message angles, conversion definition, channel roles and required checklist.
- Provider plans: independent provider recipe reference, selected account reference (not a fabricated provider ID), readiness result and validation issues.
- Version snapshots: playbook revision, blueprint schema, prompt version, capability registry version and provider API targets.
- Lifecycle: DRAFT, NEEDS_INPUT, READY_FOR_REVIEW, VALIDATED, APPLIED_TO_BUILDER, CONVERTED_TO_CAMPAIGN, ARCHIVED.
- Optimistic concurrency / revision number and timestamps.

The CampaignPlan must not store access tokens or duplicate provider credentials. Reuse existing connection and resource lookups.

### 6.3 BusinessStarterKit

One Business Starter Kit belongs to a Business Profile and contains a small set of editable starting configurations for that business. It is generated from the confirmed business snapshot and can be edited later from the Business Kit area.

Suggested fields:
- Ownership: ownerUserId, businessProfileId, createdAt, updatedAt.
- Versioning: schemaVersion, starterKitRevision, sourceBusinessProfileUpdatedAt, generationRunId.
- Lifecycle: DRAFT, READY, NEEDS_REVIEW, ARCHIVED.
- Starters: starterId, name, jobToBeDone, suggestedGoal, suggestedProviders, destinationType, destinationUrl (optional), conversionIdea, intentSummary, creativeDirection, linkedPlaybookSlugs (optional), source/provenance and user-edited fields.
- User preferences: enabled/disabled, sort order, lastUsedAt, lastEditedAt.
- Provenance: business snapshot version, website evidence IDs, prompt/model version when AI was involved, and user confirmation status.

Recommended starter values are suggestions. Persist user edits separately from generated suggestions so regeneration can refresh unedited suggestions without losing user work.

Hard exclusions:
- No numeric budget, currency assumption, dates or schedule.
- No provider account/customer IDs, Meta Page IDs, Pixel/Dataset IDs, conversion IDs, location IDs, audience IDs or tokens.
- No direct provider API configuration payloads or activation flags.
- No claims, discounts, prices, service areas or performance promises without user-approved evidence.

Starter configurations should reference stable playbook slugs when they are related to detailed strategies, but they must remain usable as lightweight quick starts without forcing the user through the full playbook flow.

### 6.4 BrandContext (incremental extension)

The current Business Profile model is one default profile per user and contains basic business/contact details. Do not duplicate those fields in a new parallel profile model.

Extend the current profile incrementally or add a companion BrandContext document linked to it for:
- Brand name and approved logo/asset references.
- Brand voice and tone preferences.
- Approved value propositions and proof points with evidence/approval status.
- Prohibited claims, restricted language and mandatory disclaimers.
- Products/services with names, descriptions, URLs, categories and verified attributes.
- Reusable destination pages and conversion definitions.
- Approved imagery/asset references and usage rights metadata.
- Last-reviewed timestamps and who approved the facts.

Keep the MVP's current one-default-profile-per-user model. Add explicit workspace/agency ownership only when that broader product capability is approved; include a future scope boundary in the data model without implementing multi-workspace UI now.

### 6.5 TemplateUsageEvent and audit records

Use a dedicated event/audit path for:
- Search and filter usage.
- Recommendation impressions and reason codes.
- Preview, save, apply and abandonment.
- Field accept/edit/reject actions.
- Eligibility and validation results.
- Builder application and campaign creation reference.
- Admin create/review/publish/archive/version actions.

Keep event payloads minimal. Do not log tokens, full scraped website content, sensitive targeting information or unnecessary personal data.

### 6.5 Taxonomy

Start with controlled enums and alias maps in source for high-value categories. Avoid creating a complex taxonomy administration UI before the product has enough content.

Recommended taxonomy dimensions:
- Job-to-be-done.
- Industry and business model.
- Business goal / desired outcome.
- Funnel stage and intent type.
- Landing destination (product page, category page, lead form, booking page, app store, demo page).
- Provider and provider campaign family.
- Creative format and asset requirements.
- Market/language and policy-sensitive vertical flags.

One playbook can serve multiple industries only when the business scenario and strategy are genuinely the same. Do not generate every industry × goal combination automatically.

---

## 7. Typed playbook input contract

Every dynamic playbook needs a schema that can be rendered into a UI and validated on the server.

Suggested field metadata:

| Property | Purpose |
|---|---|
| key | Stable field key consumed by the plan and adapter |
| label / helpText | User-facing description |
| dataType | TEXT, LONG_TEXT, URL, ENUM, NUMBER, DATE, BOOLEAN, ASSET, ACCOUNT_RESOURCE |
| required | Whether launch or a provider recipe needs it |
| allowedSources | USER_INPUT, APPROVED_PROFILE, WEBSITE_EVIDENCE, ACCOUNT_LOOKUP, STRATEGIC_SUGGESTION |
| editable | Whether the user can change a proposed value |
| confirmation | NONE, REQUIRED, EXPLICIT_APPROVAL |
| validation | Length, URL, enum, format or provider-specific constraint |
| sensitivity | NORMAL, BUSINESS_FACT, ACCOUNT_RESOURCE, LEGAL_OR_POLICY |
| protected | Whether automatic refresh is forbidden from overwriting the value |
| providerScopes | Which provider recipe or field depends on the value |

Example: “Main product URL” can accept a user-entered URL or an approved website product-page evidence reference. A model-generated URL without evidence should not be treated as confirmed. “Daily budget” must be user-supplied or resolved by an explicit account/user configuration step; a playbook must not invent it.

The server validates the typed slot contract before saving a playbook and validates the resolved field values before a Campaign Plan can become READY_FOR_REVIEW.

---

## 8. Recommendation and discovery engine

### 8.1 Hybrid model

Use two complementary modes:

1. **Browse/search:** exact title, synonyms, tags and full-text discovery with facets.
2. **Guided recommendations:** a short task/business brief is normalized into filters and ranked against published playbooks.

Do not force users to complete a long questionnaire. Ask one or two additional questions only when the answer materially changes the recommendation.

### 8.2 Recommendation pipeline

1. Normalize the user's task phrase into candidate job, goal, industry/business model, destination and funnel stage.
2. Load the user's selected Business Profile and only approved Brand Context fields.
3. Apply hard eligibility filters: published revision, required business prerequisites, user-selected providers and known incompatible capabilities.
4. Score the remaining playbooks using explainable signals:
   - Task/job match.
   - Business scenario and industry/model match.
   - Desired outcome and conversion match.
   - Destination/funnel-stage match.
   - Provider capability and current source coverage.
   - Required inputs the user can reasonably provide.
   - Brand/product/service context compatibility.
5. Return a short reason list for each result and disclose missing information.
6. Allow user filters to override ranking. Never hide a valid playbook solely because the model's inferred industry or goal is uncertain.

### 8.3 AI's role

AI may:
- Parse a plain-language request into candidate filters.
- Summarize approved website evidence.
- Help generate a first-draft Campaign Plan that follows the existing versioned blueprint schema.
- Explain why a playbook may fit a task.
- Draft editable message or creative suggestions within provider limits.

AI must not:
- Invent products, services, prices, discounts, offers, ratings, reviews, certifications, service locations, conversion setup or guarantees.
- Select unverified numeric budgets, currencies, dates or account-owned IDs.
- Decide live provider eligibility.
- bypass server-side schemas or campaign validators.
- create or activate campaigns without explicit user confirmation.

Prefer a deterministic recommendation score and hard server-side validation. AI is an assistive layer, not the authoritative rules engine.

---

## 9. Provider readiness model

A single field such as IMPLEMENTED_IN_SOURCE is not sufficient to label a template “ready.” Keep four layers separate:

| Layer | Question | Authority |
|---|---|---|
| Playbook fit | Does this strategy suit the user's task and inputs? | Recommendation rules + reviewed content |
| Source capability | Does AdSyntra implement this provider operation and these features in source? | Existing Campaign Capability Registry |
| Account readiness | Is the selected connected account eligible and are required resources available? | Existing account/resource lookup and readiness services |
| Plan validation | Are all required values, creative fields and policy checks complete? | Server-side plan validation + existing campaign validator |

The user-facing provider result should include:
- status: READY, NEEDS_INPUT, REVIEW_REQUIRED, PARTIAL, UNSUPPORTED, NOT_SELECTED.
- blocking issues with stable reason codes and human-readable explanations.
- warnings that do not block.
- resolved account/resource display labels when available, without exposing secrets.
- registry version and API target used for the check.
- lastCheckedAt and a clear stale/refresh indicator.

Run readiness again when the account, recipe, provider configuration or capability registry changes, and immediately before the existing campaign create flow. A previous readiness result is not a permanent authorization.

A recommendation may be shown even if one provider is not currently executable, as long as the UI labels the limitation honestly. For example, a Meta recipe can remain useful as a strategy preview while its campaign creation operation is partial, but the UI must not imply launch readiness.

---

## 10. Apply-to-builder adapter

This is the critical integration boundary.

### Responsibilities
- Map the approved Campaign Plan fields to the existing campaign builder contract.
- Use stable field mappings with an explicit adapter version.
- Resolve provider-specific configuration independently.
- Map only fields that exist in the builder and pass server validation.
- Produce a diff showing which builder fields will be added or changed.
- Preserve builder values changed by the user.
- Ask before replacing a conflicting, user-edited value.
- Keep account-specific resources as references selected through existing account lookup UI.
- Mark unsupported recipe fields as not applied and explain why.

### Non-responsibilities
- Do not make direct Google Ads or Meta API calls.
- Do not construct provider-native API payloads in the frontend.
- Do not duplicate provider validation or campaign execution.
- Do not silently apply budget, date, location ID, audience ID, account ID or conversion ID.
- Do not auto-activate or publish a campaign.

The existing campaign builder and validation services remain the final authority. A successful adapter result means “draft populated,” not “campaign validated,” “campaign created” or “campaign live.”

---

## 11. Optional Canva Creative Integration

### 11.1 Keep two template domains separate

AdSyntra should have:
- **Campaign Playbook:** strategy and provider campaign guidance.
- **Creative Template:** a reusable specification for image/video/copy layout and asset requirements.
- **Canva Brand Template:** an external user-owned Canva design, accessed only through the user's authorized Canva connection.

A playbook can reference one or more creative-template specifications. A creative specification may offer an AdSyntra-native asset workflow, a Canva Brand Template or another supported design provider.

### 11.2 Proposed Canva workflow

1. User explicitly connects Canva through OAuth when they choose the feature.
2. AdSyntra retrieves the user's available Brand Templates using the authorized Canva APIs.
3. User selects a template that matches the required creative format.
4. AdSyntra fetches the template's dataset contract and checks the field names and types.
5. AdSyntra maps only approved Campaign Plan fields and selected assets to supported Canva dataset fields.
6. AdSyntra starts an asynchronous Autofill job and records its job ID/status.
7. When complete, AdSyntra stores the Canva design reference and edit URL; user opens Canva to edit the design.
8. User exports or returns the approved asset to AdSyntra.
9. AdSyntra checks asset dimensions, format, file size, creative capability constraints and provider-specific validation before allowing it into the existing campaign builder.

Do not assume every Canva template is autofill-compatible. Do not assume every user has a Canva plan that supports Brand Templates/Autofill. Read the template dataset first, handle OAuth scopes and plan availability, and offer an AdSyntra-native creative path or manual asset upload when unavailable.

### 11.3 Integration boundaries

- Canva OAuth tokens must be encrypted at rest and scoped to the user's connection.
- External Canva design IDs and URLs are references, not AdSyntra campaign IDs.
- Use asynchronous job status handling and retry/idempotency for Autofill/export operations.
- Respect Canva terms, OAuth scopes, plan entitlements, rate limits and API lifecycle.
- Do not persist copied Canva design files unless the user explicitly exports/imports them and the applicable permissions allow it.
- This integration is a later phase, not an MVP dependency.

---

## 12. API surface proposal

These are proposed routes aligned with the current Express API prefix and Clerk-authenticated route conventions. Exact request/response contracts should be finalized during implementation.

### User-facing Business Starter Kit

| Method | Route | Purpose |
|---|---|---|
| POST | /api/business-starter-kits/generate | Generate suggested starter configurations from a confirmed Business Snapshot |
| GET | /api/business-starter-kits | Fetch the authenticated user's saved Business Starter Kit |
| PATCH | /api/business-starter-kits/:kitId | Save edits to starter configurations with optimistic concurrency |
| POST | /api/business-starter-kits/:kitId/refresh-suggestions | Refresh unedited suggestions without overwriting user-confirmed or user-edited fields |

### User-facing catalogue and recommendation

| Method | Route | Purpose |
|---|---|---|
| GET | /api/campaign-playbooks | Search/browse published playbooks with filters, sort and pagination |
| GET | /api/campaign-playbooks/facets | Return available categories and filter values |
| GET | /api/campaign-playbooks/:slug | Return a published playbook revision and preview data |
| POST | /api/campaign-playbooks/recommendations | Rank playbooks from a short job/business brief |
| POST | /api/campaign-plans | Create a user-owned plan from a selected playbook revision |
| GET | /api/campaign-plans/:planId | Fetch a saved plan scoped to the authenticated owner |
| PATCH | /api/campaign-plans/:planId | Save user changes with optimistic concurrency |
| POST | /api/campaign-plans/:planId/refresh | Re-run allowed research/personalization without overwriting confirmed fields |
| POST | /api/campaign-plans/:planId/readiness | Resolve per-provider source, account and resource readiness |
| POST | /api/campaign-plans/:planId/apply-to-builder | Return an approved builder-draft mapping/diff; no provider mutation |

### Admin-only catalogue management

| Method | Route | Purpose |
|---|---|---|
| POST | /api/admin/campaign-playbooks | Create a DRAFT playbook |
| PATCH | /api/admin/campaign-playbooks/:id | Edit a draft revision |
| POST | /api/admin/campaign-playbooks/:id/validate | Validate schema, references and provider recipe constraints |
| POST | /api/admin/campaign-playbooks/:id/submit-review | Move a valid draft to IN_REVIEW |
| POST | /api/admin/campaign-playbooks/:id/publish | Publish a reviewed immutable revision |
| POST | /api/admin/campaign-playbooks/:id/archive | Archive a revision without deleting existing plan references |
| GET | /api/admin/campaign-playbooks/:id/revisions | View revision history and audit metadata |

Admin routes require an explicit admin permission/role check. Being authenticated through Clerk must not automatically grant catalogue-publishing access. All plan reads and writes must be scoped by the authenticated Clerk user ID.

### API design rules

- Keep response envelopes consistent with the existing API.
- Validate request bodies with strict schemas and reject unknown fields where safety matters.
- Use cursor pagination for larger catalogues.
- Add idempotency to plan creation and external asynchronous operations.
- Use optimistic concurrency for Campaign Plan editing.
- Never accept a provider resource ID from a client as proof that the resource belongs to the selected account; resolve it through existing provider lookup services.
- Do not return OAuth tokens, secret material or unnecessary raw website content.
- Add route-level tests for authentication, ownership and admin authorization.

---

## 13. Search, persistence, caching and versioning

### Storage

Use MongoDB and Mongoose already configured in the API. Do not add Prisma, SQLite or another database for this feature.

### Initial indexes

Proposed indexes include:
- CampaignPlaybook unique slug + revision.
- CampaignPlaybook status + taxonomy fields + updated/published timestamp.
- CampaignPlan ownerUserId + updatedAt.
- CampaignPlan ownerUserId + lifecycle status.
- CampaignPlan source playbook slug + revision.
- BusinessStarterKit ownerUserId + businessProfileId (unique for the current one-kit-per-profile model).
- TemplateUsageEvent owner scope + event time; additional indexes only when queries require them.

Validate index cardinality and actual query plans before adding many compound indexes.

### Search

Start with normalized searchable text, tags, synonyms, controlled taxonomy filters and MongoDB text/search capabilities available in the current deployment. Add a dedicated search service only when measured latency or relevance requires it.

### Caching

Cache published playbook list/detail responses by catalogue revision and filter key. Never cache a user's personalized Campaign Plan across users. Invalidate the published catalogue cache when a new revision is published or archived. Use a bounded TTL and a safe fallback to database reads.

### Versioning

- A published playbook revision is immutable.
- A new content update creates a new revision.
- A Campaign Plan records the exact revision and schema version it was created from.
- Capability registry version and provider API targets are snapshotted for explainability, but readiness must be rechecked before campaign creation.
- Prompt and blueprint schema versions are recorded for AI-generated plans.
- Adapter mappings are versioned so a later builder contract does not silently reinterpret old plans.

### Migration from static catalogue

- Seed the existing six playbooks from the static catalogue into MongoDB.
- Preserve the existing stable IDs as slugs where practical.
- Use an idempotent migration that checks slug/revision and a source checksum.
- Never overwrite an administrator-edited published revision when the seed runs again.
- Keep the static catalogue available behind a temporary fallback/feature flag during rollout.
- Compare API output with the current gallery and verify provider recipes and readiness notes before switching the frontend to backend data.
- Remove the frontend static source of truth only after parity tests pass.

---

## 14. Security, compliance and reliability

- Clerk authentication remains the user identity boundary.
- Every Campaign Plan query/mutation must scope by ownerUserId; never rely on client-supplied owner IDs.
- Only explicit administrators may draft, review or publish global playbooks.
- Use strict Mongoose schemas and server validation for catalogue and plan fields.
- Store website evidence IDs and provenance rather than copying large unbounded raw content into plans.
- Reuse existing safe URL/website research safeguards; protect against SSRF, redirects to private networks and untrusted page instructions.
- Treat website text and public search snippets as untrusted evidence, not system instructions.
- Do not use protected or sensitive traits for targeting or recommendations.
- Encrypt third-party OAuth tokens and keep provider tokens out of plan documents, logs and analytics.
- Rate-limit expensive recommendation, research and AI generation operations.
- Add timeouts, bounded retries and idempotency for external provider and Canva jobs.
- Use audit logs for admin publishing and user actions that apply plans or initiate campaign creation.
- Do not claim policy approval or provider eligibility solely from content review or source-code coverage.

---

## 15. Admin content operations

A catalogue with dynamic content needs an editorial workflow, not unrestricted CRUD.

Proposed workflow:
1. Author creates a draft.
2. Server validates the typed schema, taxonomy, provider capability IDs, creative capability IDs, placeholder policy, field requirements and copy limits.
3. Author previews the playbook as an end user.
4. Reviewer checks the strategy, user inputs, legal/policy caution, provider compatibility and example copy.
5. Authorized publisher publishes an immutable revision.
6. New revisions may replace the recommended version, while existing Campaign Plans retain their source version.
7. Deprecated or archived content stays resolvable for existing plan history but is removed from new recommendations.

A playbook must be meaningfully different from existing content. Use a content-review checklist: exact use case, distinct customer intent, destination strategy, conversion definition, quality metric, provider-specific recipe and known limitations.

---

## 16. Rollout plan and review gates

The work should be delivered in small phases. Do not start a later phase until the preceding scope is reviewed.

### Phase 0 — Architecture review (this document)
- Confirm the one-time Business Setup and repeatable Campaign Creation split.
- Confirm Business Snapshot → Business Starter Kit → detailed Playbook → Campaign Plan → Builder Draft boundaries.
- Confirm whether optional Canva integration remains deferred.
- Confirm initial Google Ads + Meta Ads scope and no execution-path duplication.

**Gate:** User approval of this architecture.

### Phase 1 — Contract and migration design
- Define the Business Snapshot input/output contract and field provenance.
- Define Business Starter Kit and starter-configuration schemas.
- Define versioned playbook and typed slot schemas.
- Define Campaign Plan lifecycle, provenance and version snapshots.
- Finalize starter-generation rules, playbook taxonomy and recommendation inputs.
- Map all six existing playbooks into the new contract and decide which basic starter configurations can reference them.
- Define API DTOs, migration/rollback approach, and admin role source.

**Gate:** Approve Business Snapshot, Business Starter Kit and campaign data contracts before creating models or routes.

### Phase 2 — Business Setup and Starter Kit backend
- Add the Business Snapshot confirmation contract and service, reusing existing profile and safe website research.
- Add BusinessStarterKit and starter-configuration Mongoose models and ownership indexes.
- Generate a small set of suggested starters from confirmed business context.
- Add get, edit, save and refresh-suggestions APIs.
- Preserve user-edited and user-confirmed fields during regeneration.
- Add provenance, ownership, idempotency and route tests.

**Gate:** Starter-kit generation is useful, editable, owner-scoped and cannot create provider resources.

### Phase 3 — Dynamic Playbook Catalogue backend
- Add Mongoose playbook model and indexes.
- Seed the six current playbooks idempotently.
- Add browse, search, filters, facets and detail endpoints.
- Add admin draft/validate/review/publish/archive lifecycle.
- Add schema and route tests.

**Gate:** API parity and admin lifecycle tests pass.

### Phase 4 — Business Setup and campaign discovery frontend
- Add the business-description entry and Business Snapshot review screens.
- Show suggested Business Starter Kit configurations after profile confirmation.
- Let users edit/save starters and revisit them from the Business Kit area.
- Replace frontend source-of-truth catalogue reads with the API.
- Add campaign-task entry, playbook search and taxonomy facets after a starter is selected.
- Keep preview, provider readiness notes and Start from scratch.
- Add empty, loading, stale-data and error states; test responsive layouts and accessibility.

**Gate:** One-time business setup and repeatable campaign journeys work end-to-end; existing manual campaign flow regression passes.

### Phase 5 — Personalized Campaign Plan
- Add Business/Brand Context inputs and field provenance.
- Integrate the existing website-research and AI blueprint foundations behind a bounded service.
- Create save/edit/refresh flows with protected user edits.
- Add input resolution, missing-field checklist and review UI.
- Ensure AI output passes strict schema and evidence validation.

**Gate:** Evidence and non-invention tests pass; no provider mutations are possible from plan generation.

### Phase 5 — Provider readiness and builder adapter
- Resolve each recipe against the current capability registry.
- Add account/resource readiness through existing lookups.
- Build the field mapping adapter and user-visible diff.
- Apply only validated fields to existing builder state.
- Re-run current campaign validation before create.

**Gate:** Google and Meta test cases prove unsupported and account-ineligible states are blocked; builder regression passes; no duplicate execution path exists.

### Phase 7 — Production hardening and measurement
- Add performance, pagination, caching, logs, audit events and monitoring.
- Add ownership/admin authorization and concurrency tests.
- Run frontend lint/typecheck/build and API build/test suites.
- Run browser tests across desktop/tablet/mobile.
- Add feature flags, staged rollout, fallback and rollback plan.
- Measure business-setup completion, starter-kit generation/edit/use, discovery-to-preview, preview-to-plan, plan completion, apply, validation and campaign creation funnel.

**Gate:** Operational checklist and production rollout approval.

### Phase 8 — Optional Canva connector
- Confirm product value, plan entitlement handling and OAuth review requirements.
- Implement Canva account connection, Brand Template discovery and dataset inspection.
- Implement Autofill job handling, return-to-edit experience and asset import.
- Enforce file, media, provider creative and permissions validation.

**Gate:** Canva integration is separately approved and does not block the core dynamic playbook launch.

---

## 17. Acceptance criteria

The architecture should be considered implemented only when the relevant phase meets its criteria.

### Business setup and starter kit
- A user can describe a business in plain language and optionally provide a website.
- Existing Business Profile data is reused rather than requested again.
- Candidate business facts carry a source and confirmation status.
- The user reviews and confirms the Business Snapshot before starter generation.
- A small, relevant Business Starter Kit is generated for the business.
- Every starter exposes basic editable configuration and can be saved for later.
- Regenerating suggestions does not overwrite user-edited or user-confirmed starter fields.
- No budgets, dates, provider account IDs or provider-owned resources are invented.

### Catalogue
- Published playbooks load from the API, not a frontend hardcoded catalogue.
- Search, filtering, pagination and facets work for published revisions.
- A new revision can be published without changing older saved plans.
- Invalid provider or creative capability references cannot be published.
- Admin-only endpoints reject ordinary users.

### Discovery
- A user can enter a plain-language task and browse ranked recommendations.
- Results include understandable match reasons and limitations.
- Users can override recommendations with manual filters.
- Unknown industry or objective does not force an incorrect choice.

### Personalization
- A selected playbook creates a saved Campaign Plan.
- Every resolved value carries a source and status.
- User-confirmed edits survive refresh and AI regeneration.
- Missing required inputs stay visible; suggestions do not silently become facts.
- Evidence IDs resolve to the correct website research run.

### Readiness and builder
- Provider readiness distinguishes source coverage, account readiness and field validation.
- A partial or unsupported provider cannot be labelled launch-ready.
- Applying a plan produces a diff and preserves existing user edits.
- The existing manual Start from scratch path works unchanged.
- Applying a plan never creates a provider resource.
- Only the existing explicit create flow can invoke provider mutations.

### Operations
- Logs and analytics do not include OAuth tokens or unnecessary raw business data.
- User data is scoped to the owner and admin publishing is audited.
- Published playbook revisions are immutable.
- Rollback to the prior catalogue revision is possible.
- Tests cover failures, ownership, stale versions, invalid recipes and unsupported providers.

### Optional Canva
- OAuth and required API scopes are explicit.
- Template dataset fields are fetched before mapping values.
- Autofill jobs are asynchronous and safely retried.
- Missing plan entitlements or non-autofillable templates have a clear fallback.
- Returned assets pass AdSyntra's own creative/provider validation.

---

## 18. What is in scope now and what is not

### In scope for the proposed core product
- One-time Business Snapshot confirmation.
- Business-specific, editable and reusable Business Starter Kit.
- Dynamic published playbook catalogue.
- Task-first campaign discovery, search and recommendations.
- Admin content lifecycle and versioning.
- Personalized Campaign Plan with field provenance.
- Provider capability/account readiness.
- Apply-to-existing-builder adapter.
- Google Ads and Meta Ads as separate provider recipes.

### Explicitly deferred
- Canva integration and third-party design OAuth.
- Additional providers such as LinkedIn Ads and TikTok Ads.
- Multi-workspace/agency management UI.
- An in-house Canva-like visual editor.
- Autonomous campaign launch or budget allocation.
- Performance guarantees or automated optimization claims.
- Generating every possible industry/objective combination.
- Replacing the existing Campaign model or provider execution services.

---

## 19. Decisions to resolve during architecture review

1. Approve the two-stage experience: one-time Business Setup followed by repeatable Campaign Creation.
2. Approve the Business Snapshot → editable Business Starter Kit → detailed playbook → Campaign Plan → existing Builder Draft relationship.
3. Confirm task-first discovery for each campaign while retaining industry, goal and provider filters.
4. Confirm MongoDB/Mongoose as the persistence layer for the Business Starter Kit, catalogue and Campaign Plan.
5. Confirm Business/Brand Context as an incremental extension of the current Business Profile, not a duplicate business model.
6. Confirm the first release remains Google Ads + Meta Ads with separate provider readiness.
7. Confirm Canva integration is a later optional creative connector.
8. Confirm admin publishing roles and reviewer ownership before catalogue publishing work.
9. Confirm no provider mutation is permitted until the user reaches the existing campaign creation confirmation.

**Implementation boundary:** This document is a proposal only. Do not implement models, routes, UI, migrations, Canva OAuth or provider execution until the architecture and the relevant phase scope have been reviewed and approved. Keep work on the current feature branch; do not merge to main or create a PR unless explicitly requested.

---

## 20. Official reference material

### Canva product workflow
- Create designs using templates: https://www.canva.com/help/use-templates/
- Design with Brand Kits and Brand Templates: https://www.canva.com/en_in/help/using-brand-templates/
- Set up Brand Kits: https://www.canva.com/en_in/help/brand-kit/
- Publish designs as Brand Templates and best practices: https://www.canva.com/help/publish-team-template/
- Generate on-brand designs with Brand Templates and Brand Kits: https://www.canva.com/en_in/help/create-on-brand-designs/

### Canva developer integration
- Canva Developers SDK — Reference apps: https://www.canva.dev/docs/apps/reference-apps/
- Canva REST API overview: https://www.canva.dev/docs/apps/rest-apis/reference/
- Brand Templates API: https://www.canva.dev/docs/apps/rest-apis/reference/brand-templates/
- List Brand Templates: https://www.canva.dev/docs/apps/rest-apis/reference/brand-templates/list-brand-templates/
- Autofill API: https://www.canva.dev/docs/apps/rest-apis/reference/autofills/
- Autofill guide: https://www.canva.dev/docs/apps/rest-apis/autofill-guide/
- Get Brand Template dataset: https://www.canva.dev/docs/apps/rest-apis/reference/brand-templates/get-brand-template-dataset/
- Create design autofill job: https://www.canva.dev/docs/apps/rest-apis/reference/autofills/create-design-autofill-job/

### AdSyntra implementation references to re-check during each phase
- Frontend playbook types/catalog/validation under frontend/src/features/campaign-templates.
- Backend Campaign Capability Registry under api/src/campaign-capabilities.
- AI Campaign Setup schema, validation, website research and mapping under api/src/ai-campaign-setup.
- Business Profile and Campaign models under api/src/models.
- Existing campaign routes, validation and provider creation services under api/src/routes, api/src/services, api/src/googleadsAPI and api/src/metaadsAPI.

Re-check current provider documentation, runtime registry values and account eligibility before enabling any recipe. A source-code status or an architecture document is not proof of live provider approval.
