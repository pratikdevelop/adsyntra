
import { Router } from "express";
import type { Request, Response, NextFunction } from "express";
import { getAuth } from "@clerk/express";

import {
    generateCreativeVariations,
    generateSpeechAudio,
    generateMusicAudio,
} from "../services/ai-creative.service.js";
import { AiModelError } from "../ai/ai-model.adapter.js";
import { createPerUserAiLimiter } from "../utils/ai-usage-limits.js";
import { researchBusinessWebsiteCached } from "../ai-campaign-setup/evidence/cached-website-research.js";

import type {
    GenerateCreativeBody,
    GenerateCreativeResponse,
} from "../types/ai-creative.types.js";

/* -------------------------------------------------------------------------- */
/* Authentication                                                             */
/* -------------------------------------------------------------------------- */

export function getAuthenticatedUserId(req: Request): string | null {
    const auth = getAuth(req);

    if (!auth.isAuthenticated || !auth.userId) {
        return null;
    }

    return auth.userId;
}

/* -------------------------------------------------------------------------- */
/* Request validation                                                         */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
}

function validateRequestBody(
    value: unknown,
): GenerateCreativeBody | string {
    if (!isRecord(value)) {
        return "Request body must be a valid JSON object.";
    }

    if (
        typeof value.prompt !== "string" ||
        !value.prompt.trim()
    ) {
        return "Request body must include a valid prompt string.";
    }

    const prompt = value.prompt.trim();

    if (prompt.length < 8) {
        return "Creative prompt must be at least 8 characters long.";
    }

    if (prompt.length > 2000) {
        return "Creative prompt must not exceed 2000 characters.";
    }

    if (
        value.numberOfVariations !== undefined &&
        ![1, 2, 3].some(
            (count) => count === value.numberOfVariations,
        )
    ) {
        return "numberOfVariations must be 1, 2, or 3.";
    }

    return value as unknown as GenerateCreativeBody;
}

/* -------------------------------------------------------------------------- */
/* Error classification                                                       */
/* -------------------------------------------------------------------------- */

type CreativeErrorCategory =
    | "VALIDATION"
    | "CONFIGURATION"
    | "PROVIDER"
    | "INTERNAL";

interface ClassifiedCreativeError {
    category: CreativeErrorCategory;
    statusCode: number;
    code: string;
    message: string;
}

function classifyCreativeError(
    error: unknown,
): ClassifiedCreativeError {
    const message =
        error instanceof Error
            ? error.message
            : "An unexpected creative generation error occurred.";
    const statusCode = error && typeof error === "object" && "statusCode" in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0;
    if (
        error instanceof AiModelError ||
        statusCode === 429 ||
        statusCode === 502 ||
        statusCode === 503 ||
        statusCode === 504
    ) {
        const busy = error instanceof AiModelError && error.code === "BUSY";
        const rateLimited = statusCode === 429 ||
            (error instanceof AiModelError && error.code === "RATE_LIMITED");
        return {
            category: "PROVIDER",
            statusCode: rateLimited ? 429 : statusCode || 503,
            code: rateLimited
                ? "AI_PROVIDER_RATE_LIMITED"
                : busy
                    ? "AI_MODEL_BUSY"
                    : error instanceof AiModelError
                        ? `AI_MODEL_${error.code}`
                        : "AI_PROVIDER_UNAVAILABLE",
            message: rateLimited
                ? "AI generation is temporarily rate-limited. Please wait briefly and retry."
                : busy
                    ? "AI generation is busy. Please retry shortly."
                    : statusCode === 504
                        ? "AI generation took too long. Please retry."
                        : "AI generation is temporarily unavailable. Please retry.",
        };
    }

    // Configuration errors originate from the backend environment.
    // They should never be reported as client-side validation errors.
    if (
        /GROQ_API_KEY is not configured/i.test(message) ||
        /POLLINATIONS_API_KEY is missing/i.test(message) ||
        /Unsupported IMAGE_PROVIDER/i.test(message)
    ) {
        return {
            category: "CONFIGURATION",
            statusCode: 503,
            code: "AI_CREATIVE_CONFIGURATION_ERROR",
            message: "AI creative generation is temporarily unavailable. Please retry shortly.",
        };
    }

    // These messages are generated by the request validation
    // implemented in the AI Creative service.
    const validationPatterns = [
        /^A valid creative request body is required/i,
        /^Creative prompt must/i,
        /^Unsupported creative kind/i,
        /^Video creative generation is not available yet/i,
        /^Unsupported creative aspect ratio/i,
        /^Unsupported Google Ads aspect ratio/i,
        /^Unsupported Google Ads campaign type/i,
        /^Unsupported Google Demand Gen format/i,
        /^numberOfVariations must/i,
        /^Creative style must/i,
        /^Platforms must/i,
        /^One or more selected platforms/i,
        /^Brand website URL must/i,
        /^Only HTTP and HTTPS URLs/i,

        // Campaign-aware validation
        /^creativeTargets must/i,
        /^assetRequests must/i,
        /^One or more creative targets are invalid/i,
        /^Unsupported AI creative capability/i,
        /^Creative target .* does not match/i,
        /^Select .* in platforms/i,
        /^Duplicate creative target/i,
        /^Invalid provider objective/i,
        /^A generation request can contain at most/i,
        /^creativeTargets are required/i,
        /^Image asset requests cannot/i,
        /^One or more asset generation requests are invalid/i,
        /^Asset request .* references a capability/i,
        /^Unsupported asset requirement/i,
        /^Only IMAGE asset generation/i,
        /^Unsupported asset aspect ratio/i,
        /does not support aspect ratio/i,
        /requires between/i,
        /^Duplicate asset request/i,
        /^A single generation request can generate at most/i,
        /requires an asset request for/i,
        /^textOnly must/i,
        /^Supply a business name before generating an AI logo concept/i,
    ];

    if (validationPatterns.some((pattern) => pattern.test(message))) {
        return {
            category: "VALIDATION",
            statusCode: 400,
            code: "AI_CREATIVE_VALIDATION_ERROR",
            message,
        };
    }

    // Provider failures are upstream service failures.
    if (
        /Groq copy generation failed/i.test(message) ||
        /Pollinations image generation failed/i.test(message) ||
        /^AI creative generation failed/i.test(message)
    ) {
        return {
            category: "PROVIDER",
            statusCode: 502,
            code: "AI_CREATIVE_PROVIDER_ERROR",
            message,
        };
    }

    return {
        category: "INTERNAL",
        statusCode: 500,
        code: "AI_CREATIVE_INTERNAL_ERROR",
        message: "An unexpected error occurred while generating creatives.",
    };
}

/* -------------------------------------------------------------------------- */
/* Error response                                                             */
/* -------------------------------------------------------------------------- */

function sendCreativeError(
    res: Response,
    error: unknown,
): void {
    const classified = classifyCreativeError(error);

    // Log the failure without exposing API credentials or request prompts.
    console.error("[AI Creative] Generation failed:", {
        category: classified.category,
        code: classified.code,
        message:
            error instanceof Error
                ? error.message
                : String(error),
    });

    const retryAfterSeconds = error && typeof error === "object" && "retryAfterSeconds" in error
        ? Number((error as { retryAfterSeconds?: unknown }).retryAfterSeconds)
        : Number.NaN;
    if (classified.statusCode === 503 || classified.statusCode === 429) {
        res.setHeader(
            "Retry-After",
            String(Number.isFinite(retryAfterSeconds)
                ? Math.ceil(retryAfterSeconds)
                : classified.statusCode === 503 ? 2 : 1),
        );
    }
    res.status(classified.statusCode).json({
        success: false,
        code: classified.code,
        message: classified.message,
    });
}


function hasValidGeneratedAssets(
    assets: unknown,
): boolean {
    if (!Array.isArray(assets)) {
        return false;
    }

    return assets.every((asset) => {
        if (!isRecord(asset)) {
            return false;
        }

        if (!isRecord(asset.media)) {
            return false;
        }

        const hasValidCore =
            typeof asset.id === "string" &&
            typeof asset.generationId === "string" &&
            typeof asset.capabilityId === "string" &&
            typeof asset.requirementId === "string" &&
            typeof asset.role === "string" &&
            typeof asset.assetIndex === "number" &&
            typeof asset.name === "string" &&
            typeof asset.media.url === "string";
        if (!hasValidCore) return false;

        const mediaType = asset.mediaType ?? "IMAGE";
        if (mediaType !== "IMAGE" && mediaType !== "VIDEO") return false;
        if (mediaType === "VIDEO") {
            if (!Array.isArray(asset.motionSceneMedia) || asset.motionSceneMedia.length < 1) {
                return false;
            }
            return asset.motionSceneMedia.every((frame: unknown) =>
                isRecord(frame) && typeof frame.url === "string" && frame.url.length > 0
            );
        }
        return true;
    });
}

function hasValidCapabilityCopies(
    copies: unknown,
): boolean {
    if (!Array.isArray(copies)) {
        return false;
    }

    return copies.every((copy) => {
        if (!isRecord(copy) || !Array.isArray(copy.texts)) {
            return false;
        }

        if (
            typeof copy.capabilityId !== "string" ||
            typeof copy.platform !== "string" ||
            typeof copy.campaignType !== "string" ||
            typeof copy.adFormat !== "string"
        ) {
            return false;
        }

        return copy.texts.every((item: unknown) => {
            if (!isRecord(item)) {
                return false;
            }

            // GeneratedCapabilityCopyText is scoped by its parent copy, so
            // capabilityId belongs on `copy`, not on each nested text item.
            return (
                typeof item.requirementId === "string" &&
                typeof item.field === "string" &&
                typeof item.textIndex === "number" &&
                typeof item.text === "string"
            );
        });
    });
}

function hasValidBrandIdentity(
    value: unknown,
): boolean {
    if (!isRecord(value)) {
        return false;
    }

    return (
        typeof value.businessName === "string" &&
        value.businessName.trim().length > 0 &&
        value.source === "USER_INPUT" &&
        (value.websiteUrl === undefined || typeof value.websiteUrl === "string")
    );
}

/* -------------------------------------------------------------------------- */
/* Response validation                                                        */
/* -------------------------------------------------------------------------- */

function hasValidVariations(
    variations: unknown,
): boolean {
    if (!Array.isArray(variations)) {
        return false;
    }

    return variations.every((variation) => {
        if (!isRecord(variation)) {
            return false;
        }

        return (
            typeof variation.id === "string" &&
            typeof variation.name === "string" &&
            typeof variation.kind === "string" &&
            typeof variation.url === "string" &&
            typeof variation.headline === "string" &&
            typeof variation.primaryText === "string"
        );
    });
}

/* -------------------------------------------------------------------------- */
/* Router                                                                     */
/* -------------------------------------------------------------------------- */

const router = Router();

const aiCreativeGenerationLimiter = createPerUserAiLimiter({
    limit: 6,
    message: "Too many AI creative generation requests. Please wait before retrying.",
});

const aiWebsiteContextResearchLimiter = createPerUserAiLimiter({
    limit: 4,
    message: "Too many website research requests. Please wait before trying again.",
});

/* -------------------------------------------------------------------------- */
/* POST /api/ai-creative/website-context                                      */
/* -------------------------------------------------------------------------- */

router.post(
    "/website-context",
    aiWebsiteContextResearchLimiter,
    async (req: Request, res: Response): Promise<void> => {
        const userId = getAuthenticatedUserId(req);
        if (!userId) {
            res.status(401).json({
                success: false,
                code: "AUTHENTICATION_REQUIRED",
                message: "Authentication required.",
            });
            return;
        }

        const websiteUrl = typeof req.body?.websiteUrl === "string"
            ? req.body.websiteUrl.trim()
            : "";
        if (!websiteUrl || websiteUrl.length > 2048) {
            res.status(400).json({
                success: false,
                code: "WEBSITE_URL_REQUIRED",
                message: "Enter a website URL of 2,048 characters or fewer.",
            });
            return;
        }

        try {
            const research = await researchBusinessWebsiteCached({
                ownerUserId: userId,
                websiteUrl,
            });
            const productMap = new Map<string, {
                type: string;
                name: string;
                description: string | null;
                url: string | null;
                price: string | null;
                currency: string | null;
                brand: string | null;
                category: string | null;
            }>();
            const imageMap = new Map<string, {
                url: string;
                alt: string | null;
                source: string;
                pageTitle: string | null;
            }>();
            const brandColors: string[] = [];

            for (const page of research.pages) {
                for (const item of page.structuredItems) {
                    if (item.name && ["Product", "Service", "SoftwareApplication"].includes(item.type)) {
                        const key = item.url || `${item.type}:${item.name.toLowerCase()}`;
                        if (!productMap.has(key)) {
                            productMap.set(key, {
                                type: item.type,
                                name: item.name,
                                description: item.description,
                                url: item.url,
                                price: item.price,
                                currency: item.currency,
                                brand: item.brand,
                                category: item.category,
                            });
                        }
                    }
                }
                for (const candidate of page.images ?? []) {
                    if (!imageMap.has(candidate.url)) {
                        imageMap.set(candidate.url, {
                            ...candidate,
                            pageTitle: page.title,
                        });
                    }
                }
                for (const color of page.brandColors ?? []) {
                    if (!brandColors.includes(color)) brandColors.push(color);
                }
            }

            const homePage = research.pages.find((page) => page.kind === "WEBSITE_HOME") ?? research.pages[0];
            const products = [...productMap.values()].slice(0, 20);
            const imageCandidates = [...imageMap.values()].slice(0, 48);
            const siteDescription = homePage?.description
                ?? (homePage?.textExcerpt ? homePage.textExcerpt.slice(0, 700) : null);

            res.status(200).json({
                success: true,
                websiteUrl: research.websiteUrl,
                status: research.status,
                robots: research.robots,
                pagesAnalyzed: research.pages.length,
                siteTitle: homePage?.title ?? null,
                siteDescription,
                suggestedProductOrService: products.slice(0, 5)
                    .map((item) => item.name)
                    .join(", ") || null,
                productCandidates: products,
                imageCandidates,
                brandColors: brandColors.slice(0, 8),
                limitations: research.limitations,
            });
        } catch (error) {
            res.status(400).json({
                success: false,
                code: "WEBSITE_RESEARCH_FAILED",
                message: error instanceof Error
                    ? error.message.slice(0, 300)
                    : "The website could not be researched safely.",
            });
        }
    },
);

/* -------------------------------------------------------------------------- */
/* POST /api/ai-creative/audio/speech — generate a preset-voice MP3           */
/* -------------------------------------------------------------------------- */

router.post(
    "/audio/speech",
    aiCreativeGenerationLimiter,
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const userId = getAuthenticatedUserId(req);
        if (!userId) {
            res.status(401).json({
                success: false,
                code: "AUTHENTICATION_REQUIRED",
                message: "Authentication required.",
            });
            return;
        }

        if (!isRecord(req.body)) {
            res.status(400).json({
                success: false,
                code: "AI_SPEECH_VALIDATION_ERROR",
                message: "Request body must be a JSON object.",
            });
            return;
        }

        const text = typeof req.body.text === "string" ? req.body.text : "";
        const voice = typeof req.body.voice === "string" ? req.body.voice : "";
        if (!text.trim()) {
            res.status(400).json({
                success: false,
                code: "AI_SPEECH_TEXT_REQUIRED",
                message: "Enter a voiceover script before generating speech.",
            });
            return;
        }
        if (text.trim().length > 4_000) {
            res.status(400).json({
                success: false,
                code: "AI_SPEECH_TEXT_TOO_LONG",
                message: "Voiceover scripts must be 4,000 characters or fewer.",
            });
            return;
        }

        try {
            const audio = await generateSpeechAudio({ text, voice });
            res.status(200);
            res.setHeader("Content-Type", audio.mimeType);
            res.setHeader("Content-Length", String(audio.buffer.length));
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Cache-Control", "private, no-store");
            res.setHeader("Content-Disposition", "inline; filename*=UTF-8''adsyntra-voiceover.mp3");
            res.send(audio.buffer);
        } catch (error) {
            const providerError = error as {
                statusCode?: unknown;
                code?: unknown;
                message?: unknown;
            };
            if (
                typeof providerError?.statusCode === "number" &&
                providerError.statusCode >= 400 &&
                providerError.statusCode < 600
            ) {
                res.status(providerError.statusCode).json({
                    success: false,
                    code: typeof providerError.code === "string"
                        ? providerError.code
                        : "AI_SPEECH_PROVIDER_ERROR",
                    message: typeof providerError.message === "string"
                        ? providerError.message
                        : "Speech generation failed. Please retry.",
                });
                return;
            }
            next(error);
        }
    },
);

/* -------------------------------------------------------------------------- */
/* POST /api/ai-creative/audio/music — generate instrumental MP3              */
/* -------------------------------------------------------------------------- */

router.post(
    "/audio/music",
    aiCreativeGenerationLimiter,
    async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const userId = getAuthenticatedUserId(req);
        if (!userId) {
            res.status(401).json({
                success: false,
                code: "AUTHENTICATION_REQUIRED",
                message: "Authentication required.",
            });
            return;
        }
        if (!isRecord(req.body)) {
            res.status(400).json({
                success: false,
                code: "AI_MUSIC_VALIDATION_ERROR",
                message: "Request body must be a JSON object.",
            });
            return;
        }

        const prompt = typeof req.body.prompt === "string" ? req.body.prompt : "";
        const durationSeconds = Number(req.body.durationSeconds);
        if (!prompt.trim() || prompt.trim().length > 2_000) {
            res.status(400).json({
                success: false,
                code: prompt.trim() ? "AI_MUSIC_PROMPT_TOO_LONG" : "AI_MUSIC_PROMPT_REQUIRED",
                message: "Enter a music prompt of 2,000 characters or fewer.",
            });
            return;
        }
        if (![10, 15, 20].includes(durationSeconds)) {
            res.status(400).json({
                success: false,
                code: "AI_MUSIC_DURATION_UNSUPPORTED",
                message: "Choose a 10, 15 or 20 second music duration.",
            });
            return;
        }

        try {
            const audio = await generateMusicAudio({
                prompt,
                durationSeconds: durationSeconds as 10 | 15 | 20,
            });
            res.status(200);
            res.setHeader("Content-Type", audio.mimeType);
            res.setHeader("Content-Length", String(audio.buffer.length));
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.setHeader("Cache-Control", "private, no-store");
            res.setHeader("Content-Disposition", "inline; filename*=UTF-8''adsyntra-ai-music.mp3");
            res.send(audio.buffer);
        } catch (error) {
            const providerError = error as {
                statusCode?: unknown;
                code?: unknown;
                message?: unknown;
            };
            if (
                typeof providerError?.statusCode === "number" &&
                providerError.statusCode >= 400 &&
                providerError.statusCode < 600
            ) {
                res.status(providerError.statusCode).json({
                    success: false,
                    code: typeof providerError.code === "string"
                        ? providerError.code
                        : "AI_MUSIC_PROVIDER_ERROR",
                    message: typeof providerError.message === "string"
                        ? providerError.message
                        : "Music generation failed. Please retry.",
                });
                return;
            }
            next(error);
        }
    },
);

/* -------------------------------------------------------------------------- */
/* POST /api/ai-creative/generate                                             */
/* -------------------------------------------------------------------------- */

router.post(
    "/generate",
    aiCreativeGenerationLimiter,
    async (
        req: Request,
        res: Response,
        next: NextFunction,
    ): Promise<void> => {
        try {
            /* ---------------------------------------------------------------- */
            /* 1. Authenticate user                                             */
            /* ---------------------------------------------------------------- */

            const userId = getAuthenticatedUserId(req);

            if (!userId) {
                res.status(401).json({
                    success: false,
                    code: "AUTHENTICATION_REQUIRED",
                    message: "Authentication required.",
                });
                return;
            }

            /* ---------------------------------------------------------------- */
            /* 2. Validate request body                                         */
            /* ---------------------------------------------------------------- */

            const validatedBody = validateRequestBody(req.body);

            if (typeof validatedBody === "string") {
                res.status(400).json({
                    success: false,
                    code: "AI_CREATIVE_VALIDATION_ERROR",
                    message: validatedBody,
                });
                return;
            }


            /* ---------------------------------------------------------------- */
            /* 3. Generate creative variations                                  */
            /* ---------------------------------------------------------------- */

            const result = await generateCreativeVariations(
                userId,
                validatedBody,
            );

            /* ---------------------------------------------------------------- */
            /* 4. Validate generation response                                  */
            /* ---------------------------------------------------------------- */

            const validVariations = hasValidVariations(result.variations);

            const validAssets = hasValidGeneratedAssets(
                result.generatedAssets,
            );
            const validCapabilityCopies =
                result.generatedCapabilityCopies === undefined ||
                hasValidCapabilityCopies(result.generatedCapabilityCopies);
            // The service contract explicitly returns null when this workflow
            // has no campaign-aware brand identity. Null is a valid empty state.
            const validBrandIdentity =
                result.brandIdentity === undefined ||
                result.brandIdentity === null ||
                hasValidBrandIdentity(result.brandIdentity);

            const invalidResponseParts: string[] = [];
            if (!validVariations) invalidResponseParts.push("variations");
            if (!validAssets) invalidResponseParts.push("generatedAssets");
            if (!validCapabilityCopies) invalidResponseParts.push("generatedCapabilityCopies");
            if (!validBrandIdentity) invalidResponseParts.push("brandIdentity");

            if (invalidResponseParts.length > 0) {
                throw new Error(
                    `Creative generation completed, but its response failed validation: ${invalidResponseParts.join(", ")}.`,
                );
            }

            // At least one workflow must produce a successful output.
            if (
                result.variations.length === 0 &&
                result.generatedAssets.length === 0 &&
                (result.generatedCapabilityCopies?.length ?? 0) === 0
            ) {
                throw new Error(
                    "Creative generation completed without any generated output.",
                );
            }


            /* -------------------------------------------------------------------------- */
            /* 5. Build response message                                                  */
            /* -------------------------------------------------------------------------- */

            const messageParts: string[] = [];

            // Creative variation results
            if (result.requestedCount > 0) {
                if (result.generatedCount === 0) {
                    messageParts.push(
                        `No creative variations were generated. ` +
                        `${result.failedCount} variation(s) failed.`,
                    );
                } else if (result.partialSuccess && result.failedCount > 0) {
                    messageParts.push(
                        `${result.generatedCount} of ${result.requestedCount} ` +
                        `creative variations generated. ${result.failedCount} failed.`,
                    );
                } else {
                    messageParts.push(
                        `Successfully generated ${result.generatedCount} ` +
                        `creative variation(s).`,
                    );
                }
            }

            // Capability-specific text results
            if ((result.generatedCapabilityCopies?.length ?? 0) > 0) {
                messageParts.push(
                    `Generated capability-specific ad copy for ${result.generatedCapabilityCopies!.length} campaign format(s).`,
                );
            }

            const capabilityCopyFailureCount = result.errors.filter(
                (error) => error.code === "CAPABILITY_COPY_GENERATION_FAILED",
            ).length;

            if (capabilityCopyFailureCount > 0) {
                messageParts.push(
                    `Capability-specific ad copy failed for ${capabilityCopyFailureCount} campaign format(s).`,
                );
            }

            if (result.failedMediaCount > 0) {
                messageParts.push(
                    `${result.failedMediaCount} requested video render(s) failed. Generated ad copy is preserved and can still be saved to the Asset Library.`,
                );
            }

            // Campaign asset results
            if (result.requestedAssetCount > 0) {
                if (result.failedAssetCount === 0) {
                    messageParts.push(
                        `Successfully generated all ${result.generatedAssetCount} ` +
                        `requested campaign asset(s).`,
                    );
                } else if (result.generatedAssetCount === 0) {
                    messageParts.push(
                        `No campaign assets were generated. ` +
                        `${result.failedAssetCount} asset(s) failed.`,
                    );
                } else {
                    messageParts.push(
                        `Generated ${result.generatedAssetCount} of ` +
                        `${result.requestedAssetCount} campaign assets. ` +
                        `${result.failedAssetCount} failed.`,
                    );
                }
            }

            let message = messageParts.join(" ");

            if (!message) {
                message = "Creative generation completed.";
            }

            // Check placeholders in both output collections.
            const containsPlaceholder =
                result.variations.some(
                    (variation) => variation.media?.isPlaceholder === true,
                ) ||
                result.generatedAssets.some(
                    (asset) => asset.media?.isPlaceholder === true,
                );

            if (containsPlaceholder) {
                message +=
                    " Development placeholder media is included. " +
                    "Replace it with generated media before saving or publishing.";
            }

            const containsTextOnlyVariation = result.variations.some(
                (variation) => !variation.media && !variation.url && !variation.mediaGenerationError,
            );

            if (containsTextOnlyVariation) {
                message +=
                    " Some variations contain advertising copy only, without image media.";
            }
            /* ---------------------------------------------------------------- */
            /* 6. Build API response                                            */
            /* ---------------------------------------------------------------- */

            const payload: GenerateCreativeResponse = {
                success: true,

                generationId: result.generationId,

                variations: result.variations,

                provider: result.provider,
                model: result.model,

                imageProvider: result.imageProvider,

                generatedAt: result.generatedAt,

                expiresAt: result.expiresAt,

                requestedCount: result.requestedCount,
                generatedCount: result.generatedCount,
                failedCount: result.failedCount,
                failedMediaCount: result.failedMediaCount,

                partialSuccess: result.partialSuccess,

                errors: result.errors,
                // Campaign-aware generated assets
                generatedAssets: result.generatedAssets,

                requestedAssetCount: result.requestedAssetCount,
                generatedAssetCount: result.generatedAssetCount,
                failedAssetCount: result.failedAssetCount,

                assetErrors: result.assetErrors,

                ...(result.generatedCapabilityCopies
                    ? { generatedCapabilityCopies: result.generatedCapabilityCopies }
                    : {}),
                ...(result.brandIdentity
                    ? { brandIdentity: result.brandIdentity }
                    : {}),

                message,
            };

            /* ---------------------------------------------------------------- */
            /* 7. Send success response                                         */
            /* ---------------------------------------------------------------- */

            res.status(200).json(payload);
        } catch (error) {
            const classified = classifyCreativeError(error);

            if (classified.category === "INTERNAL") {
                // Allow the existing global error handler to handle
                // unexpected application errors.
                next(error);
                return;
            }

            sendCreativeError(res, error);
        }
    },
);

/* -------------------------------------------------------------------------- */
/* Export                                                                     */
/* -------------------------------------------------------------------------- */

export default router;
