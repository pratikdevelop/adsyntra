import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import AdAccountModel from "../models/ad-account.model.js";
import { getMetaAdsCreationContext } from "../metaadsAPI/services/campaign-creation.js";
import { mapProviderHttpStatus } from "../utils/provider-http-status.js";

/**
 * POST /api/conversions/meta/pixels
 *
 * Creates a Meta Pixel (Dataset) on the user's currently selected, active Meta ad
 * account using `POST /act_{id}/adspixels`, whose only input is `name`.
 *
 * Rules enforced here:
 *  - The user must explicitly confirm (`confirm: true`). Creating a Pixel cannot be undone.
 *  - Meta allows one Pixel per ad account, so an account that already has one is
 *    rejected before any write is attempted.
 *  - The Pixel ID returned to the browser comes from Meta's response, never from the client.
 *  - Raw Meta payloads are never forwarded; the user gets an AdSyntra-written message.
 */
const router = Router();

const PIXEL_NAME_MAX_LENGTH = 100;

class MetaPixelCreateError extends Error {
  constructor(message: string, public statusCode = 400) {
    super(message);
    this.name = "MetaPixelCreateError";
  }
}

/** Validates and normalises a Pixel name. Throws MetaPixelCreateError when unusable. */
export function validateMetaPixelName(value: unknown): string {
  if (typeof value !== "string") {
    throw new MetaPixelCreateError("A Pixel name is required.");
  }
  const name = value.trim();
  if (!name) {
    throw new MetaPixelCreateError("A Pixel name is required.");
  }
  if (name.length > PIXEL_NAME_MAX_LENGTH) {
    throw new MetaPixelCreateError(`The Pixel name must be at most ${PIXEL_NAME_MAX_LENGTH} characters.`);
  }
  if (/[\u0000-\u001f\u007f]/.test(name)) {
    throw new MetaPixelCreateError("The Pixel name cannot contain control characters.");
  }
  return name;
}

/**
 * Turns a Meta error code into an AdSyntra-written message.
 * 6200 / 6202: the ad account already has a Pixel. 200 / 10: missing permission.
 * 190: the Meta access token is no longer valid.
 */
export function describeMetaPixelCreateFailure(
  code: number | null,
): { statusCode: number; message: string } | null {
  if (code === 6200 || code === 6202) {
    return {
      statusCode: 409,
      message: "This Meta ad account already has a Pixel. Meta allows one Pixel per ad account, so use the existing one.",
    };
  }
  if (code === 200 || code === 10) {
    return {
      statusCode: 403,
      message: "Your Meta user is not allowed to create a Pixel on this ad account. You need a role that can manage ads for it.",
    };
  }
  if (code === 190) {
    return {
      statusCode: 403,
      message: "Your Meta connection has expired. Reconnect Meta Ads and try again.",
    };
  }
  return null;
}

function readMetaErrorCode(payload: Record<string, unknown>): number | null {
  const error = payload.error;
  if (!error || typeof error !== "object") return null;
  const code = Number((error as Record<string, unknown>).code);
  return Number.isFinite(code) ? code : null;
}

async function callMeta(
  url: URL,
  init: { method: "GET" | "POST"; accessToken: string; body?: URLSearchParams },
): Promise<Record<string, unknown>> {
  let response: globalThis.Response;
  try {
    response = await fetch(url, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${init.accessToken}`,
        ...(init.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: init.body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new MetaPixelCreateError("Unable to reach Meta right now. Please try again.", 502);
  }

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || payload.error) {
    const known = describeMetaPixelCreateFailure(readMetaErrorCode(payload));
    if (known) throw new MetaPixelCreateError(known.message, known.statusCode);
    throw new MetaPixelCreateError(
      "Meta could not complete this request. Please try again.",
      mapProviderHttpStatus(response.ok ? 502 : response.status),
    );
  }
  return payload;
}

function sendError(res: Response, error: unknown) {
  if (error instanceof MetaPixelCreateError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  console.error("Meta Pixel creation failed.", {
    errorName: error instanceof Error ? error.name : typeof error,
  });
  return res.status(500).json({ success: false, message: "Meta Pixel creation failed." });
}

router.post("/", async (req: Request, res: Response) => {
  const userId = getAuth(req)?.userId;
  if (!userId) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    if (req.body?.confirm !== true) {
      throw new MetaPixelCreateError("Explicit confirmation is required to create a Meta Pixel.");
    }
    const name = validateMetaPixelName(req.body?.name);

    const account = await AdAccountModel.findOne({
      userId,
      provider: "metaAds",
      isSelected: true,
      status: "active",
    })
      .select("externalAccountId")
      .lean()
      .exec();
    if (!account?.externalAccountId) {
      throw new MetaPixelCreateError("Select an active Meta Ads account first.", 404);
    }

    const context = await getMetaAdsCreationContext(userId, account.externalAccountId);
    const base = `https://graph.facebook.com/${context.apiVersion}/${context.adAccountId}/adspixels`;

    // One Pixel per ad account: check first so we never attempt a doomed write.
    const existingUrl = new URL(base);
    existingUrl.searchParams.set("fields", "id,name");
    existingUrl.searchParams.set("limit", "1");
    const existing = await callMeta(existingUrl, { method: "GET", accessToken: context.accessToken });
    if (Array.isArray(existing.data) && existing.data.length > 0) {
      const known = describeMetaPixelCreateFailure(6200);
      throw new MetaPixelCreateError(known!.message, known!.statusCode);
    }

    const created = await callMeta(new URL(base), {
      method: "POST",
      accessToken: context.accessToken,
      body: new URLSearchParams({ name }),
    });

    const pixelId = String(created.id ?? "");
    if (!/^\d+$/.test(pixelId)) {
      throw new MetaPixelCreateError("Meta did not return a Pixel ID. Check the ad account in Meta Events Manager.", 502);
    }

    return res.status(201).json({ success: true, pixel: { id: pixelId, name } });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
