import type {
  CampaignTemplateIndustry,
  CampaignTemplateProvider,
} from "@/features/campaign-templates/campaign-template.types";
import type { Objective } from "@/types/campaign-creation.type";
import type {
  BusinessModel,
  BusinessSnapshot,
  BusinessStarterConfiguration,
  StarterDestinationType,
  StarterProviderChoice,
} from "./business-starter-kit.types";

export const INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce & online stores",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education & training",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
};

export const BUSINESS_MODEL_LABELS: Record<BusinessModel, string> = {
  PRODUCT: "Product business",
  SERVICE: "Service business",
  EDUCATION: "Education / training",
  REAL_ESTATE: "Real estate",
  SOFTWARE: "Software / SaaS",
  HOSPITALITY: "Hospitality",
  UNKNOWN: "Not sure yet",
};

export const GOAL_OPTIONS: Array<{ value: Objective; label: string }> = [
  { value: "LEADS", label: "Generate leads" },
  { value: "SALES", label: "Drive sales" },
  { value: "WEBSITE_TRAFFIC", label: "Increase website traffic" },
  { value: "AWARENESS", label: "Build awareness" },
  { value: "ENGAGEMENT", label: "Increase engagement" },
];

export const DESTINATION_LABELS: Record<StarterDestinationType, string> = {
  WEBSITE: "Main website",
  PRODUCT_PAGE: "Product page",
  COLLECTION_PAGE: "Collection page",
  SERVICE_PAGE: "Service page",
  LEAD_FORM: "Lead / enquiry form",
  COURSE_PAGE: "Course page",
  PROJECT_PAGE: "Project / property page",
  DEMO_PAGE: "Demo / booking page",
};

export function detectBusinessIndustry(description: string): CampaignTemplateIndustry {
  const value = description.toLowerCase();

  if (/(e-commerce|ecommerce|online store|shop|sell products|product store|fashion|clothing|retail)/.test(value)) {
    return "ECOMMERCE";
  }
  if (/(real estate|realty|property|properties|flats|apartments|plots|builder|broker)/.test(value)) {
    return "REAL_ESTATE";
  }
  if (/(school|college|institute|education|course|training|coaching|academy|tuition)/.test(value)) {
    return "EDUCATION";
  }
  if (/(saas|software|app|platform|subscription|demo request|cloud product)/.test(value)) {
    return "SAAS";
  }
  if (/(hotel|restaurant|cafe|café|resort|homestay|hospitality|food service)/.test(value)) {
    return "HOSPITALITY";
  }

  return "LOCAL_SERVICES";
}

function businessModelFor(industry: CampaignTemplateIndustry): BusinessModel {
  const map: Record<CampaignTemplateIndustry, BusinessModel> = {
    ECOMMERCE: "PRODUCT",
    LOCAL_SERVICES: "SERVICE",
    EDUCATION: "EDUCATION",
    REAL_ESTATE: "REAL_ESTATE",
    SAAS: "SOFTWARE",
    HOSPITALITY: "HOSPITALITY",
  };
  return map[industry];
}

function offeringFor(description: string, industry: CampaignTemplateIndustry): string {
  const value = description.toLowerCase();
  if (/(cleaning|deep clean)/.test(value)) return "Home and office cleaning";
  if (/(digital marketing|seo|social media|advertising agency)/.test(value)) return "Digital marketing services";
  if (/(plumb|electric|repair|maintenance)/.test(value)) return "Home repair and maintenance services";
  if (/(course|training|coaching|classes)/.test(value)) return "Courses and training programmes";
  if (/(real estate|property|properties|flats|apartments|plots)/.test(value)) return "Property listings and consultations";
  if (/(software|saas|platform|app)/.test(value)) return "Software product and demos";
  if (/(restaurant|cafe|café|hotel|resort)/.test(value)) return "Food, hospitality and bookings";
  if (industry === "ECOMMERCE") return "Products and online collections";
  if (industry === "EDUCATION") return "Courses and learning programmes";
  if (industry === "REAL_ESTATE") return "Property listings and consultations";
  if (industry === "SAAS") return "Software product and demos";
  return "Products or services described above";
}

function customerSummaryFor(industry: CampaignTemplateIndustry): string {
  const map: Record<CampaignTemplateIndustry, string> = {
    ECOMMERCE: "People comparing products, ranges, features and purchase options.",
    LOCAL_SERVICES: "People looking for a trusted provider to solve a specific local need.",
    EDUCATION: "Learners and families comparing courses, eligibility and admissions.",
    REAL_ESTATE: "People exploring projects, property options and visit information.",
    SAAS: "Teams researching a solution to a workflow or business problem.",
    HOSPITALITY: "People comparing places, experiences, menus and booking options.",
  };
  return map[industry];
}

export function createBusinessSnapshot(input: {
  businessName: string;
  description: string;
  websiteUrl: string;
}): BusinessSnapshot {
  const industry = detectBusinessIndustry(input.description);
  const offering = offeringFor(input.description, industry);
  return {
    businessName: input.businessName.trim() || "Your business",
    description: input.description.trim(),
    websiteUrl: input.websiteUrl.trim(),
    industry,
    industryLabel: INDUSTRY_LABELS[industry],
    businessModel: businessModelFor(industry),
    primaryOffering: offering,
    customerSummary: customerSummaryFor(industry),
    valueProposition: "Help customers understand the value of " + offering.toLowerCase() + " and take the next useful step.",
  };
}

function providerList(choice: StarterProviderChoice): CampaignTemplateProvider[] {
  return choice === "BOTH" ? ["googleAds", "metaAds"] : [choice];
}

function buildStarter(
  id: string,
  title: string,
  summary: string,
  industry: CampaignTemplateIndustry,
  goal: Objective,
  provider: StarterProviderChoice,
  destinationType: StarterDestinationType,
  conversionIdea: string,
  intentSummary: string,
  creativeDirection: string,
  destinationUrl: string,
  linkedPlaybookId?: string,
): BusinessStarterConfiguration {
  return {
    id,
    title,
    summary,
    industry,
    goal,
    providers: providerList(provider),
    destinationType,
    destinationUrl,
    conversionIdea,
    intentSummary,
    creativeDirection,
    linkedPlaybookId,
  };
}

export function createStarterSuggestions(
  business: BusinessSnapshot,
  idPrefix = "starter",
): BusinessStarterConfiguration[] {
  const offering = business.primaryOffering || "your offering";
  const url = business.websiteUrl || "";
  const industry = business.industry;

  if (industry === "ECOMMERCE") {
    return [
      buildStarter(idPrefix + "-1", "Capture shoppers ready to buy", "Reach people actively comparing products and looking to purchase.", industry, "SALES", "googleAds", "PRODUCT_PAGE", "Completed purchase or order confirmation.", "Product category, model and brand-led buying intent.", "Lead with one verified product benefit and a clear product detail page.", url, "ecommerce-category-intent-sales"),
      buildStarter(idPrefix + "-2", "Introduce a new collection", "Help people discover a category or collection before they choose a specific product.", industry, "WEBSITE_TRAFFIC", "BOTH", "COLLECTION_PAGE", "Qualified collection-page visits, followed by product views and purchases.", "Category exploration and feature-led product discovery.", "Show the range clearly and use authentic product imagery.", url, "ecommerce-new-collection-discovery"),
      buildStarter(idPrefix + "-3", "Promote a specific product", "Focus the campaign on one product and its verified use case.", industry, "SALES", "metaAds", "PRODUCT_PAGE", "Completed purchase, where purchase tracking is available.", "People who need a product like " + offering.toLowerCase() + ".", "Use a product-in-use visual and concise, factual copy.", url, "ecommerce-category-intent-sales"),
    ];
  }

  if (industry === "EDUCATION") {
    return [
      buildStarter(idPrefix + "-1", "Generate enquiries for one course", "Connect course interest with useful course details and a relevant enquiry.", industry, "LEADS", "googleAds", "COURSE_PAGE", "A valid enquiry for the selected course or intake.", "Course-specific, admission and eligibility searches.", "Explain the real curriculum, format and eligibility.", url, "education-course-admission-enquiries"),
      buildStarter(idPrefix + "-2", "Promote an upcoming intake", "Help prospective learners discover the next course or intake.", industry, "LEADS", "metaAds", "COURSE_PAGE", "A relevant course enquiry or application.", "Learners comparing a course, learning format or next step.", "Use a real learning environment and verified programme details.", url, "education-course-admission-enquiries"),
      buildStarter(idPrefix + "-3", "Bring learners to course details", "Direct interested learners to one focused course information page.", industry, "LEADS", "BOTH", "COURSE_PAGE", "Course information request or application start.", "People comparing curriculum, duration and eligibility.", "Make the course outcome and next step easy to understand.", url, "education-course-admission-enquiries"),
    ];
  }

  if (industry === "REAL_ESTATE") {
    return [
      buildStarter(idPrefix + "-1", "Generate property enquiries", "Reach people actively exploring a project, property type or locality.", industry, "LEADS", "googleAds", "PROJECT_PAGE", "A qualified property enquiry or visit request.", "Project-name, property-type and locality intent.", "Show verified project details and a clear enquiry action.", url, "real-estate-project-enquiries"),
      buildStarter(idPrefix + "-2", "Promote a property project", "Introduce a project with factual location and property information.", industry, "LEADS", "metaAds", "PROJECT_PAGE", "A relevant project enquiry or visit request.", "People exploring property options and project details.", "Use authentic property visuals and approved project facts.", url, "real-estate-project-enquiries"),
      buildStarter(idPrefix + "-3", "Get more site-visit requests", "Make it easier for interested people to ask about a property visit.", industry, "LEADS", "BOTH", "LEAD_FORM", "A qualified site-visit request.", "People comparing projects and asking for more information.", "Explain the visit process without implying unverified availability.", url, "real-estate-project-enquiries"),
    ];
  }

  if (industry === "SAAS") {
    return [
      buildStarter(idPrefix + "-1", "Attract software demo requests", "Reach teams actively looking for a solution to a specific workflow.", industry, "LEADS", "googleAds", "DEMO_PAGE", "A qualified demo request.", "Category, workflow-problem and product/demo intent.", "Show the workflow solved and use verified product capabilities.", url, "saas-workflow-demo-requests"),
      buildStarter(idPrefix + "-2", "Promote a product workflow", "Introduce one useful product workflow to a relevant audience.", industry, "LEADS", "metaAds", "DEMO_PAGE", "A relevant demo or product enquiry.", "People who recognize the problem but may not know your product.", "Use a clear product screenshot or workflow visual.", url, "saas-workflow-demo-requests"),
      buildStarter(idPrefix + "-3", "Capture high-intent solution enquiries", "Guide interested prospects to a focused product or demo page.", industry, "LEADS", "BOTH", "DEMO_PAGE", "A qualified demo request or sales enquiry.", "People comparing software options for " + offering.toLowerCase() + ".", "Focus on one verified product benefit and a clear next action.", url, "saas-workflow-demo-requests"),
    ];
  }

  if (industry === "HOSPITALITY") {
    return [
      buildStarter(idPrefix + "-1", "Generate booking enquiries", "Help people discover the experience and request booking information.", industry, "LEADS", "googleAds", "WEBSITE", "A confirmed booking enquiry or reservation request.", "People searching for a venue, stay or dining experience.", "Show authentic venue and experience imagery.", url),
      buildStarter(idPrefix + "-2", "Promote your experience", "Introduce the place, menu or experience to new customers.", industry, "WEBSITE_TRAFFIC", "metaAds", "WEBSITE", "Relevant visits to menu, rooms or experience pages.", "People comparing nearby places or experiences.", "Highlight the real experience without unsupported claims.", url),
      buildStarter(idPrefix + "-3", "Bring visitors to key details", "Help customers find the information they need before booking.", industry, "WEBSITE_TRAFFIC", "BOTH", "WEBSITE", "Engaged visits to booking and information pages.", "People researching availability, menu or facilities.", "Make the next step and essential information clear.", url),
    ];
  }

  return [
    buildStarter(idPrefix + "-1", "Generate qualified service enquiries", "Reach people looking for a provider who can solve a specific need.", industry, "LEADS", "googleAds", "LEAD_FORM", "A qualified quote or contact form submission.", "Service + location, quote intent and specific service needs.", "Explain the service clearly and use authentic work imagery.", url, "local-services-quote-requests"),
    buildStarter(idPrefix + "-2", "Promote your services", "Introduce your services and help potential customers understand what you offer.", industry, "LEADS", "metaAds", "SERVICE_PAGE", "A qualified service enquiry.", "People discovering a solution or comparing local providers.", "Show the real team, process or completed work.", url, "local-services-quote-requests"),
    buildStarter(idPrefix + "-3", "Bring prospects to a service page", "Send interested people to a focused page for one service.", industry, "LEADS", "BOTH", "SERVICE_PAGE", "A qualified service enquiry or quote request.", "People researching " + offering.toLowerCase() + ".", "Use a specific service message and a clear next step.", url, "local-services-quote-requests"),
  ];
}

export function providerChoiceFor(starter: BusinessStarterConfiguration): StarterProviderChoice {
  if (starter.providers.length > 1) return "BOTH";
  return starter.providers[0] ?? "googleAds";
}

export function buildStarterCampaignHref(starter: BusinessStarterConfiguration): string {
  const params = new URLSearchParams();
  params.set("starterId", starter.id);
  params.set("starterName", starter.title);
  params.set("industry", starter.industry);
  params.set("goal", starter.goal);
  params.set("provider", providerChoiceFor(starter));
  return "/dashboard/campaigns/templates?" + params.toString();
}
