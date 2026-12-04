import type { Objective } from "@/types/campaign-creation.type";

export type CampaignTemplateIndustry =
  | "ECOMMERCE"
  | "LOCAL_SERVICES"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SAAS"
  | "HOSPITALITY"
  | "GENERAL";

export type CampaignTemplateProvider = "googleAds" | "metaAds";

export interface CampaignStarterTemplate {
  id: string;
  name: string;
  description: string;
  industry: CampaignTemplateIndustry;
  objective: Objective;
  providers: CampaignTemplateProvider[];
  googleCampaignType: string;
  googlePerformanceGoal: "CONVERSIONS" | "CLICKS" | "IMPRESSIONS";
  metaOptimizationGoal: string;
  tags: string[];
  googleHeadlines: string[];
  googleDescriptions: string[];
  metaPrimaryText: string;
  metaHeadline: string;
  metaDescription: string;
}

export const INDUSTRY_LABELS: Record<CampaignTemplateIndustry, string> = {
  ECOMMERCE: "E-commerce",
  LOCAL_SERVICES: "Local services",
  EDUCATION: "Education",
  REAL_ESTATE: "Real estate",
  SAAS: "Software & SaaS",
  HOSPITALITY: "Hospitality",
  GENERAL: "All businesses",
};

export const OBJECTIVE_OPTIONS: Array<{ value: Objective | "ALL"; label: string }> = [
  { value: "ALL", label: "All objectives" },
  { value: "LEADS", label: "Leads" },
  { value: "SALES", label: "Sales" },
  { value: "WEBSITE_TRAFFIC", label: "Website traffic" },
  { value: "AWARENESS", label: "Awareness" },
  { value: "ENGAGEMENT", label: "Engagement" },
  { value: "APP_PROMOTION", label: "App promotion" },
];

export function detectBusinessIndustry(description: string): CampaignTemplateIndustry {
  const value = description.toLowerCase();

  if (/(e-commerce|ecommerce|online store|shop|sell products|product store|fashion|clothing|retail)/.test(value)) return "ECOMMERCE";
  if (/(real estate|realty|property|properties|flats|apartments|plots|builder|broker)/.test(value)) return "REAL_ESTATE";
  if (/(school|college|institute|education|course|training|coaching|academy|tuition)/.test(value)) return "EDUCATION";
  if (/(saas|software|app|platform|subscription|demo request|cloud product)/.test(value)) return "SAAS";
  if (/(hotel|restaurant|cafe|café|resort|homestay|hospitality|food service)/.test(value)) return "HOSPITALITY";
  if (/(service|cleaning|plumb|electric|repair|maintenance|agency|salon|clinic|consult)/.test(value)) return "LOCAL_SERVICES";

  return "GENERAL";
}

const BOTH = ["googleAds", "metaAds"] as CampaignTemplateProvider[];
const META = ["metaAds"] as CampaignTemplateProvider[];

function template(
  item: Omit<CampaignStarterTemplate, "googleHeadlines" | "googleDescriptions" | "metaPrimaryText" | "metaHeadline" | "metaDescription"> &
    Partial<Pick<CampaignStarterTemplate, "googleHeadlines" | "googleDescriptions" | "metaPrimaryText" | "metaHeadline" | "metaDescription">>,
): CampaignStarterTemplate {
  return {
    ...item,
    googleHeadlines: item.googleHeadlines ?? [
      "Discover [Brand Name]",
      "Explore [Product or Service]",
      "Learn More About [Offer]",
    ],
    googleDescriptions: item.googleDescriptions ?? [
      "Explore [Brand Name]'s [product or service] and find the information you need.",
      "Learn more about [product or service] and choose the next step that works for you.",
    ],
    metaPrimaryText: item.metaPrimaryText ?? "Looking for [product or service]? Explore what [Brand Name] offers and learn more.",
    metaHeadline: item.metaHeadline ?? "Explore [Brand Name]",
    metaDescription: item.metaDescription ?? "View details and learn more.",
  };
}

/**
 * Lightweight campaign starters: business-fit, objective, provider suggestions and
 * editable draft copy. No budgets, schedules, account IDs, audience IDs or tracking IDs.
 */
export const CAMPAIGN_STARTER_TEMPLATES: CampaignStarterTemplate[] = [
  template({
    id: "ecommerce-sales-search",
    name: "Drive product sales",
    description: "Reach shoppers looking for products like yours and send them to a relevant product or collection page.",
    industry: "ECOMMERCE",
    objective: "SALES",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["online store", "product discovery", "purchases"],
    googleHeadlines: ["Shop [Product Category]", "Explore [Brand Name]", "Find [Product Type]"],
    googleDescriptions: ["Browse [Brand Name]'s [product category] and review product details.", "Explore the range and visit the product page to find the right option."],
    metaPrimaryText: "Explore [Brand Name]'s [product category]. Browse product details and find an option that fits your needs.",
    metaHeadline: "Explore the collection",
    metaDescription: "See product details on the website.",
  }),
  template({
    id: "ecommerce-website-traffic",
    name: "Bring visitors to a collection",
    description: "Introduce a product range and bring relevant visitors to a focused collection page.",
    industry: "ECOMMERCE",
    objective: "WEBSITE_TRAFFIC",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["collection", "website visits", "product range"],
  }),
  template({
    id: "local-services-leads",
    name: "Generate service enquiries",
    description: "Reach people looking for a local service and guide them to request a quote or contact your team.",
    industry: "LOCAL_SERVICES",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["local business", "quote requests", "enquiries"],
    googleHeadlines: ["[Service] Near You", "Contact [Business Name]", "Request Service Details"],
    googleDescriptions: ["Learn about [Business Name]'s [service] and request more information.", "See available service details and contact the team about your requirements."],
    metaPrimaryText: "Need help with [service]? Learn about the services offered by [Business Name] and send an enquiry.",
    metaHeadline: "Request service information",
    metaDescription: "Tell us what you need.",
  }),
  template({
    id: "education-course-leads",
    name: "Get course enquiries",
    description: "Help prospective learners discover a course and request information about curriculum, eligibility or admissions.",
    industry: "EDUCATION",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["courses", "admissions", "education"],
    googleHeadlines: ["Explore [Course Name]", "Learn About [Institute]", "Course Information"],
    googleDescriptions: ["Review course details, format and eligibility from [Institute].", "Explore the programme and request information about the next step."],
    metaPrimaryText: "Considering [subject or course]? Explore the programme details and request information from [Institute].",
    metaHeadline: "Explore course details",
    metaDescription: "Get course information.",
  }),
  template({
    id: "real-estate-leads",
    name: "Generate property enquiries",
    description: "Reach people researching property options and guide them to project details or a site-visit enquiry.",
    industry: "REAL_ESTATE",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["property", "project enquiries", "site visits"],
    googleHeadlines: ["Explore [Project Name]", "View Property Details", "Enquire About [Location]"],
    googleDescriptions: ["Review verified details for [Project Name] and request more information.", "Explore the property information and ask about a visit or availability."],
    metaPrimaryText: "Explore [Project Name]. Review the available property information and send an enquiry to learn more.",
    metaHeadline: "View project details",
    metaDescription: "Request more information.",
  }),
  template({
    id: "saas-demo-leads",
    name: "Get software demo requests",
    description: "Reach teams researching a business solution and guide interested prospects to request a demo.",
    industry: "SAAS",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["software", "product demo", "B2B leads"],
    googleHeadlines: ["Explore [Product Name]", "See [Workflow] in Action", "Request a Product Demo"],
    googleDescriptions: ["Learn how [Product Name] supports [verified workflow or use case].", "Explore product details and request a walkthrough with the team."],
    metaPrimaryText: "Looking to improve [workflow]? Explore [Product Name] and request a demo to see its available features.",
    metaHeadline: "Explore the product",
    metaDescription: "Request a product demo.",
  }),
  template({
    id: "hospitality-booking-leads",
    name: "Get booking enquiries",
    description: "Showcase your venue or experience and help interested customers enquire about a booking.",
    industry: "HOSPITALITY",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["hospitality", "reservations", "bookings"],
  }),
  template({
    id: "general-website-traffic",
    name: "Grow relevant website visits",
    description: "Bring relevant visitors to an important page, service, product or resource on your website.",
    industry: "GENERAL",
    objective: "WEBSITE_TRAFFIC",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "LANDING_PAGE_VIEWS",
    tags: ["website", "visits", "consideration"],
  }),
  template({
    id: "general-sales-conversions",
    name: "Drive more sales",
    description: "Promote a product, subscription or bookable service to people who are ready to take the next step.",
    industry: "GENERAL",
    objective: "SALES",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "OFFSITE_CONVERSIONS",
    tags: ["sales", "purchases", "bookings"],
    googleHeadlines: ["Explore [Offer Name]", "Choose [Brand Name]", "View [Product or Service]"],
    googleDescriptions: ["Review the details of [offer] from [Brand Name] and choose the next step.", "Explore [product or service] and visit the website for more information."],
    metaPrimaryText: "Discover [offer] from [Brand Name]. Explore the details and find out how to get started.",
    metaHeadline: "Explore the offer",
    metaDescription: "View details from [Brand Name].",
  }),
  template({
    id: "general-lead-enquiries",
    name: "Collect qualified enquiries",
    description: "Give interested customers a clear way to request information, a quote, a consultation or a callback.",
    industry: "GENERAL",
    objective: "LEADS",
    providers: BOTH,
    googleCampaignType: "SEARCH",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "LEAD_GENERATION",
    tags: ["lead generation", "consultation", "quote requests"],
    googleHeadlines: ["Ask [Brand Name]", "Request More Information", "Get Details About [Offer]"],
    googleDescriptions: ["Learn more about [offer] and send an enquiry to the team.", "Request details from [Brand Name] about the product or service you need."],
    metaPrimaryText: "Need more information about [offer]? Send an enquiry to [Brand Name] and the team can help with the next step.",
    metaHeadline: "Request more information",
    metaDescription: "Send an enquiry.",
  }),
  template({
    id: "general-brand-awareness",
    name: "Build brand awareness",
    description: "Introduce your brand to relevant audiences with a clear message and recognizable creative.",
    industry: "GENERAL",
    objective: "AWARENESS",
    providers: BOTH,
    googleCampaignType: "DISPLAY",
    googlePerformanceGoal: "IMPRESSIONS",
    metaOptimizationGoal: "REACH",
    tags: ["reach", "brand introduction", "visibility"],
  }),
  template({
    id: "general-engagement",
    name: "Increase content engagement",
    description: "Encourage people to interact with useful or interesting content from your business.",
    industry: "GENERAL",
    objective: "ENGAGEMENT",
    providers: META,
    googleCampaignType: "DEMAND_GEN",
    googlePerformanceGoal: "CLICKS",
    metaOptimizationGoal: "POST_ENGAGEMENT",
    tags: ["social content", "interaction", "community"],
  }),
  template({
    id: "general-app-promotion",
    name: "Promote app installs",
    description: "Introduce your mobile app and help relevant users discover the app listing and installation path.",
    industry: "GENERAL",
    objective: "APP_PROMOTION",
    providers: BOTH,
    googleCampaignType: "APP",
    googlePerformanceGoal: "CONVERSIONS",
    metaOptimizationGoal: "APP_INSTALLS",
    tags: ["mobile app", "installs", "app promotion"],
  }),
];

export function getTemplatesForIndustry(
  industry: CampaignTemplateIndustry,
): CampaignStarterTemplate[] {
  if (industry === "GENERAL") return CAMPAIGN_STARTER_TEMPLATES;
  return CAMPAIGN_STARTER_TEMPLATES.filter(
    (item) => item.industry === industry || item.industry === "GENERAL",
  );
}
