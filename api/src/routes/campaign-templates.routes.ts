import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import {
  CampaignTemplateValidationError,
  isCampaignTemplateObjective,
  isCampaignTemplateProvider,
} from "../campaign-templates/campaign-template.service.js";
import { searchCampaignTemplatesWithRecommendations } from "../campaign-templates/campaign-template-recommendation.service.js";

const router = Router();

function readOptionalQueryString(
  value: unknown,
  field: string,
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new CampaignTemplateValidationError(`${field} must be a single string value.`);
  }
  return value;
}

router.get("/", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  try {
    const businessDescription = readOptionalQueryString(
      req.query.businessDescription,
      "businessDescription",
    );
    if (businessDescription === undefined) {
      return res.status(400).json({
        success: false,
        message: "businessDescription is required.",
      });
    }

    const businessName = readOptionalQueryString(req.query.businessName, "businessName");
    const productOrService = readOptionalQueryString(req.query.productOrService, "productOrService");
    const targetCustomer = readOptionalQueryString(req.query.targetCustomer, "targetCustomer");
    const differentiator = readOptionalQueryString(req.query.differentiator, "differentiator");
    const workflow = readOptionalQueryString(req.query.workflow, "workflow");
    const offer = readOptionalQueryString(req.query.offer, "offer");
    const industry = readOptionalQueryString(req.query.industry, "industry");
    const businessModel = readOptionalQueryString(req.query.businessModel, "businessModel");
    const objectiveValue = readOptionalQueryString(req.query.objective, "objective");
    const search = readOptionalQueryString(req.query.q, "q");
    const providerValue = readOptionalQueryString(req.query.provider, "provider");

    if (objectiveValue && !isCampaignTemplateObjective(objectiveValue)) {
      return res.status(400).json({
        success: false,
        message: "objective is not a supported campaign objective.",
      });
    }
    if (providerValue && !isCampaignTemplateProvider(providerValue)) {
      return res.status(400).json({
        success: false,
        message: "provider must be googleAds or metaAds.",
      });
    }

    const objective = objectiveValue && isCampaignTemplateObjective(objectiveValue)
      ? objectiveValue
      : undefined;
    const provider = providerValue && isCampaignTemplateProvider(providerValue)
      ? providerValue
      : undefined;

    const data = await searchCampaignTemplatesWithRecommendations({
      businessDescription,
      ...(businessName !== undefined ? { businessName } : {}),
      ...(productOrService !== undefined ? { productOrService } : {}),
      ...(targetCustomer !== undefined ? { targetCustomer } : {}),
      ...(differentiator !== undefined ? { differentiator } : {}),
      ...(workflow !== undefined ? { workflow } : {}),
      ...(offer !== undefined ? { offer } : {}),
      ...(industry !== undefined ? { industry } : {}),
      ...(businessModel !== undefined ? { businessModel } : {}),
      ...(objective ? { objective } : {}),
      ...(search !== undefined ? { query: search } : {}),
      ...(provider ? { provider } : {}),
    });

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    if (error instanceof CampaignTemplateValidationError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    console.error("[Campaign Templates] Catalog query failed:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load campaign templates right now.",
    });
  }
});

export default router;
