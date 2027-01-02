import type { Request, Response, NextFunction } from "express";
import { fitAdText } from "./ad-text.js";
import { isMetaExistingPostCreativeConfiguration } from "./advertising-claims.js";

type Obj = Record<string, any>;

// Sentences making promises or offers that ad review commonly rejects when unverified.
// Match the same unsupported claims rejected by advertising-claims.ts.
// Shipping, delivery and price statements are not automatically unsupported;
// they must be evaluated against supplied business evidence.
const RISKY_CLAIM = /\\b100%\\s*(?:guaranteed|safe|effective)\\b|\\b(?:guaranteed|guarantees)\\b|\\bcheapest\\b|\\b(?:risk[- ]free|cure|miracle)\\b|\\b(?:no experience needed|instant approval)\\b/i;

export function stripRiskyClaims(text: string): string {
    return (text.match(/[^.!?]+[.!?]*/g) ?? [])
        .filter((sentence) => !RISKY_CLAIM.test(sentence))
        .map((sentence) => sentence.trim())
        .join(" ");
}

export function autoFixCampaign(body: Obj): { fixes: string[]; errors: string[] } {
    const fixes: string[] = [];
    const errors: string[] = [];
    const selected: string[] = Array.isArray(body?.platforms) ? body.platforms : [];

    const fit = (value: unknown, max: number, label: string): string => {
        if (typeof value !== "string") return "";
        const next = fitAdText(value, max);
        if (next !== value) fixes.push(`${label}: "${value}" changed to "${next}"`);
        return next;
    };
    const fitList = (values: unknown, max: number, limit: number, label: string): string[] => {
        const seen = new Set<string>();
        return (Array.isArray(values) ? values : [])
            .map((value) => fit(value, max, label))
            .filter((value) => {
                const key = value.toLowerCase();
                if (!value || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .slice(0, limit);
    };
    const checkUrl = (value: unknown, label: string): string => {
        let text = typeof value === "string" ? value.trim() : "";
        if (text && !/^[a-z]+:\/\//i.test(text)) text = `https://${text}`;
        try {
            const url = new URL(text);
            if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) throw new Error();
            if (text !== value) fixes.push(`${label}: added https://`);
        } catch {
            errors.push(`${label}: enter a valid website address.`);
        }
        return text;
    };

    const google = body?.providers?.googleAds;
    if (selected.includes("googleAds") && google?.providerCampaignType === "PERFORMANCE_MAX") {
        const config: Obj = google.configuration ?? {};
        const group: Obj = config.assetGroup ?? {};
        const text: Obj = group.textAssets ?? {};

        text.headlines = fitList(text.headlines, 30, 15, "Headline");
        text.longHeadlines = fitList(text.longHeadlines, 90, 5, "Long headline");
        text.descriptions = fitList(text.descriptions, 90, 5, "Description");
        text.businessName = fit(text.businessName || body.businessName, 25, "Business name");
        group.textAssets = text;
        group.final_urls = (group.final_urls?.length ? group.final_urls : [body.websiteUrl])
            .map((url: unknown) => checkUrl(url, "Landing page URL"));
        group.youtubeVideoIds = (group.youtubeVideoIds ?? []).filter((id: unknown) => {
            const valid = typeof id === "string" && /^[\w-]{11}$/.test(id);
            if (!valid) fixes.push(`Removed invalid YouTube video ID "${String(id)}"`);
            return valid;
        });

        if (text.headlines.length < 3) errors.push("Add at least 3 different headlines.");
        if (!text.longHeadlines.length) errors.push("Add at least 1 long headline.");
        if (text.descriptions.length < 2) errors.push("Add at least 2 descriptions.");
        else if (!text.descriptions.some((d: string) => d.length <= 60)) {
            errors.push("Add one complete description of 60 characters or fewer.");
        }
        if (!text.businessName) errors.push("Add the business name.");

        const criteria: Obj = config.campaign?.campaignCriteria ?? {};
        if (![criteria.locationResourceNames, criteria.locationTargets, criteria.proximities].some((l) => l?.length)) {
            errors.push("Select at least one target location for Google Ads.");
        }
    }

    if (selected.includes("googleAds") && google?.providerCampaignType === "SEARCH") {
        const config: Obj = google.configuration ?? {};
        const ad: Obj = config.ad ?? {};
        ad.headlines = fitList(ad.headlines, 30, 15, "Headline");
        ad.descriptions = fitList(ad.descriptions, 90, 4, "Description");
        ad.finalUrl = checkUrl(ad.finalUrl || body.websiteUrl, "Landing page URL");
        config.ad = ad;

        if (ad.headlines.length < 3) errors.push("Add at least 3 different headlines.");
        if (ad.descriptions.length < 2) errors.push("Add at least 2 descriptions.");
        if (!config.keywords?.positive?.length) errors.push("Add at least 1 keyword.");
        if (!config.locations?.length && !config.proximities?.length) {
            errors.push("Select at least one target location for Google Ads.");
        }
    }

    const meta = body?.providers?.metaAds;
    if (selected.includes("metaAds") && meta) {
        const draft: Obj | undefined = meta.configuration?.creative
            ?? meta.configuration?.ad?.creativeDraft;
        if (draft) {
            const hasExistingPost = isMetaExistingPostCreativeConfiguration(meta.configuration);

            // Existing Page-post mode sends object_story_id to Meta. Its published
            // text is authoritative and must remain unchanged; claim cleanup applies
            // only to newly authored ad creatives.
            if (!hasExistingPost) {
                for (const key of ["primaryText", "headline", "description"]) {
                    if (typeof draft[key] !== "string") continue;
                    const original = draft[key].trim().replace(/[ \t]+/g, " ");
                    const safe = stripRiskyClaims(original);
                    if (safe !== original) fixes.push(`Meta ${key}: removed claim from "${original}"`);
                    draft[key] = safe;
                    if (!safe && key !== "description") errors.push(`Rewrite the Meta ${key} without offers or guarantees.`);
                }
            }
            const destinationType = String(
                draft.destinationType || draft.destination?.type || "",
            ).trim().toUpperCase();
            const rawMetaUrl = draft.destinationUrl || draft.destination?.url || body.websiteUrl;
            const requiresWebsiteUrl =
                !hasExistingPost &&
                !["INSTANT_FORM", "MESSAGING", "APP"].includes(destinationType) &&
                Boolean(rawMetaUrl || destinationType === "WEBSITE");
            if (requiresWebsiteUrl) {
                const url = checkUrl(rawMetaUrl, "Meta destination URL");
                draft.destinationUrl = url;
                if (draft.destination) draft.destination.url = url;
            }
        }
    }

    return { fixes, errors };
}

/** Express middleware: fixes what is safe to fix and stops before any provider call otherwise. */
export function campaignAutoFix(req: Request, res: Response, next: NextFunction): void {
    const { fixes, errors } = autoFixCampaign(req.body);
    if (errors.length) {
        res.status(422).json({ success: false, message: errors.join(" "), errors, autoFixes: fixes });
        return;
    }
    const json = res.json.bind(res);
    res.json = (payload: any) => json(fixes.length ? { ...payload, autoFixes: fixes } : payload);
    next();
}
