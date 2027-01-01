import type {
  CampaignTemplateIndustry,
  CampaignTemplateMarketingPlaybook,
  CampaignTemplateObjective,
  CampaignTemplateProvider,
} from "./campaign-template-picker.types";

export type NormalizedBusinessModel =
  | "STORE_FRONT"
  | "SERVICE_AREA"
  | "HYBRID"
  | "ONLINE_ONLY";

export interface TemplateFitTemplateInput {
  id: string;
  name: string;
  industry: CampaignTemplateIndustry;
  objective: CampaignTemplateObjective;
  providers: CampaignTemplateProvider[];
  googleCampaignType: string;
  marketingPlaybook?: CampaignTemplateMarketingPlaybook;
}

export interface TemplateFitProfileInput {
  businessModel?: string | null;
  industryCode?: string | null;
  industryLabel?: string | null;
  hasWebsite?: boolean;
  hasAddress?: boolean;
  serviceAreas?: readonly string[] | null;
}

export interface TemplateDomainMismatch {
  kind: "PHYSICAL_TO_ONLINE" | "ONLINE_TO_PHYSICAL" | "MODEL_MISMATCH";
  badgeLabel: string;
  title: string;
  summary: string;
  cautions: string[];
}

export interface TemplateObjectiveConflict {
  templateObjective: CampaignTemplateObjective;
  selectedObjective: string;
  message: string;
}

export interface TemplateBusinessFitAssessment {
  normalizedBusinessModel: NormalizedBusinessModel | null;
  domainMismatch: TemplateDomainMismatch | null;
  objectiveConflict: TemplateObjectiveConflict | null;
  /** Advisory assessment never blocks template selection or campaign creation. */
  canProceed: true;
}

const MODEL_ALIASES: Record<string, NormalizedBusinessModel> = {
  STORE_FRONT: "STORE_FRONT",
  STOREFRONT: "STORE_FRONT",
  STORE: "STORE_FRONT",
  PHYSICAL_STORE: "STORE_FRONT",
  PHYSICAL_STOREFRONT: "STORE_FRONT",
  SERVICE_AREA: "SERVICE_AREA",
  SERVICE_AREA_BUSINESS: "SERVICE_AREA",
  FIELD_SERVICE: "SERVICE_AREA",
  MOBILE_SERVICE: "SERVICE_AREA",
  HYBRID: "HYBRID",
  OMNICHANNEL: "HYBRID",
  ONLINE_AND_PHYSICAL_BUSINESS: "HYBRID",
  ONLINE_ONLY: "ONLINE_ONLY",
  ONLINE_ONLY_BUSINESS: "ONLINE_ONLY",
  ONLINE: "ONLINE_ONLY",
  ECOMMERCE: "ONLINE_ONLY",
  E_COMMERCE: "ONLINE_ONLY",
};

const OBJECTIVE_LABELS: Record<string, string> = {
  SALES: "Sales",
  LEADS: "Leads",
  WEBSITE_TRAFFIC: "Website traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  APP_PROMOTION: "App promotion",
};

export function normalizeTemplateBusinessModel(
  value?: string | null,
): NormalizedBusinessModel | null {
  const normalized = value?.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!normalized) return null;
  return MODEL_ALIASES[normalized] ?? null;
}

export function isPhysicalBusinessModel(
  model: NormalizedBusinessModel | null,
): model is "STORE_FRONT" | "SERVICE_AREA" {
  return model === "STORE_FRONT" || model === "SERVICE_AREA";
}

function isOnlineServiceTemplate(template: TemplateFitTemplateInput): boolean {
  const playbook = template.marketingPlaybook;
  const models = playbook?.businessFit.businessModels ?? [];
  if (template.industry === "SAAS" || playbook?.verticalId === "SAAS") {
    return true;
  }
  if (template.googleCampaignType === "APP" || template.objective === "APP_PROMOTION") {
    return true;
  }
  if (
    playbook?.verticalId !== "GENERAL_FALLBACK" &&
    models.length > 0 &&
    !models.includes("STORE_FRONT") &&
    !models.includes("SERVICE_AREA") &&
    models.some((model) => model === "ONLINE_ONLY" || model === "B2B")
  ) {
    return true;
  }
  return false;
}

function isPhysicalLocalTemplate(template: TemplateFitTemplateInput): boolean {
  const playbook = template.marketingPlaybook;
  const models = playbook?.businessFit.businessModels ?? [];
  if (
    template.industry === "LOCAL_SERVICES" ||
    template.industry === "HEALTHCARE" ||
    template.industry === "BEAUTY" ||
    template.industry === "SPORTS" ||
    template.industry === "FOOD_AND_BEVERAGE" ||
    playbook?.verticalId === "LOCAL_SERVICES" ||
    playbook?.verticalId === "HEALTHCARE" ||
    playbook?.verticalId === "BEAUTY_FITNESS"
  ) {
    return true;
  }
  if (
    playbook?.verticalId !== "GENERAL_FALLBACK" &&
    models.length > 0 &&
    !models.includes("ONLINE_ONLY") &&
    models.some((model) => model === "STORE_FRONT" || model === "SERVICE_AREA")
  ) {
    return true;
  }
  return false;
}

export function assessTemplateBusinessFit(input: {
  template: TemplateFitTemplateInput;
  profile?: TemplateFitProfileInput | null;
  selectedObjective?: string | null;
}): TemplateBusinessFitAssessment {
  const { template, profile, selectedObjective } = input;
  const playbook = template.marketingPlaybook;
  const model = normalizeTemplateBusinessModel(profile?.businessModel);
  const supportedModels = playbook?.businessFit.businessModels ?? [];
  const isFallback = playbook?.verticalId === "GENERAL_FALLBACK";
  const hasLocalPresence = Boolean(
    profile?.hasAddress || (profile?.serviceAreas && profile.serviceAreas.length > 0),
  );

  let domainMismatch: TemplateDomainMismatch | null = null;

  if (isPhysicalBusinessModel(model)) {
    const onlineFocused = isOnlineServiceTemplate(template);
    const modelExcluded =
      !isFallback &&
      supportedModels.length > 0 &&
      !supportedModels.includes(model);

    if (onlineFocused || modelExcluded) {
      const modelLabel =
        model === "STORE_FRONT" ? "physical storefront" : "service-area business";
      const cautions: string[] = [
        "This template is written for online, software, or web-checkout journeys and does not include local storefront, radius, or visit/call cues by default.",
        "Review headlines, descriptions, and CTAs (such as trial, sign-up, or online shopping language) so they match your physical offering before launch.",
      ];
      if (hasLocalPresence || model === "STORE_FRONT" || model === "SERVICE_AREA") {
        cautions.push(
          "Your Business Profile location/service-area details stay intact—confirm included geo locations or Google radius targeting in Campaign Builder.",
        );
      }
      if (profile?.hasWebsite === false) {
        cautions.push(
          "This template expects an active website landing page; supply a verified destination URL or switch to an Instant Form / call-supported setup.",
        );
      }
      if (template.googleCampaignType === "APP" || template.objective === "APP_PROMOTION") {
        cautions.push(
          "App promotion campaigns do not support Google radius targeting and require a published mobile app store listing.",
        );
      }
      for (const note of playbook?.businessFit.notSuitableFor.slice(0, 2) ?? []) {
        if (!cautions.includes(note)) cautions.push(note);
      }

      domainMismatch = {
        kind: "PHYSICAL_TO_ONLINE",
        badgeLabel:
          template.industry === "SAAS" || playbook?.verticalId === "SAAS"
            ? "SaaS / online template"
            : template.objective === "APP_PROMOTION"
              ? "App / digital template"
              : "Online-focused template",
        title: `Online-focused template for your ${modelLabel}`,
        summary: `“${template.name}” targets ${
          supportedModels.length
            ? supportedModels.map((item) => item.replace(/_/g, " ").toLowerCase()).join(", ")
            : "online/digital"
        } journeys, while your Business Profile is set to ${modelLabel}. You can still use and customize every field.`,
        cautions,
      };
    }
  } else if (model === "ONLINE_ONLY") {
    const localFocused = isPhysicalLocalTemplate(template);
    const modelExcluded =
      !isFallback &&
      supportedModels.length > 0 &&
      !supportedModels.includes("ONLINE_ONLY");

    if (localFocused || modelExcluded) {
      const cautions: string[] = [
        "This template assumes a local service area, physical storefront, or in-person visit workflow.",
        "Review location placeholders ([City], [Service Area]) and replace or remove local-only wording so ads match your online delivery footprint.",
      ];
      for (const note of playbook?.businessFit.notSuitableFor.slice(0, 2) ?? []) {
        if (!cautions.includes(note)) cautions.push(note);
      }

      domainMismatch = {
        kind: "ONLINE_TO_PHYSICAL",
        badgeLabel: "Local / store template",
        title: "Local / physical-business template for an online business",
        summary: `“${template.name}” is designed for local or storefront businesses, while your Business Profile is set to online-only. You can still use it and adjust copy and locations.`,
        cautions,
      };
    }
  }

  let objectiveConflict: TemplateObjectiveConflict | null = null;
  const trimmedSelectedObjective = selectedObjective?.trim() ?? "";
  if (trimmedSelectedObjective) {
    const supportedObjectives = playbook?.supportedObjectives?.length
      ? playbook.supportedObjectives
      : [template.objective];
    if (!supportedObjectives.includes(trimmedSelectedObjective as CampaignTemplateObjective)) {
      const selectedLabel = OBJECTIVE_LABELS[trimmedSelectedObjective] ?? trimmedSelectedObjective;
      const templateLabel = OBJECTIVE_LABELS[template.objective] ?? template.objective;
      objectiveConflict = {
        templateObjective: template.objective,
        selectedObjective: trimmedSelectedObjective,
        message: `Your selected goal (${selectedLabel}) differs from this template's ${templateLabel} playbook. Review Google performance goal, Meta optimization goal, destination type, and conversion tracking before launching.`,
      };
    }
  }

  return {
    normalizedBusinessModel: model,
    domainMismatch,
    objectiveConflict,
    canProceed: true,
  };
}
