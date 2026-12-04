import type {
  CampaignTemplate,
  CampaignTemplateFilter,
  CampaignTemplateIndustry,
  CampaignTemplateCreativeSuggestions,
} from "./campaign-template.types";

export const CAMPAIGN_TEMPLATE_CATALOG_VERSION = "2.0.0";

function googleSearchRecipe(
  providerObjective: string,
  creative: CampaignTemplateCreativeSuggestions,
  readinessNote: string,
) {
  return {
    provider: "googleAds" as const,
    campaignCapabilityId: "googleAds.search",
    creativeCapabilityId: "google-search-responsive-search",
    builderCampaignType: "SEARCH",
    providerObjective,
    performanceGoalSuggestion: "CONVERSIONS",
    adFormat: "RESPONSIVE_SEARCH",
    sourceCoverage: "IMPLEMENTED_IN_SOURCE" as const,
    readinessNote,
    creative,
  };
}

function metaImageRecipe(
  providerObjective: string,
  creative: CampaignTemplateCreativeSuggestions,
) {
  return {
    provider: "metaAds" as const,
    campaignCapabilityId: "metaAds.campaign",
    creativeCapabilityId: "meta-single-image",
    builderCampaignType: "CAMPAIGN",
    providerObjective,
    adFormat: "SINGLE_IMAGE",
    sourceCoverage: "PARTIAL" as const,
    readinessNote:
      "Meta campaign orchestration is partial in the current source registry. Treat this as a creative/strategy reference only until runtime capability checks and the provider validation flow explicitly allow the setup.",
    creative,
  };
}

/**
 * Versioned, strategy-led playbooks. These are not guaranteed-performance recipes
 * and do not contain spend, account IDs, audience IDs, conversion IDs or targeting IDs.
 * Google Search references existing source capability; Meta remains partial/gated.
 */
export const CAMPAIGN_TEMPLATE_CATALOG: CampaignTemplate[] = [
  {
    id: "ecommerce-category-intent-sales",
    version: 2,
    name: "Capture shoppers ready to buy",
    description:
      "A category-led Search plan for people actively comparing products and looking where to purchase.",
    industry: "ECOMMERCE",
    businessGoal: "SALES",
    tags: ["high purchase intent", "category search", "product detail page"],
    playbook: {
      bestFor:
        "Stores with a focused product category, clear product pages and a way to measure completed purchases.",
      businessScenario:
        "You sell multiple products in one category and want to reach people who already know what they need, rather than paying to introduce the category to everyone.",
      customerJourney:
        "Search for a product/category → compare options → review product details, delivery and returns → purchase.",
      intentSegments: [
        {
          name: "Category + buying intent",
          intent: "People searching for the category with an explicit shopping intent.",
          exampleSearches: ["buy [product category] online", "[product category] shop", "best [product type] to buy"],
          messageAngle: "Show the relevant range and the specific product-selection help the store genuinely offers.",
          negativeKeywordThemes: ["free", "jobs", "repair manual", "DIY"],
        },
        {
          name: "Specific product or model",
          intent: "People searching for a product type, model or differentiating feature.",
          exampleSearches: ["[brand] [model]", "[product] with [verified feature]", "[product type] price"],
          messageAngle: "Match the exact product query to a detailed product page; do not claim a feature unless it is verified.",
        },
        {
          name: "Brand demand",
          intent: "People already looking for the store or brand.",
          exampleSearches: ["[brand name] official store", "[brand name] products", "[brand name] [category]"],
          messageAngle: "Make it easy to reach the official store and find the intended product range.",
        },
      ],
      landingPageChecklist: [
        "Send each product/model query to the exact matching product page, not the homepage.",
        "Make current price, stock, shipping, returns and payment information easy to find.",
        "Show real product images, specifications, sizing or compatibility details where relevant.",
        "Keep the purchase path usable on mobile and make checkout errors visible.",
      ],
      primaryConversion: "Completed purchase / order confirmation.",
      qualitySignals: [
        "Purchase conversion rate by product category.",
        "Revenue and value per order, not clicks alone.",
        "Search terms that generate product views but no meaningful cart or purchase activity.",
      ],
      creativeAngles: [
        "Product-fit angle: who the product is designed for and what need it serves.",
        "Feature-proof angle: one verified feature shown with a clear product detail.",
        "Choice angle: help shoppers compare relevant variants without unsupported superlatives.",
      ],
      experiments: [
        "Compare category-led headlines against specific product/model-led headlines.",
        "Compare a broad category landing page with a tightly matched product collection page.",
      ],
      avoid: [
        "Do not insert made-up discounts, scarcity, delivery promises, review counts or product certifications.",
        "Do not optimize only for cheap clicks when the business goal is completed purchases.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "SALES",
        {
          headlines: [
            "Shop [Product Category] Online",
            "[Product/Model] at [Brand Name]",
            "Explore [Verified Product Range]",
            "Compare [Product Type] Options",
          ],
          descriptions: [
            "Explore [Brand Name]'s [product category] range. Review product details and choose the right option for your needs.",
            "See specifications, current availability and purchase details for [product/model] on our official store.",
          ],
          keywordThemes: [
            "buy [product category] online",
            "[product/model] price",
            "[brand] official store",
          ],
          callToActionSuggestions: ["Shop now", "View product"],
        },
        "Google Search campaign creation exists in source. Account eligibility, purchase measurement, keyword review and all normal builder validation still apply.",
      ),
      metaAds: metaImageRecipe("OUTCOME_SALES", {
        primaryTexts: [
          "Looking for [product category]? Explore the [Brand Name] range and compare product details before choosing.",
          "See [Product Name] up close. Review its verified features and find the product information you need.",
        ],
        headlines: ["Explore [Product Category]", "View [Product Name]"],
        descriptions: ["See product details on our website."],
        callToActionSuggestions: ["SHOP_NOW", "LEARN_MORE"],
        creativeDirection:
          "Use a real product photograph or a short product-in-use concept. Make one product benefit visible; do not fabricate a price or offer.",
      }),
    },
    requiredUserInputs: [
      "Store/brand name",
      "Product category and exact product URLs",
      "Verified differentiators and product specifications",
      "Current price, stock and delivery information if included in ad copy",
      "Purchase confirmation URL or event definition",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Verified purchase conversion action",
      "Meta Ad Account and Page identity if Meta is selected",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Budget, schedule, account resources and conversion IDs must be selected in the existing builder.",
    ],
  },
  {
    id: "ecommerce-new-collection-discovery",
    version: 2,
    name: "Introduce a new collection",
    description:
      "A discovery-led plan for bringing relevant visitors to a new range before they know the exact product they want.",
    industry: "ECOMMERCE",
    businessGoal: "WEBSITE_TRAFFIC",
    tags: ["new collection", "product discovery", "consideration"],
    playbook: {
      bestFor:
        "Stores launching a new collection or category with enough useful content to help visitors explore and compare.",
      businessScenario:
        "Customers may be interested in the category but are not yet searching for a particular model. The job is to earn a relevant visit and help them narrow their options.",
      customerJourney:
        "Discover a need or style → browse the collection → compare products → open a product detail page.",
      intentSegments: [
        {
          name: "Category exploration",
          intent: "People exploring a product category without a specific brand or model.",
          exampleSearches: ["[product category] collection", "types of [product]", "[product category] online"],
          messageAngle: "Lead with what is included in the collection and who it is useful for.",
          negativeKeywordThemes: ["jobs", "wholesale", "free download", "repair"],
        },
        {
          name: "Feature or style exploration",
          intent: "People narrowing options using material, style, size or a verified feature.",
          exampleSearches: ["[product] for [use case]", "[material/style] [product]", "[product] with [verified feature]"],
          messageAngle: "Show how the collection helps customers compare relevant options.",
        },
      ],
      landingPageChecklist: [
        "Create a collection page dedicated to this launch; do not send all traffic to the homepage.",
        "Explain what is new and how the products differ.",
        "Include filters, clear product photography and links to detailed product pages.",
        "Track meaningful product views and downstream purchases separately from page visits.",
      ],
      primaryConversion: "Qualified collection-page visit as the traffic objective; monitor purchases as a downstream business outcome.",
      qualitySignals: [
        "Engaged collection sessions and product-detail views.",
        "Add-to-cart and purchase rate from visitors acquired by the campaign.",
        "Search terms and placements that produce shallow or irrelevant visits.",
      ],
      creativeAngles: [
        "Collection tour: show the range and the categories inside it.",
        "Use-case angle: demonstrate when or why a customer might need the product.",
        "Comparison angle: help users understand the difference between product options.",
      ],
      experiments: [
        "Test a collection overview against a use-case-specific landing page.",
        "Test product-in-context imagery against a clean catalogue image.",
      ],
      avoid: [
        "Do not call a collection new unless it is genuinely new.",
        "Do not judge success by sessions alone; inspect product exploration and purchase quality.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "WEBSITE_TRAFFIC",
        {
          headlines: [
            "Explore the [Collection Name]",
            "Find [Product Type] for [Use Case]",
            "Discover [Brand Name]'s Range",
            "Compare [Product Category] Options",
          ],
          descriptions: [
            "Browse the [Collection Name] from [Brand Name]. Compare styles, details and options in one place.",
            "Explore products for [use case] and open the product details that match your needs.",
          ],
          keywordThemes: [
            "[product category] collection",
            "[product type] for [use case]",
            "explore [product category]",
          ],
          callToActionSuggestions: ["Explore", "View collection"],
        },
        "Google Search source workflow exists. Confirm the destination page and validate that traffic quality can be measured downstream.",
      ),
      metaAds: metaImageRecipe("OUTCOME_TRAFFIC", {
        primaryTexts: [
          "A closer look at the [Collection Name]. Explore the range, compare options and find the products that fit your needs.",
          "Shopping for [use case]? See the [Brand Name] collection and browse the details before you decide.",
        ],
        headlines: ["Discover the New Range", "Explore [Collection Name]"],
        descriptions: ["Browse the collection."],
        callToActionSuggestions: ["LEARN_MORE", "SHOP_NOW"],
        creativeDirection:
          "Use a carousel-like sequence only if the later creative builder supports it; for the current single-image recipe, lead with one clear collection image and a focused message.",
      }),
    },
    requiredUserInputs: [
      "Store/brand name",
      "Collection name and launch status",
      "Collection landing page URL",
      "Primary use cases and verified product differences",
      "Analytics events for product views and purchases",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Google Ads conversion/analytics configuration if used",
      "Meta Ad Account and Page identity if Meta is selected",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Do not prefill budgets or account-owned tracking resources.",
    ],
  },
  {
    id: "local-service-area-quote-leads",
    version: 2,
    name: "Turn local service searches into quote requests",
    description:
      "A service-and-location Search plan that separates high-intent requests from broad research traffic.",
    industry: "LOCAL_SERVICES",
    businessGoal: "LEADS",
    tags: ["local intent", "quote requests", "service areas"],
    playbook: {
      bestFor:
        "Service businesses that quote or book work after understanding the customer's location and requirements.",
      businessScenario:
        "People are searching for a provider in a defined service area. The campaign should route them to the right service information and make it easy to request a quote.",
      customerJourney:
        "Search for service + place → compare local providers → review service details and proof → call or submit a quote request.",
      intentSegments: [
        {
          name: "Core service + location",
          intent: "People explicitly looking for the service in an area the business actually serves.",
          exampleSearches: ["[service] in [city]", "[service] [locality]", "[business type] near [area]"],
          messageAngle: "State the exact service and service area; use only verified credentials and proof.",
          negativeKeywordThemes: ["jobs", "career", "training course", "DIY", "free"],
        },
        {
          name: "Quote or booking intent",
          intent: "People ready to speak to a provider or compare an estimate.",
          exampleSearches: ["[service] quote [city]", "book [service] [area]", "[service] estimate"],
          messageAngle: "Explain what information is needed to provide a quote and what happens after enquiry.",
        },
        {
          name: "Specific service need",
          intent: "People searching for a particular job, repair or service variation.",
          exampleSearches: ["[specific job] service [city]", "[problem] repair [area]", "[service variant] provider"],
          messageAngle: "Match the ad and landing page to the exact job rather than sending every search to a generic services page.",
        },
      ],
      landingPageChecklist: [
        "List only the cities/localities the business genuinely serves.",
        "Show the exact service, examples of work and a clear phone/quote action.",
        "Explain what details are needed to provide an accurate estimate.",
        "Display verified contact details, opening hours and any applicable licence information.",
      ],
      primaryConversion: "A qualified quote form submission or connected call that meets the business's quality definition.",
      qualitySignals: [
        "Qualified enquiries by service and locality.",
        "Call answer rate and quote-to-job rate where the business tracks them.",
        "Out-of-area, job-seeker and DIY search terms.",
      ],
      creativeAngles: [
        "Service clarity: identify the exact job the business performs.",
        "Local proof: show real completed work from the service area when permission is available.",
        "Process clarity: explain the enquiry or quote process without promising a response time.",
      ],
      experiments: [
        "Compare a service-specific page with a general services page.",
        "Compare quote-request language with appointment/contact language.",
      ],
      avoid: [
        "Do not advertise locations the business does not serve.",
        "Do not invent emergency availability, response times, certifications, reviews or guarantees.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "LEAD",
        {
          headlines: [
            "[Service] in [City]",
            "Request a [Service] Quote",
            "[Business Name] — [Service]",
            "Service for [Locality]",
          ],
          descriptions: [
            "Need [service] in [area]? Review the service details and tell [Business Name] what work you need.",
            "Request information about [service]. Share your location and requirements so the team can assess the job.",
          ],
          keywordThemes: [
            "[service] in [city]",
            "[service] quote [area]",
            "[specific job] provider [city]",
          ],
          callToActionSuggestions: ["Request a quote", "Contact us"],
        },
        "Google Search creation exists in source. The user must configure the actual service area, lead measurement and contact destination in the builder.",
      ),
      metaAds: metaImageRecipe("OUTCOME_LEADS", {
        primaryTexts: [
          "Need help with [specific service] in [service area]? See what [Business Name] can help with and send your requirements.",
          "Planning [service]? Review the work we do and contact [Business Name] to discuss your project.",
        ],
        headlines: ["Discuss Your [Service] Need", "Request Service Details"],
        descriptions: ["Tell us about the work."],
        callToActionSuggestions: ["CONTACT_US", "LEARN_MORE"],
        creativeDirection:
          "Use an authentic team, work-in-progress or completed-project image. The image must represent the actual service offered.",
      }),
    },
    requiredUserInputs: [
      "Business name",
      "Exact services offered",
      "Verified service areas",
      "Quote/contact destination and required enquiry fields",
      "Verified credentials and examples of work, if referenced",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Qualified lead or call conversion action",
      "Meta Ad Account and Page identity if Meta is selected",
      "Eligible Meta lead destination if a form is eventually used",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Do not infer precise location targeting or insert location IDs; the user must configure and validate service areas.",
    ],
  },
  {
    id: "education-course-admission-enquiries",
    version: 2,
    name: "Generate enquiries for one course or intake",
    description:
      "A course-specific Search plan that connects admission intent to useful course information rather than a generic institute homepage.",
    industry: "EDUCATION",
    businessGoal: "LEADS",
    tags: ["course admissions", "curriculum", "enquiry quality"],
    playbook: {
      bestFor:
        "Institutes and training providers with a defined course, current intake information and a team that can respond to enquiries.",
      businessScenario:
        "A learner is comparing a particular course, eligibility, curriculum or admission process. The campaign should answer that question and collect a relevant enquiry.",
      customerJourney:
        "Explore course options → compare curriculum/eligibility → review fees and schedule → ask for details or apply.",
      intentSegments: [
        {
          name: "Course-specific searches",
          intent: "People already searching for the exact course or subject.",
          exampleSearches: ["[course name] course", "[course name] training in [city]", "[course] classes"],
          messageAngle: "Name the course and show the real syllabus, duration and delivery mode.",
          negativeKeywordThemes: ["jobs", "salary only", "free PDF", "definition"],
        },
        {
          name: "Admission and eligibility",
          intent: "People looking for the next step, admission criteria or enrolment information.",
          exampleSearches: ["[course] admission [city]", "[course] eligibility", "how to enrol in [course]"],
          messageAngle: "Answer the admission question and explain exactly how to request verified information.",
        },
        {
          name: "Course comparison",
          intent: "People comparing curriculum, schedule or learning format.",
          exampleSearches: ["[course] syllabus", "[course] online or classroom", "[course] duration"],
          messageAngle: "Use factual curriculum and delivery details to help a learner decide whether to enquire.",
        },
      ],
      landingPageChecklist: [
        "Use a dedicated page for the advertised course and intake.",
        "Show curriculum, eligibility, duration, delivery mode and current intake dates.",
        "Explain fees and financing only when the information is current and approved for publication.",
        "Keep the enquiry form focused and explain how the institute will use submitted details.",
      ],
      primaryConversion: "A valid course enquiry or completed application, separated from low-intent brochure/page views.",
      qualitySignals: [
        "Enquiries matching the selected course and intake.",
        "Contactability and progression to counselling/application.",
        "Spam, duplicate and out-of-course enquiries.",
      ],
      creativeAngles: [
        "Curriculum angle: show what topics the learner will study.",
        "Eligibility angle: clearly state verified entry requirements.",
        "Learning-format angle: explain online/classroom, schedule or practical components.",
      ],
      experiments: [
        "Test course-name-led copy against curriculum-led copy.",
        "Test a short enquiry form against a course-information request flow, subject to privacy and form capability.",
      ],
      avoid: [
        "Do not promise jobs, placement, salary, accreditation or guaranteed outcomes unless formally verified and legally approved.",
        "Do not hide material eligibility, fee or schedule conditions.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "LEAD",
        {
          headlines: [
            "[Course Name] — Course Details",
            "Explore [Institute Name]",
            "Check [Course] Eligibility",
            "Ask About the [Intake] Intake",
          ],
          descriptions: [
            "Review the [course name] curriculum, duration and eligibility at [Institute Name]. Request verified course information.",
            "Considering [course name]? See the course details and ask the admissions team about the current intake.",
          ],
          keywordThemes: [
            "[course name] admission",
            "[course] syllabus and eligibility",
            "[course] training [city]",
          ],
          callToActionSuggestions: ["Enquire now", "View course details"],
        },
        "Google Search source workflow exists. Verify education claims, landing page, enquiry handling and conversion action before launch.",
      ),
      metaAds: metaImageRecipe("OUTCOME_LEADS", {
        primaryTexts: [
          "Considering [Course Name]? Explore the curriculum, learning format and verified eligibility information from [Institute Name].",
          "Need details about the [Intake] intake? Review the course information and contact the admissions team.",
        ],
        headlines: ["Explore [Course Name]", "Request Course Information"],
        descriptions: ["Review course details."],
        callToActionSuggestions: ["LEARN_MORE", "SIGN_UP"],
        creativeDirection:
          "Use genuine instructor, classroom, lab or course-work imagery with permission. Avoid generic graduation imagery that implies unverified outcomes.",
      }),
    },
    requiredUserInputs: [
      "Institute name",
      "Exact course and intake",
      "Verified curriculum, duration, eligibility and delivery format",
      "Current course page and enquiry destination",
      "Enquiry follow-up process and privacy notice",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Lead conversion action",
      "Meta Ad Account and Page identity if Meta is selected",
      "Eligible form or website destination if Meta is selected",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Do not promise admission, employment or income outcomes.",
    ],
  },
  {
    id: "real-estate-project-site-visit-leads",
    version: 2,
    name: "Turn project searches into property visits",
    description:
      "A project-specific lead plan for people researching a property, location or site visit.",
    industry: "REAL_ESTATE",
    businessGoal: "LEADS",
    tags: ["project enquiries", "property details", "site visit"],
    playbook: {
      bestFor:
        "Developers or agencies with an authorised listing/project page and a process for handling property enquiries.",
      businessScenario:
        "The prospect is researching a named project or property type in a particular area. The campaign should present verified facts and invite a request for details or a visit.",
      customerJourney:
        "Search for project/property/location → inspect verified listing details → compare suitability → request information or a visit.",
      intentSegments: [
        {
          name: "Project or property name",
          intent: "People searching for the named project, building or listing.",
          exampleSearches: ["[project name]", "[project name] [city]", "[property name] details"],
          messageAngle: "Lead with the exact project and send users to the matching authorised listing page.",
          negativeKeywordThemes: ["jobs", "construction jobs", "free plans", "DIY"],
        },
        {
          name: "Property type + locality",
          intent: "People exploring a specific property type in an area.",
          exampleSearches: ["[property type] in [area]", "[property type] [city]", "properties in [locality]"],
          messageAngle: "Use only verified area and property information; avoid implying availability that may have changed.",
        },
        {
          name: "Visit or information request",
          intent: "People ready to ask about details, availability or a visit.",
          exampleSearches: ["[project] site visit", "[project] floor plan", "[project] availability"],
          messageAngle: "Explain what the visitor can request and how the team will confirm current details.",
        },
      ],
      landingPageChecklist: [
        "Use an authorised, current listing/project page.",
        "Show verified location, property type, floor plan and availability details.",
        "Date-stamp details that can change, such as price or inventory, and confirm them with the sales team.",
        "Make the enquiry and visit-request process clear, including required contact information.",
      ],
      primaryConversion: "A valid property information request or confirmed site-visit enquiry.",
      qualitySignals: [
        "Enquiries for the advertised project/property.",
        "Reachability and visit attendance where tracked.",
        "Duplicate, out-of-area and unrelated property enquiries.",
      ],
      creativeAngles: [
        "Project facts: show one verified detail such as layout, location or amenity.",
        "Location context: communicate the actual locality without unsupported distance claims.",
        "Visit planning: explain how to request a visit or updated listing information.",
      ],
      experiments: [
        "Compare project-name copy with property-type/locality copy.",
        "Compare an information-request CTA with a site-visit CTA, where both are genuinely available.",
      ],
      avoid: [
        "Never preselect sensitive audience characteristics or restricted housing targeting.",
        "Do not invent price, inventory, possession date, amenities, commute times or legal approvals.",
        "Review Special Ad Category and applicable housing policies before any Meta campaign.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "LEAD",
        {
          headlines: [
            "Explore [Project Name]",
            "[Property Type] in [Locality]",
            "Request Project Details",
            "Ask About a Site Visit",
          ],
          descriptions: [
            "Review verified details for [Project Name]. Request current information from [Agency/Developer Name].",
            "Explore the [property type] listing in [area] and contact the team about availability or a visit.",
          ],
          keywordThemes: [
            "[project name] details",
            "[property type] in [locality]",
            "[project] site visit",
          ],
          callToActionSuggestions: ["Request details", "Contact us"],
        },
        "Google Search source workflow exists. Listing facts, location and lead tracking require user verification in the existing builder.",
      ),
      metaAds: metaImageRecipe("OUTCOME_LEADS", {
        primaryTexts: [
          "Explore the verified details for [Project Name] in [Locality]. Contact [Agency/Developer Name] to ask about current availability.",
          "Looking for [Property Type] in [Area]? Review the listing information and request a conversation with the team.",
        ],
        headlines: ["Explore [Project Name]", "Request Listing Details"],
        descriptions: ["View verified property information."],
        callToActionSuggestions: ["LEARN_MORE", "CONTACT_US"],
        creativeDirection:
          "Use current, authorised property photography or a verified floor-plan visual. Do not imply features, availability or proximity that are not documented.",
      }),
    },
    requiredUserInputs: [
      "Agency/developer name",
      "Authorised project or property name",
      "Verified listing URL, locality and property details",
      "Current availability and approved claims",
      "Property enquiry/site-visit follow-up process",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Lead conversion action",
      "Meta Ad Account and Page identity if Meta is selected",
      "Applicable Special Ad Category configuration",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Housing ads may have Special Ad Category and targeting restrictions. Do not prefill sensitive or restricted targeting.",
    ],
  },
  {
    id: "saas-workflow-demo-leads",
    version: 2,
    name: "Attract demo requests for one workflow",
    description:
      "A use-case-led Search plan for software buyers evaluating a tool to solve a specific workflow problem.",
    industry: "SAAS",
    businessGoal: "LEADS",
    tags: ["software demos", "workflow intent", "qualified pipeline"],
    playbook: {
      bestFor:
        "B2B software teams with one clearly defined workflow, a relevant product page and a demo process that can qualify fit.",
      businessScenario:
        "A buyer knows the workflow is painful and is researching software. The campaign should connect that workflow to a concrete product capability and a focused demo page.",
      customerJourney:
        "Recognise workflow problem → research software category → compare capabilities → inspect product proof → request demo.",
      intentSegments: [
        {
          name: "Software category",
          intent: "Buyers looking for a solution category rather than a particular vendor.",
          exampleSearches: ["[software category] software", "[workflow] management platform", "tools for [workflow]"],
          messageAngle: "Explain the workflow the product supports and the team it is designed for.",
          negativeKeywordThemes: ["jobs", "free course", "definition", "open source" if not relevant],
        },
        {
          name: "Problem or workflow",
          intent: "Buyers searching for a way to reduce a specific manual or fragmented process.",
          exampleSearches: ["how to manage [workflow]", "[problem] automation software", "replace spreadsheets for [workflow]"],
          messageAngle: "Show the workflow before/after using verified product screens or a factual process explanation.",
        },
        {
          name: "Product or demo intent",
          intent: "People already evaluating the product or looking to see it in action.",
          exampleSearches: ["[product name] demo", "[product name] features", "[product name] alternatives"],
          messageAngle: "Answer evaluation questions and make the demo agenda and next step clear.",
        },
      ],
      landingPageChecklist: [
        "Build a landing page for the exact workflow advertised, not a generic product homepage.",
        "Show real product screenshots or a short workflow demonstration.",
        "Explain integrations, security, pricing and limitations only when verified.",
        "State who the product is designed for and what the demo covers.",
        "Ask only the qualification questions needed for a useful sales follow-up.",
      ],
      primaryConversion: "A valid demo request from a relevant business prospect.",
      qualitySignals: [
        "Demo requests that match the target company/use case.",
        "Meetings booked, show rate and progression to qualified pipeline.",
        "Low-fit forms, students, job seekers and unrelated research traffic.",
      ],
      creativeAngles: [
        "Workflow pain: identify the specific repetitive process the product addresses.",
        "Product proof: show the real interface performing one relevant task.",
        "Evaluation clarity: explain what a prospect will see during the demo.",
      ],
      experiments: [
        "Compare problem-led headlines with category-led headlines.",
        "Compare a general demo form with a workflow-specific demo page.",
        "Review search terms weekly to separate buyers from educational/job-seeker intent.",
      ],
      avoid: [
        "Do not claim time savings, ROI, security certifications or integrations without evidence.",
        "Do not optimize for all form submissions if sales qualification is the real business outcome.",
      ],
    },
    providers: {
      googleAds: googleSearchRecipe(
        "LEAD",
        {
          headlines: [
            "[Workflow] Software for [Team]",
            "See [Product Name] in Action",
            "Explore [Product Category] Tools",
            "Request a Workflow Demo",
          ],
          descriptions: [
            "See how [Product Name] supports [verified workflow]. Explore the product and request a focused demo.",
            "Review the features, supported integrations and product details for [workflow] before speaking with the team.",
          ],
          keywordThemes: [
            "[software category] software",
            "[workflow] automation tool",
            "[product name] demo",
          ],
          callToActionSuggestions: ["Request a demo", "Learn more"],
        },
        "Google Search source workflow exists. Verify product claims, demo qualification and the conversion event in the existing builder.",
      ),
      metaAds: metaImageRecipe("OUTCOME_LEADS", {
        primaryTexts: [
          "Still managing [workflow] across disconnected tools? Explore how [Product Name] handles [verified capability] and request a focused demo.",
          "See [Product Name] in context. Review the workflow, supported features and what the product demo covers.",
        ],
        headlines: ["See [Product Name] in Action", "Request a Product Demo"],
        descriptions: ["Explore the workflow."],
        callToActionSuggestions: ["LEARN_MORE", "SIGN_UP"],
        creativeDirection:
          "Use an authentic product screenshot or short interface walkthrough concept. Mask customer data and do not invent interface features.",
      }),
    },
    requiredUserInputs: [
      "Company/product name",
      "Target team and exact workflow",
      "Verified product capabilities and supported integrations",
      "Workflow-specific landing page",
      "Demo process and lead qualification criteria",
    ],
    requiredAccountResources: [
      "Google Ads customer account",
      "Demo-request conversion action",
      "Meta Ad Account and Page identity if Meta is selected",
    ],
    warnings: [
      "Meta recipe is gated because campaign creation is partial in source.",
      "Do not claim ROI, security compliance, customer adoption or integration support without evidence.",
    ],
  },
];

export const CAMPAIGN_TEMPLATE_INDUSTRIES: Array<{
  value: CampaignTemplateIndustry;
  label: string;
  description: string;
}> = [
  { value: "ECOMMERCE", label: "E-commerce & Retail", description: "Online stores and product brands." },
  { value: "LOCAL_SERVICES", label: "Local Services", description: "Service businesses that quote or book work." },
  { value: "EDUCATION", label: "Education", description: "Institutes, courses and training providers." },
  { value: "REAL_ESTATE", label: "Real Estate", description: "Developers, property and real-estate agencies." },
  { value: "SAAS", label: "SaaS & Software", description: "Software teams selling a defined workflow solution." },
  { value: "HOSPITALITY", label: "Hospitality & Travel", description: "Hotels, stays and travel businesses." },
];

export function getCampaignTemplates(
  filter: CampaignTemplateFilter = {},
): CampaignTemplate[] {
  return CAMPAIGN_TEMPLATE_CATALOG.filter((template) => {
    if (filter.industry && template.industry !== filter.industry) return false;
    if (filter.businessGoal && template.businessGoal !== filter.businessGoal) return false;
    if (filter.providers?.length) {
      return filter.providers.every((provider) => Boolean(template.providers[provider]));
    }
    return true;
  });
}

export function getCampaignTemplateById(id: string): CampaignTemplate | undefined {
  return CAMPAIGN_TEMPLATE_CATALOG.find((template) => template.id === id);
}
