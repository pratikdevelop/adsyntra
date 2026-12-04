import type {
  CampaignTemplate,
  CampaignTemplateFilter,
  CampaignTemplateIndustry,
} from "./campaign-template.types";

export const CAMPAIGN_TEMPLATE_CATALOG_VERSION = "1.0.0";

/**
 * Curated starter presets. These are deterministic copy/configuration
 * suggestions only: they do not contain budgets, schedules, account IDs,
 * Page IDs, Pixel IDs, conversion IDs, locations or audience IDs.
 *
 * Readiness is descriptive source coverage, not live provider verification.
 * The existing backend and creative capability registries remain authoritative.
 */
export const CAMPAIGN_TEMPLATE_CATALOG: CampaignTemplate[] = [
  {
    id: "ecommerce-sales-search-social",
    version: 1,
    name: "Online Store Product Sales",
    description: "Promote a product range and guide high-intent shoppers to the store.",
    industry: "ECOMMERCE",
    businessGoal: "SALES",
    tags: ["product promotion", "shopping", "conversion"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "SALES",
        performanceGoalSuggestion: "CONVERSION_VALUE",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Search creation is implemented in source. Account, conversion and policy eligibility still require normal builder validation.",
        creative: {
          headlines: [
            "Shop [Product Category] Online",
            "Discover [Brand Name] Bestsellers",
            "Find Your New Favourite",
          ],
          descriptions: [
            "Explore quality [product category] from [Brand Name]. Browse the collection online.",
            "Find the right [product] for you. View styles, details and current offers.",
          ],
          keywordThemes: ["buy [product] online", "[product category] store", "[brand name] [product]"],
          callToActionSuggestions: ["Shop now", "Explore collection"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_SALES",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign orchestration is partial in the source registry. Keep this recipe review/validation-gated; do not imply live readiness.",
        creative: {
          primaryTexts: [
            "Meet your next favourite from [Brand Name]. Explore our [product category] collection.",
            "Looking for [product benefit]? Discover options made for your everyday needs.",
          ],
          headlines: ["Discover [Brand Name]", "Shop the collection"],
          descriptions: ["Explore the collection online."],
          callToActionSuggestions: ["SHOP_NOW", "LEARN_MORE"],
          creativeDirection: "Use a clear product image, show the product in context and keep the offer factual.",
        },
      },
    },
    requiredUserInputs: ["Business/brand name", "Product or category", "Website URL", "Verified product benefits and offer details"],
    requiredAccountResources: ["Google Ads customer account", "Google conversion action if conversion bidding is selected", "Meta Ad Account", "Meta Page identity and eligible destination resources"],
    warnings: ["Do not assume a discount, price, stock level, shipping promise or product claim.", "Enter budget and schedule in the campaign builder."],
  },
  {
    id: "ecommerce-website-visits",
    version: 1,
    name: "Product Discovery Traffic",
    description: "Bring relevant audiences to a collection or product landing page.",
    industry: "ECOMMERCE",
    businessGoal: "WEBSITE_TRAFFIC",
    tags: ["website visits", "product discovery"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "WEBSITE_TRAFFIC",
        performanceGoalSuggestion: "CLICKS",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Search creation is implemented in source; keyword, destination and account validation remain required.",
        creative: {
          headlines: ["Explore [Product Category]", "Find [Product] at [Brand Name]", "Browse the Latest Collection"],
          descriptions: ["Explore the [Brand Name] collection and find products that match your needs.", "View product details, compare options and discover the range online."],
          keywordThemes: ["[product category] online", "explore [product] range", "[product] options"],
          callToActionSuggestions: ["Explore", "View products"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_TRAFFIC",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign orchestration is partial in the source registry; keep this recipe review/validation-gated.",
        creative: {
          primaryTexts: ["Discover the [Brand Name] range. Visit our website to explore [product category].", "See what makes [product category] right for your needs. Explore the collection."],
          headlines: ["Explore the Collection", "Discover [Brand Name]"],
          descriptions: ["Browse products online."],
          callToActionSuggestions: ["LEARN_MORE", "SHOP_NOW"],
          creativeDirection: "Use one recognisable product or collection image with a clear website destination.",
        },
      },
    },
    requiredUserInputs: ["Business/brand name", "Product category", "Website URL", "Target landing page"],
    requiredAccountResources: ["Google Ads customer account", "Meta Ad Account", "Meta Page identity"],
    warnings: ["Traffic suggestions do not guarantee visits or conversion performance.", "Set budget and schedule yourself."],
  },
  {
    id: "local-services-lead-enquiries",
    version: 1,
    name: "Local Service Enquiries",
    description: "Reach people searching for a local service and invite them to enquire.",
    industry: "LOCAL_SERVICES",
    businessGoal: "LEADS",
    tags: ["local business", "calls", "enquiries"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "LEAD",
        performanceGoalSuggestion: "CONVERSIONS",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Search creation is implemented in source. Location targeting and conversion tracking must be configured and validated by the user.",
        creative: {
          headlines: ["[Service] in [City]", "Speak with [Business Name]", "Request a [Service] Enquiry"],
          descriptions: ["Looking for [service] in [city]? Contact [Business Name] to discuss your requirements.", "Tell us what you need and our team can help you understand the next steps."],
          keywordThemes: ["[service] in [city]", "[service] near me", "[city] [service provider]"],
          callToActionSuggestions: ["Contact us", "Request a quote"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_LEADS",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign creation is partial in the source registry. Lead destination, Page identity and form/website prerequisites must be resolved separately.",
        creative: {
          primaryTexts: ["Need help with [service] in [city]? Share your requirements with [Business Name].", "Planning [service]? Get in touch to discuss the right option for your needs."],
          headlines: ["Enquire About [Service]", "Talk to Our Team"],
          descriptions: ["Share your requirements."],
          callToActionSuggestions: ["CONTACT_US", "LEARN_MORE"],
          creativeDirection: "Show the real service, team or completed work. Avoid unverified claims and stock imagery that misrepresents the business.",
        },
      },
    },
    requiredUserInputs: ["Business name", "Service offered", "Service area/city", "Website or enquiry destination", "Verified contact details"],
    requiredAccountResources: ["Google Ads customer account", "Google conversion/call measurement if used", "Meta Ad Account", "Meta Page identity", "Eligible lead destination if using an Instant Form"],
    warnings: ["Do not invent service areas, response times, licences, ratings or guarantees.", "Select and review the lead destination in the provider-specific builder."],
  },
  {
    id: "education-course-leads",
    version: 1,
    name: "Course & Admission Enquiries",
    description: "Generate enquiries for a course, training programme or admission intake.",
    industry: "EDUCATION",
    businessGoal: "LEADS",
    tags: ["education", "courses", "admissions"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "LEAD",
        performanceGoalSuggestion: "CONVERSIONS",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Google Search source workflow exists. Verify the institution's claims, landing page and conversion action.",
        creative: {
          headlines: ["Explore [Course Name]", "Learn with [Institute Name]", "Enquire About Admissions"],
          descriptions: ["Explore the [course name] programme at [institute name]. Review course details and enquire.", "Get information about eligibility, curriculum and the next admission steps."],
          keywordThemes: ["[course] admission", "[course] institute in [city]", "[course] training"],
          callToActionSuggestions: ["Enquire now", "View course"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_LEADS",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign source coverage is partial. Choose a supported website or Instant Form destination and revalidate all required Page/form resources.",
        creative: {
          primaryTexts: ["Interested in [course name]? Explore the programme details and ask [institute name] about admissions.", "Take the next step towards learning [subject]. Request verified course information from our team."],
          headlines: ["Explore [Course Name]", "Admission Enquiries"],
          descriptions: ["Get course information."],
          callToActionSuggestions: ["LEARN_MORE", "SIGN_UP"],
          creativeDirection: "Use genuine campus, classroom, instructor or course imagery with permission.",
        },
      },
    },
    requiredUserInputs: ["Institute name", "Course/programme name", "Course details", "City or eligible study location", "Website/admission destination"],
    requiredAccountResources: ["Google Ads customer account", "Google conversion action if used", "Meta Ad Account", "Meta Page identity", "Eligible lead destination and form if used"],
    warnings: ["Do not promise placement, accreditation, guaranteed results or fees unless verified by the institution."],
  },
  {
    id: "real-estate-property-leads",
    version: 1,
    name: "Property Enquiry Leads",
    description: "Promote a verified property listing and collect interested buyer or tenant enquiries.",
    industry: "REAL_ESTATE",
    businessGoal: "LEADS",
    tags: ["real estate", "property", "enquiries"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "LEAD",
        performanceGoalSuggestion: "CONVERSIONS",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Google Search source workflow exists; property claims, locations and conversion tracking require user verification.",
        creative: {
          headlines: ["Explore [Project/Property Name]", "Properties in [City/Area]", "Request Property Details"],
          descriptions: ["Explore verified details for [property/project name] in [area]. Contact us for current availability.", "Review property information and request a visit or further details."],
          keywordThemes: ["property in [area]", "homes for sale in [city]", "[property type] in [city]"],
          callToActionSuggestions: ["Enquire now", "View details"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_LEADS",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign source coverage is partial. Special Ad Category and applicable housing-ad restrictions must be reviewed before any campaign can proceed.",
        creative: {
          primaryTexts: ["Explore [property/project name] in [area]. Request verified details and current availability.", "Looking for a [property type]? View the listing details and contact [business name]."],
          headlines: ["Explore [Property Name]", "Request Property Details"],
          descriptions: ["View verified listing details."],
          callToActionSuggestions: ["LEARN_MORE", "CONTACT_US"],
          creativeDirection: "Use current, authorised property photos and factual listing information.",
        },
      },
    },
    requiredUserInputs: ["Agency/developer name", "Verified property/project name", "Property type", "Listing URL", "Current availability and location"],
    requiredAccountResources: ["Google Ads customer account", "Google conversion action if used", "Meta Ad Account", "Meta Page identity", "Applicable Special Ad Category settings"],
    warnings: ["Housing ads may be subject to Special Ad Category and targeting restrictions. Never prefill sensitive or restricted audience targeting.", "Do not invent price, availability, amenities or distance claims."],
  },
  {
    id: "saas-demo-signups",
    version: 1,
    name: "SaaS Demo & Trial Enquiries",
    description: "Drive relevant visitors to a product page, demo request or trial information.",
    industry: "SAAS",
    businessGoal: "LEADS",
    tags: ["software", "demo", "trial"],
    providers: {
      googleAds: {
        provider: "googleAds",
        campaignCapabilityId: "googleAds.search",
        creativeCapabilityId: "google-search-responsive-search",
        builderCampaignType: "SEARCH",
        providerObjective: "LEAD",
        performanceGoalSuggestion: "CONVERSIONS",
        adFormat: "RESPONSIVE_SEARCH",
        sourceCoverage: "IMPLEMENTED_IN_SOURCE",
        readinessNote: "Google Search source workflow exists. Confirm product positioning, destination and conversion tracking.",
        creative: {
          headlines: ["Explore [Product Name]", "See How [Product] Works", "Request a Product Demo"],
          descriptions: ["Explore how [product name] can support [verified use case]. View product details or request a demo.", "See product features, integrations and plan details on the official website."],
          keywordThemes: ["[software category] software", "[product category] platform", "[product name] demo"],
          callToActionSuggestions: ["Request a demo", "Learn more"],
        },
      },
      metaAds: {
        provider: "metaAds",
        campaignCapabilityId: "metaAds.campaign",
        creativeCapabilityId: "meta-single-image",
        builderCampaignType: "OBJECTIVE_BASED",
        providerObjective: "OUTCOME_LEADS",
        adFormat: "SINGLE_IMAGE",
        sourceCoverage: "PARTIAL",
        readinessNote: "Meta campaign source coverage is partial. Website/lead destination and account resources must be validated before use.",
        creative: {
          primaryTexts: ["See how [product name] helps teams with [verified use case]. Explore the product or request a demo.", "Looking for a better way to manage [workflow]? Discover [product name] and review its features."],
          headlines: ["Explore [Product Name]", "Request a Demo"],
          descriptions: ["See product details."],
          callToActionSuggestions: ["LEARN_MORE", "SIGN_UP"],
          creativeDirection: "Show the real product interface or a simple workflow illustration. Use only verified feature claims.",
        },
      },
    },
    requiredUserInputs: ["Company name", "Product name/category", "Verified product benefits", "Website URL", "Demo or trial destination"],
    requiredAccountResources: ["Google Ads customer account", "Google conversion action if used", "Meta Ad Account", "Meta Page identity"],
    warnings: ["Do not invent customer logos, security certifications, integrations, pricing or performance claims."],
  },
];

export const CAMPAIGN_TEMPLATE_INDUSTRIES: Array<{
  value: CampaignTemplateIndustry;
  label: string;
  description: string;
}> = [
  { value: "ECOMMERCE", label: "E-commerce & Retail", description: "Online stores, products and retail brands." },
  { value: "LOCAL_SERVICES", label: "Local Services", description: "Service providers and local businesses." },
  { value: "EDUCATION", label: "Education", description: "Institutes, courses and training programmes." },
  { value: "REAL_ESTATE", label: "Real Estate", description: "Property, rentals and real-estate projects." },
  { value: "SAAS", label: "SaaS & Software", description: "Software products and online services." },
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
