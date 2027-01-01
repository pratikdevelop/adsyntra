import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { AiModelError, isAiModelConfigured, isAiModelTimeout } from "../ai/ai-model.adapter.js";
import { createPerUserAiLimiter } from "../utils/ai-usage-limits.js";
import BusinessProfileModel from "../models/business-profile.model.js";
import UserModel from "../models/user.model.js";
import { validateCampaignTemplateFinderContext } from "../campaign-templates/campaign-template-context.validation.js";
import {
  CampaignTemplateValidationError,
  isCampaignTemplateObjective,
  isCampaignTemplateProvider,
} from "../campaign-templates/campaign-template.service.js";
import { searchCampaignTemplatesWithRecommendations } from "../campaign-templates/campaign-template-recommendation.service.js";
import {
  CampaignTemplatePersonalizationValidationError,
} from "../campaign-templates/campaign-template-personalization.types.js";
import {
  validateCampaignTemplatePersonalizationRequest,
} from "../campaign-templates/campaign-template-personalization.validation.js";
import {
  suggestCampaignTemplatePersonalization,
} from "../campaign-templates/campaign-template-personalization.service.js";
import {
  CampaignTemplateKeywordAssistanceValidationError,
  validateCampaignTemplateKeywordAssistanceRequest,
} from "../campaign-templates/campaign-template-keyword-assistance.validation.js";
import {
  assistCampaignTemplateKeywords,
} from "../campaign-templates/campaign-template-keyword-assistance.service.js";
import {
  CampaignTemplateCustomValidationError,
  generateAiCustomCampaignTemplate,
  validateCampaignTemplateCustomRequest,
} from "../campaign-templates/campaign-template-custom.service.js";

const router = Router();

// Keyed by Clerk user id (not IP): requests arrive through the Next.js server,
// so an IP key would make every advertiser share one bucket.
const personalizationSuggestionsLimiter = createPerUserAiLimiter({
  limit: 10,
  message: "Too many personalization analyses. Please wait a moment and try again.",
});
const keywordAssistanceLimiter = createPerUserAiLimiter({
  limit: 10,
  message: "Too many AI keyword requests. Please wait a moment and try again.",
});
const customTemplateLimiter = createPerUserAiLimiter({
  limit: 10,
  message: "Too many custom AI template requests. Please wait a moment and try again.",
});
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

router.get("/context", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const user = await UserModel.findOne({ clerkUserId: userId })
      .select("preferences.campaignTemplateFinder")
      .lean()
      .exec();
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      context: user?.preferences?.campaignTemplateFinder ?? null,
    });
  } catch (error) {
    console.error("[Campaign Templates] Failed to load saved Template Finder context:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load your saved business details right now.",
    });
  }
});

router.put("/context", async (req: Request, res: Response) => {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  let context;
  try {
    context = validateCampaignTemplateFinderContext(req.body);
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : "Invalid Template Finder details.",
    });
  }

  try {
    const user = await UserModel.findOneAndUpdate(
      { clerkUserId: userId },
      {
        $set: { "preferences.campaignTemplateFinder": context },
        $setOnInsert: { clerkUserId: userId },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    )
      .select("preferences.campaignTemplateFinder")
      .lean()
      .exec();

    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).json({
      success: true,
      message: "Template Finder business details saved.",
      context: user?.preferences?.campaignTemplateFinder ?? context,
    });
  } catch (error) {
    console.error("[Campaign Templates] Failed to save Template Finder context:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to save your business details right now.",
    });
  }
});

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
    const browseAllValue = readOptionalQueryString(req.query.browseAll, "browseAll");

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
    if (browseAllValue !== undefined && !["1", "true", "0", "false"].includes(browseAllValue.toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: "browseAll must be 1, true, 0, or false.",
      });
    }

    const objective = objectiveValue && isCampaignTemplateObjective(objectiveValue)
      ? objectiveValue
      : undefined;
    const provider = providerValue && isCampaignTemplateProvider(providerValue)
      ? providerValue
      : undefined;
    const browseAll = browseAllValue ? ["1", "true"].includes(browseAllValue.toLowerCase()) : false;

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
      ...(browseAll ? { browseAll: true } : {}),
    }, { userId });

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

router.post(
  "/personalization/suggestions",
  personalizationSuggestionsLimiter,
  async (req: Request, res: Response) => {
    const { userId } = getAuth(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    let input;
    try {
      input = validateCampaignTemplatePersonalizationRequest(req.body);
    } catch (error) {
      if (error instanceof CampaignTemplatePersonalizationValidationError) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }
      throw error;
    }

    if (!isAiModelConfigured()) {
      return res.status(503).json({
        success: false,
        message: "AI personalization suggestions are temporarily unavailable.",
      });
    }

    try {
      const profile = await BusinessProfileModel.findOne({ clerkUserId: userId }).lean().exec();
      if (!profile && !input.businessDescription && !input.websiteUrl) {
        return res.status(400).json({
          success: false,
          message: "Add a business description or website URL before requesting AI suggestions.",
        });
      }

      const data = await suggestCampaignTemplatePersonalization(profile ?? null, input, { ownerUserId: userId });
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      if (error instanceof CampaignTemplatePersonalizationValidationError) {
        console.error("[Campaign Templates] AI suggestions failed validation:", error.message);
        return res.status(502).json({
          success: false,
          message: "The AI response could not be safely validated. Please try again.",
        });
      }

      if (isAiModelTimeout(error)) {
        return res.status(504).json({
          success: false,
          message: "The personalization analysis took too long. Please try again.",
        });
      }
      if (error instanceof AiModelError) {
        const statusCode = error.statusCode === 429 ? 429 : 502;
        return res.status(statusCode).json({
          success: false,
          message: statusCode === 429
            ? "You have reached today's shared AI usage limit. Please try again tomorrow or fill the details manually."
            : "AI personalization suggestions are temporarily unavailable. You can fill the details manually.",
        });
      }

      console.error("[Campaign Templates] Personalization suggestions failed:", error);
      return res.status(502).json({
        success: false,
        message: "Unable to generate personalization suggestions right now.",
      });
    }
  },
);


router.post(
  "/keyword-assistance",
  keywordAssistanceLimiter,
  async (req: Request, res: Response) => {
    const { userId } = getAuth(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    let input;
    try {
      input = validateCampaignTemplateKeywordAssistanceRequest(req.body);
    } catch (error) {
      if (error instanceof CampaignTemplateKeywordAssistanceValidationError) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }
      throw error;
    }

    if (!isAiModelConfigured()) {
      return res.status(503).json({
        success: false,
        message: "AI keyword suggestions are temporarily unavailable.",
      });
    }

    try {
      const data = await assistCampaignTemplateKeywords(input, { ownerUserId: userId });
      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({ success: true, data });
    } catch (error) {
      if (error instanceof CampaignTemplateKeywordAssistanceValidationError) {
        console.error("[Campaign Templates] AI keywords failed validation:", error.message);
        return res.status(502).json({
          success: false,
          message: "The AI response did not contain valid Google Ads keywords. Please try again.",
        });
      }

      if (isAiModelTimeout(error)) {
        return res.status(504).json({
          success: false,
          message: "AI keyword suggestions took too long. Please try again.",
        });
      }
      if (error instanceof AiModelError) {
        const statusCode = error.statusCode === 429 ? 429 : 502;
        return res.status(statusCode).json({
          success: false,
          message: statusCode === 429
            ? "You have reached today's shared AI or keyword-assistance limit. Try again later or add keywords manually."
            : "AI keyword suggestions are temporarily unavailable. You can add keywords manually.",
        });
      }

      console.error("[Campaign Templates] AI keyword assistance failed:", error);
      return res.status(502).json({
        success: false,
        message: "Unable to generate AI keyword suggestions right now.",
      });
    }
  },
);

router.post(
  "/custom-template",
  customTemplateLimiter,
  async (req: Request, res: Response) => {
    const { userId } = getAuth(req);
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    let input;
    try {
      input = validateCampaignTemplateCustomRequest(req.body);
    } catch (error) {
      if (error instanceof CampaignTemplateCustomValidationError) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }
      throw error;
    }

    if (!isAiModelConfigured()) {
      return res.status(503).json({
        success: false,
        message: "Custom AI template generation is temporarily unavailable.",
      });
    }

    try {
      const profile = await BusinessProfileModel.findOne({ clerkUserId: userId })
        .select("industry businessModel currency")
        .lean()
        .exec();

      const data = await generateAiCustomCampaignTemplate(input, {
        ownerUserId: userId,
        profileIndustry: profile?.industry?.label ?? profile?.industry?.code ?? null,
        profileBusinessModel: profile?.businessModel ?? null,
        profileCurrency: profile?.currency ?? null,
      });

      res.setHeader("Cache-Control", "private, no-store");
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      if (error instanceof CampaignTemplateCustomValidationError) {
        console.error("[Campaign Templates] AI custom template failed validation:", error.message);
        return res.status(502).json({
          success: false,
          message: "The generated AI template could not be safely validated. Please try again.",
        });
      }

      if (isAiModelTimeout(error)) {
        return res.status(504).json({
          success: false,
          message: "Generating your custom AI template took too long. Please try again.",
        });
      }
      if (error instanceof AiModelError) {
        const statusCode = error.statusCode === 429 ? 429 : 502;
        return res.status(statusCode).json({
          success: false,
          message: statusCode === 429
            ? "You have reached today's shared AI usage limit. Try again tomorrow or pick a catalog template."
            : "Custom AI template generation is temporarily unavailable.",
        });
      }

      console.error("[Campaign Templates] Custom AI template generation failed:", error);
      return res.status(502).json({
        success: false,
        message: "Unable to generate a custom AI template right now.",
      });
    }
  },
);

export default router;
