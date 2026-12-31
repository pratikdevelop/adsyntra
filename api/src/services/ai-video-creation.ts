/** LEGACY VIDEO PROVIDERS
 *
 * Gemini and NVIDIA Cosmos integrations are retained for possible future
 * reactivation. AI Creative Studio no longer imports or calls this module;
 * its active VIDEO path uses the free browser-based motion-video builder.
 */
import { GoogleGenAI } from "@google/genai";
import { assertAiTaskInputCompliant } from "../ai/ai-data-governance.js";
import type { GeneratedMedia } from "../types/ai-creative.types.js";

const GEMINI_VIDEO_MODEL = "gemini-omni-1.2-flash";
const NVIDIA_COSMOS_VIDEO_MODEL = "nvidia/cosmos3-nano";
const VIDEO_DURATION_SECONDS = 6;
const NVIDIA_VIDEO_FPS = 24;
const NVIDIA_VIDEO_FRAMES = 145; // approximately 6 seconds at 24 fps
const MAX_VIDEO_BYTES = 24 * 1024 * 1024;
const MAX_VIDEO_RESPONSE_CHARS = Math.ceil(MAX_VIDEO_BYTES * 4 / 3) + 64_000;
const NVIDIA_COSMOS_ENDPOINT = "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano";
const PROVIDER_TIMEOUT_MS = 180_000;

type VideoContent = {
  data?: string;
  mime_type?: string;
  mimeType?: string;
};

type VideoInteraction = {
  output_video?: VideoContent | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string } & VideoContent>;
  }>;
  errors?: Array<{ message?: string }>;
};

type ProviderError = Error & {
  statusCode?: number;
  code?: string;
  provider?: string;
};

function providerError(
  message: string,
  provider: string,
  code: string,
  statusCode: number,
): ProviderError {
  const error = new Error(message) as ProviderError;
  error.statusCode = statusCode;
  error.code = code;
  error.provider = provider;
  return error;
}

function configuredProvider(): "gemini" | "nvidia-cosmos-dev" {
  const provider = (process.env.AI_VIDEO_PROVIDER || "gemini").trim().toLowerCase();
  if (provider === "gemini" || provider === "nvidia-cosmos-dev") {
    return provider;
  }
  throw providerError(
    "Unsupported AI_VIDEO_PROVIDER. Choose gemini or nvidia-cosmos-dev.",
    provider || "unknown",
    "AI_VIDEO_PROVIDER_CONFIGURATION_ERROR",
    503,
  );
}

export function getConfiguredVideoProviderName(): string {
  const provider = (process.env.AI_VIDEO_PROVIDER || "gemini").trim().toLowerCase();
  if (provider === "nvidia-cosmos-dev") return NVIDIA_COSMOS_VIDEO_MODEL;
  if (provider === "gemini") return GEMINI_VIDEO_MODEL;
  // This helper is used while handling provider failures. It must never throw
  // and replace the original video error or cause already-generated copy to fail.
  return `unknown video provider (${provider.slice(0, 40) || "empty"})`;
}

function dimensionsFor(aspectRatio: "16:9" | "9:16", provider: "gemini" | "nvidia-cosmos-dev") {
  if (provider === "nvidia-cosmos-dev") {
    return aspectRatio === "9:16"
      ? { width: 480, height: 832 }
      : { width: 832, height: 480 };
  }
  return aspectRatio === "9:16"
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

function getVideoOutput(interaction: VideoInteraction): VideoContent | null {
  if (interaction.output_video?.data) return interaction.output_video;

  for (const step of interaction.steps ?? []) {
    for (const item of step.content ?? []) {
      if (item.type === "video" && item.data) return item;
    }
  }
  return null;
}

function videoMedia(
  base64Video: string,
  aspectRatio: "16:9" | "9:16",
  provider: "gemini" | "nvidia-cosmos-dev",
): GeneratedMedia {
  if (
    !base64Video ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Video) ||
    base64Video.length % 4 !== 0
  ) {
    throw providerError(
      "The video provider returned an invalid base64 video payload.",
      provider === "nvidia-cosmos-dev" ? NVIDIA_COSMOS_VIDEO_MODEL : GEMINI_VIDEO_MODEL,
      "AI_VIDEO_INVALID_RESPONSE",
      502,
    );
  }

  const buffer = Buffer.from(base64Video, "base64");
  if (!buffer.length || buffer.length > MAX_VIDEO_BYTES) {
    throw providerError(
      "The generated video is empty or exceeds the 24 MB preview limit.",
      provider === "nvidia-cosmos-dev" ? NVIDIA_COSMOS_VIDEO_MODEL : GEMINI_VIDEO_MODEL,
      "AI_VIDEO_INVALID_RESPONSE",
      502,
    );
  }

  const dimensions = dimensionsFor(aspectRatio, provider);
  return {
    type: "VIDEO",
    url: `data:video/mp4;base64,${buffer.toString("base64")}`,
    mimeType: "video/mp4",
    ...dimensions,
    aspectRatio,
    provider: provider === "nvidia-cosmos-dev" ? NVIDIA_COSMOS_VIDEO_MODEL : GEMINI_VIDEO_MODEL,
    fileSizeBytes: buffer.length,
    durationSeconds: provider === "nvidia-cosmos-dev"
      ? Number((NVIDIA_VIDEO_FRAMES / NVIDIA_VIDEO_FPS).toFixed(2))
      : VIDEO_DURATION_SECONDS,
    isPlaceholder: false,
  };
}

async function generateWithGemini(
  prompt: string,
  aspectRatio: "16:9" | "9:16",
): Promise<GeneratedMedia> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw providerError(
      "Gemini video generation is not configured. Add GEMINI_API_KEY or select the development-only NVIDIA Cosmos provider.",
      GEMINI_VIDEO_MODEL,
      "AI_VIDEO_PROVIDER_UNAVAILABLE",
      503,
    );
  }

  const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  const result = await ai.interactions.create({
    model: GEMINI_VIDEO_MODEL,
    input: prompt,
    generation_config: {
      video_config: { task: "text_to_video" },
    },
    response_format: {
      type: "video",
      aspect_ratio: aspectRatio,
      duration: `${VIDEO_DURATION_SECONDS}s`,
      resolution: "720p",
    },
    store: false,
  }) as unknown as VideoInteraction;

  const output = getVideoOutput(result);
  if (!output?.data) {
    const providerMessage = result.errors
      ?.map((item) => item.message?.trim())
      .filter(Boolean)
      .join("; ");
    throw new Error(
      providerMessage
        ? `Gemini did not return a video: ${providerMessage.slice(0, 400)}`
        : "Gemini completed without returning a video file. Please retry.",
    );
  }

  const mimeType = output.mime_type || output.mimeType || "video/mp4";
  if (mimeType !== "video/mp4") {
    throw new Error(`Gemini returned an unsupported video format (${mimeType}).`);
  }
  return videoMedia(output.data, aspectRatio, "gemini");
}

async function generateWithNvidiaCosmos(
  prompt: string,
  aspectRatio: "16:9" | "9:16",
): Promise<GeneratedMedia> {
  const apiKey = process.env.NVIDIA_COSMOS_API_KEY?.trim();
  if (!apiKey) {
    throw providerError(
      "NVIDIA Cosmos is not configured. Add NVIDIA_COSMOS_API_KEY to the development API environment.",
      NVIDIA_COSMOS_VIDEO_MODEL,
      "AI_VIDEO_PROVIDER_UNAVAILABLE",
      503,
    );
  }

  const isProduction =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";
  if (isProduction) {
    throw providerError(
      "NVIDIA Cosmos is a preview/trial provider and is blocked in production. Select a production-approved video provider.",
      NVIDIA_COSMOS_VIDEO_MODEL,
      "AI_VIDEO_PROVIDER_PRODUCTION_BLOCKED",
      503,
    );
  }

  const payload = {
    model_mode: "text2video",
    prompt,
    resolution: aspectRatio === "9:16" ? "480_9_16" : "480_16_9",
    num_frames: NVIDIA_VIDEO_FRAMES,
    num_inference_steps: 35,
    fps: NVIDIA_VIDEO_FPS,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const response = await fetch(NVIDIA_COSMOS_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_VIDEO_RESPONSE_CHARS) {
      throw providerError(
        "NVIDIA Cosmos returned a video larger than the 24 MB preview limit.",
        NVIDIA_COSMOS_VIDEO_MODEL,
        "AI_VIDEO_OUTPUT_TOO_LARGE",
        502,
      );
    }

    const responseText = await response.text();
    if (responseText.length > MAX_VIDEO_RESPONSE_CHARS) {
      throw providerError(
        "NVIDIA Cosmos returned a video larger than the 24 MB preview limit.",
        NVIDIA_COSMOS_VIDEO_MODEL,
        "AI_VIDEO_OUTPUT_TOO_LARGE",
        502,
      );
    }

    const contentType = response.headers.get("content-type") || "unknown";
    let result: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(responseText) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        result = parsed as Record<string, unknown>;
      }
    } catch {
      // Some unavailable hosted routes return plain-text or HTML gateway pages.
      // Preserve the transport details so the UI can distinguish 404/403/5xx
      // from a malformed successful model response.
    }

    if (!response.ok) {
      const errorObject = result?.error && typeof result.error === "object"
        ? result.error as Record<string, unknown>
        : undefined;
      const providerMessage = typeof errorObject?.message === "string"
        ? errorObject.message
        : typeof result?.message === "string"
          ? result.message
          : responseText
            .replace(/<[^>]*>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 240);
      const rateLimited = response.status === 429;
      throw providerError(
        `NVIDIA Cosmos returned HTTP ${response.status} (${contentType}). ${providerMessage || "The provider returned an empty error response."}`,
        NVIDIA_COSMOS_VIDEO_MODEL,
        rateLimited ? "AI_VIDEO_PROVIDER_RATE_LIMITED" : "AI_VIDEO_PROVIDER_FAILED",
        response.status,
      );
    }

    if (!result) {
      const responsePreview = responseText
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 240);
      throw providerError(
        `NVIDIA Cosmos returned HTTP ${response.status} with content-type ${contentType}, not JSON. ${responsePreview || "The provider response was empty."}`,
        NVIDIA_COSMOS_VIDEO_MODEL,
        "AI_VIDEO_INVALID_RESPONSE",
        502,
      );
    }

    if (typeof result.b64_video !== "string" || !result.b64_video) {
      throw providerError(
        "NVIDIA Cosmos completed without returning an MP4 video.",
        NVIDIA_COSMOS_VIDEO_MODEL,
        "AI_VIDEO_INVALID_RESPONSE",
        502,
      );
    }
    return videoMedia(result.b64_video, aspectRatio, "nvidia-cosmos-dev");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && "provider" in error) {
      throw error;
    }
    if (error instanceof Error && error.name === "AbortError") {
      throw providerError(
        "NVIDIA Cosmos timed out. The provider may still be processing the request; check its status before retrying.",
        NVIDIA_COSMOS_VIDEO_MODEL,
        "AI_VIDEO_PROVIDER_TIMEOUT",
        504,
      );
    }
    throw providerError(
      error instanceof Error ? `NVIDIA Cosmos request failed: ${error.message.slice(0, 300)}` : "NVIDIA Cosmos request failed.",
      NVIDIA_COSMOS_VIDEO_MODEL,
      "AI_VIDEO_PROVIDER_FAILED",
      502,
    );
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Generates real MP4 media. NVIDIA Cosmos is explicitly limited to local /
 * development testing; its preview API must not be used for production work.
 * No static image or fake video is returned when a provider fails.
 */
export async function generateAiVideo(input: {
  prompt: string;
  aspectRatio: "16:9" | "9:16";
}): Promise<GeneratedMedia> {
  const provider = configuredProvider();
  const providerName = provider === "nvidia-cosmos-dev"
    ? NVIDIA_COSMOS_VIDEO_MODEL
    : GEMINI_VIDEO_MODEL;
  const prompt = input.prompt.trim();

  if (prompt.length < 8 || prompt.length > 6000) {
    throw providerError(
      "The video prompt must contain between 8 and 6,000 characters.",
      providerName,
      "AI_VIDEO_VALIDATION_ERROR",
      400,
    );
  }

  if (provider === "nvidia-cosmos-dev" && (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  )) {
    throw providerError(
      "NVIDIA Cosmos is a preview/trial provider and is blocked in production. Select a production-approved video provider.",
      NVIDIA_COSMOS_VIDEO_MODEL,
      "AI_VIDEO_PROVIDER_PRODUCTION_BLOCKED",
      503,
    );
  }

  assertAiTaskInputCompliant("ai-creative.video", {
    prompt,
    model: providerName,
    aspectRatio: input.aspectRatio,
    durationSeconds: VIDEO_DURATION_SECONDS,
  });

  try {
    return provider === "nvidia-cosmos-dev"
      ? await generateWithNvidiaCosmos(prompt, input.aspectRatio)
      : await generateWithGemini(prompt, input.aspectRatio);
  } catch (error) {
    const candidate = error as ProviderError;
    const message = error instanceof Error ? error.message : "Unknown video provider error.";
    if (candidate?.provider && candidate?.code && candidate?.statusCode) {
      console.error("[AI Creative] Video generation provider failed:", {
        provider: candidate.provider,
        code: candidate.code,
        statusCode: candidate.statusCode,
        message: message.slice(0, 500),
      });
      throw error;
    }

    const rateLimited = /429|rate.?limit|quota/i.test(message);
    console.error("[AI Creative] Video generation provider failed:", {
      provider: providerName,
      message: message.slice(0, 500),
    });
    throw providerError(
      `${providerName} video generation failed: ${message.slice(0, 350)}`,
      providerName,
      rateLimited ? "AI_VIDEO_PROVIDER_RATE_LIMITED" : "AI_VIDEO_PROVIDER_FAILED",
      rateLimited ? 429 : 502,
    );
  }
}
