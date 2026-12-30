import { GoogleGenAI } from "@google/genai";
import { assertAiTaskInputCompliant } from "../ai/ai-data-governance.js";
import type { CreativeAspectRatio, GeneratedMedia } from "../types/ai-creative.types.js";

const VIDEO_MODEL = "gemini-omni-1.2-flash";
const VIDEO_DURATION_SECONDS = 6;
const MAX_VIDEO_BYTES = 24 * 1024 * 1024;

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

function dimensionsFor(aspectRatio: "16:9" | "9:16") {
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

/**
 * Generates a real MP4 video using Gemini's Interactions API.
 * No placeholder or image fallback is returned when the provider is unavailable.
 */
export async function generateAiVideo(input: {
  prompt: string;
  aspectRatio: "16:9" | "9:16";
}): Promise<GeneratedMedia> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const error = new Error("AI video generation is not configured. Add GEMINI_API_KEY to the API environment.");
    Object.assign(error, { statusCode: 503, code: "AI_VIDEO_PROVIDER_UNAVAILABLE" });
    throw error;
  }

  const prompt = input.prompt.trim();
  if (prompt.length < 8 || prompt.length > 6000) {
    throw new Error("The video prompt must contain between 8 and 6,000 characters.");
  }

  assertAiTaskInputCompliant("ai-creative.video", {
    prompt,
    model: VIDEO_MODEL,
    aspectRatio: input.aspectRatio,
    durationSeconds: VIDEO_DURATION_SECONDS,
  });

  try {
    // Gemini Omni video interactions are available on the v1beta API surface.
    const ai = new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
    const result = await ai.interactions.create({
      model: VIDEO_MODEL,
      input: prompt,
      generation_config: {
        video_config: { task: "text_to_video" },
      },
      response_format: {
        type: "video",
        aspect_ratio: input.aspectRatio,
        duration: `${VIDEO_DURATION_SECONDS}s`,
        resolution: "720p",
      },
      store: false,
    } as never) as unknown as VideoInteraction;

    const output = getVideoOutput(result);
    if (!output?.data) {
      const providerMessage = result.errors
        ?.map((item) => item.message?.trim())
        .filter(Boolean)
        .join("; ");
      throw new Error(
        providerMessage
          ? `The video provider did not return a video: ${providerMessage.slice(0, 400)}`
          : "The video provider completed without returning a video file. Please retry.",
      );
    }

    const mimeType = output.mime_type || output.mimeType || "video/mp4";
    if (mimeType !== "video/mp4") {
      throw new Error(`The video provider returned an unsupported format (${mimeType}).`);
    }

    const buffer = Buffer.from(output.data, "base64");
    if (!buffer.length || buffer.length > MAX_VIDEO_BYTES) {
      throw new Error("The generated video is empty or exceeds the 24 MB preview limit.");
    }

    const { width, height } = dimensionsFor(input.aspectRatio);
    return {
      type: "VIDEO",
      url: `data:video/mp4;base64,${buffer.toString("base64")}`,
      mimeType: "video/mp4",
      width,
      height,
      aspectRatio: input.aspectRatio,
      provider: VIDEO_MODEL,
      fileSizeBytes: buffer.length,
      durationSeconds: VIDEO_DURATION_SECONDS,
      isPlaceholder: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown video provider error.";
    if (/AI video generation is not configured|video prompt must/i.test(message)) {
      throw error;
    }
    console.error("[AI Creative] Video generation provider failed:", {
      provider: VIDEO_MODEL,
      message: message.slice(0, 500),
    });
    const providerError = new Error(
      "AI video generation failed. Please check the Gemini API key and quota, then retry.",
    );
    Object.assign(providerError, { statusCode: 502, code: "AI_VIDEO_PROVIDER_FAILED" });
    throw providerError;
  }
}
