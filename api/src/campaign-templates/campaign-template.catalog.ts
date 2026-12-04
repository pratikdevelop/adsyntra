import type { CampaignTemplateObjective as Objective } from "./campaign-template.types.js";

export type CampaignTemplateIndustry =
  | "ECOMMERCE"
  | "LOCAL_SERVICES"
  | "EDUCATION"
  | "REAL_ESTATE"
  | "SAAS"
  | "HOSPITALITY"
  | "GENERAL";

export type CampaignTemplateProvider = "googleAds" | "metaAds";

export type CampaignCreativeStyle =
  | "Premium lifestyle"
  | "Minimal product focus"
  | "Bold promotional"
  | "Editorial / magazine"
  | "Playful and energetic";

export type CampaignCreativeLayout =
  | "PRODUCT_HERO"
  | "SERVICE_IN_ACTION"
  | "LEARNING_MOMENT"
  | "PROPERTY_SHOWCASE"
  | "SOFTWARE_WORKFLOW"
  | "VENUE_EXPERIENCE"
  | "BRAND_EDITORIAL";

export interface CampaignCreativeBlueprint {
  format: "SINGLE_IMAGE";
  formatLabel: string;
  aspectRatio: "4:5" | "1:1" | "9:16" | "16:9" | "1.91:1";
  googleAspectRatio: "4:5" | "1:1" | "16:9" | "1.91:1";
  style: CampaignCreativeStyle;
  layout: CampaignCreativeLayout;
  visualDirection: string;
  overlayHeadline: string;
  overlaySupport: string;
  cta: string;
  metaCallToAction:
    | "SHOP_NOW"
    | "LEARN_MORE"
    | "GET_QUOTE"
    | "SIGN_UP"
    | "INSTALL_MOBILE_APP";
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  imagePrompt: string;
}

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
  creative: CampaignCreativeBlueprint;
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

const CREATIVE_VISUAL_DIRECTIONS: Record<CampaignTemplateIndustry, {
  layout: CampaignCreativeLayout;
  style: CampaignCreativeStyle;
  direction: string;
  backgroundColor: string;
  accentColor: string;
  textColor: string;
}> = {
  ECOMMERCE: {
    layout: "PRODUCT_HERO",
    style: "Minimal product focus",
    direction: "A premium product hero photograph with the featured item as the clear focal point, tactile material detail, soft studio light and generous negative space for ad copy.",
    backgroundColor: "#f3eee7",
    accentColor: "#b86b4b",
    textColor: "#30251f",
  },
  LOCAL_SERVICES: {
    layout: "SERVICE_IN_ACTION",
    style: "Premium lifestyle",
    direction: "A credible professional delivering the service in a bright, real customer setting. Show an authentic moment, clean surroundings and a confident human presence.",
    backgroundColor: "#e9f0ec",
    accentColor: "#34745e",
    textColor: "#183b30",
  },
  EDUCATION: {
    layout: "LEARNING_MOMENT",
    style: "Premium lifestyle",
    direction: "An aspirational learning moment with a focused learner, practical study materials and a bright modern learning environment. Keep the image authentic and encouraging.",
    backgroundColor: "#edf0f8",
    accentColor: "#586da8",
    textColor: "#202d54",
  },
  REAL_ESTATE: {
    layout: "PROPERTY_SHOWCASE",
    style: "Editorial / magazine",
    direction: "An architectural property photograph with strong natural light, clean composition and a clear view of the property's most compelling real feature. Avoid unrealistic luxury cues.",
    backgroundColor: "#eeeae3",
    accentColor: "#8b7654",
    textColor: "#302b23",
  },
  SAAS: {
    layout: "SOFTWARE_WORKFLOW",
    style: "Minimal product focus",
    direction: "A polished product-marketing composition with a laptop or phone showing abstract, legible-free interface blocks, supported by a calm modern workspace and a clear focal point.",
    backgroundColor: "#eaf0f8",
    accentColor: "#5278b9",
    textColor: "#1d2b43",
  },
  HOSPITALITY: {
    layout: "VENUE_EXPERIENCE",
    style: "Premium lifestyle",
    direction: "An inviting editorial photograph of the guest experience: warm natural light, thoughtful details, welcoming surroundings and a realistic sense of place.",
    backgroundColor: "#f2e9df",
    accentColor: "#b8794f",
    textColor: "#3f2b20",
  },
  GENERAL: {
    layout: "BRAND_EDITORIAL",
    style: "Bold promotional",
    direction: "A clear, polished brand campaign photograph that communicates the product or service benefit at a glance, with a single strong focal point and uncluttered composition.",
    backgroundColor: "#edf0f2",
    accentColor: "#496a7a",
    textColor: "#1e3038",
  },
};

function buildCreativeBlueprint(
  item: Pick<CampaignStarterTemplate, "industry" | "objective" | "googleCampaignType" | "description">,
): CampaignCreativeBlueprint {
  const visual = CREATIVE_VISUAL_DIRECTIONS[item.industry];
  const objectiveCopy: Record<Objective, { headline: string; support: string; cta: string; metaCta: CampaignCreativeBlueprint["metaCallToAction"] }> = {
    SALES: { headline: "Find your next favourite", support: "Explore the collection", cta: "Shop now", metaCta: "SHOP_NOW" },
    LEADS: { headline: "Let's find the right fit", support: "Get the details you need", cta: "Get quote", metaCta: "GET_QUOTE" },
    WEBSITE_TRAFFIC: { headline: "Explore what is possible", support: "See the details online", cta: "Learn more", metaCta: "LEARN_MORE" },
    AWARENESS: { headline: "Meet [Brand Name]", support: "A better way to discover [offer]", cta: "Learn more", metaCta: "LEARN_MORE" },
    ENGAGEMENT: { headline: "Be part of the conversation", support: "Discover and share more", cta: "Learn more", metaCta: "LEARN_MORE" },
    APP_PROMOTION: { headline: "More, right at your fingertips", support: "Discover the app", cta: "Install now", metaCta: "INSTALL_MOBILE_APP" },
  };
  const copy = objectiveCopy[item.objective];
  const googleAspectRatio = item.googleCampaignType === "DISPLAY"
    ? "1.91:1"
    : item.googleCampaignType === "APP"
      ? "1:1"
      : "1.91:1";

  return {
    format: "SINGLE_IMAGE",
    formatLabel: "Single image · Meta Feed",
    aspectRatio: "4:5",
    googleAspectRatio,
    style: visual.style,
    layout: visual.layout,
    visualDirection: visual.direction,
    overlayHeadline: copy.headline,
    overlaySupport: copy.support,
    cta: copy.cta,
    metaCallToAction: copy.metaCta,
    backgroundColor: visual.backgroundColor,
    accentColor: visual.accentColor,
    textColor: visual.textColor,
    imagePrompt: [
      "Create an original, high-quality paid social advertising image.",
      visual.direction,
      `Business offer and campaign context: ${item.description}`,
      "Composition: one clear hero subject, balanced negative space for a headline overlay, strong visual hierarchy and mobile-first readability.",
      "Use realistic photography or polished commercial art direction appropriate to the business. Keep the subject and important details inside the safe area.",
      "Do not render words, letters, prices, logos, watermarks, fake testimonials or interface text; the ad copy and brand identity will be added separately in the editor.",
      "Deliver a clean 4:5 portrait image suitable for a social feed advertisement.",
    ].join(" "),
  };
}

function template(
  item: Omit<CampaignStarterTemplate, "googleHeadlines" | "googleDescriptions" | "metaPrimaryText" | "metaHeadline" | "metaDescription" | "creative"> &
    Partial<Pick<CampaignStarterTemplate, "googleHeadlines" | "googleDescriptions" | "metaPrimaryText" | "metaHeadline" | "metaDescription" | "creative">>,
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
    creative: item.creative ?? buildCreativeBlueprint(item),
  };
}

/**
 * Creative-first campaign starters: business fit, objective, provider suggestions,
 * editable ad copy and an image-production blueprint. No budgets, schedules, account IDs,
 * audience IDs, tracking IDs or publishable media placeholders.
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
