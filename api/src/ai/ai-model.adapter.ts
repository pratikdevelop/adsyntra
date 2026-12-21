import axios from "axios";
import {
  GROQ_BASE_URL,
  GROQ_TEXT_MODEL,
} from "../types/ai-creative.types.js";

/**
 * Single entry point for every text/JSON model call made by campaign-creation
 * features. Provider details (URL, key, model, JSON mode, timeout handling)
 * live here so individual services only describe prompts and validation.
 */

export type AiModelFailureCode =
  | "NOT_CONFIGURED"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "EMPTY"
  | "INVALID_JSON";

export class AiModelError extends Error {
  readonly code: AiModelFailureCode;

  constructor(code: AiModelFailureCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AiModelError";
    this.code = code;
  }
}

export interface AiJsonRequest {
  system: string;
  /** Strings are sent as-is; objects are JSON-stringified. */
  user: string | Record<string, unknown>;
  maxTokens: number;
  timeoutMs: number;
  temperature?: number;
}

export type AiModelTransport = (request: {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  timeoutMs: number;
  temperature: number;
}) => Promise<unknown>;

let transportOverride: AiModelTransport | null = null;

/** Test seam only. Pass null to restore the real provider transport. */
export function setAiModelTransportForTests(transport: AiModelTransport | null): void {
  transportOverride = transport;
}

export function getAiTextModel(): string {
  return process.env.AI_TEXT_MODEL?.trim() || GROQ_TEXT_MODEL;
}

export function isAiModelConfigured(): boolean {
  return Boolean(transportOverride) || Boolean(process.env.GROQ_API_KEY?.trim());
}

export function isAiModelTimeout(error: unknown): boolean {
  if (error instanceof AiModelError) return error.code === "TIMEOUT";
  return Boolean(
    error
    && typeof error === "object"
    && "code" in error
    && ((error as { code?: unknown }).code === "ECONNABORTED"
      || (error as { code?: unknown }).code === "ETIMEDOUT"),
  );
}

async function groqTransport(request: Parameters<AiModelTransport>[0]): Promise<unknown> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new AiModelError("NOT_CONFIGURED", "AI provider API key is not configured.");
  }
  const response = await axios.post(
    `${GROQ_BASE_URL}/chat/completions`,
    {
      model: request.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      response_format: { type: "json_object" },
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      timeout: request.timeoutMs,
    },
  );
  return response.data?.choices?.[0]?.message?.content;
}

/** Returns the model's raw JSON text. Callers still validate every field. */
export async function generateJsonText(request: AiJsonRequest): Promise<string> {
  if (!isAiModelConfigured()) {
    throw new AiModelError("NOT_CONFIGURED", "AI provider API key is not configured.");
  }

  const transport = transportOverride ?? groqTransport;
  let content: unknown;
  try {
    content = await transport({
      model: getAiTextModel(),
      system: request.system,
      user: typeof request.user === "string" ? request.user : JSON.stringify(request.user),
      maxTokens: request.maxTokens,
      timeoutMs: request.timeoutMs,
      temperature: request.temperature ?? 0,
    });
  } catch (error) {
    if (error instanceof AiModelError) throw error;
    if (isAiModelTimeout(error)) {
      throw new AiModelError("TIMEOUT", "The AI provider took too long to respond.", { cause: error });
    }
    throw new AiModelError("PROVIDER_ERROR", "The AI provider request failed.", { cause: error });
  }

  if (typeof content !== "string" || !content.trim()) {
    throw new AiModelError("EMPTY", "The AI provider returned an empty response.");
  }
  return content;
}

/** Returns parsed JSON. Parsing success does not mean the content is valid. */
export async function generateJson(request: AiJsonRequest): Promise<unknown> {
  const raw = await generateJsonText(request);
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new AiModelError("INVALID_JSON", "The AI provider returned invalid JSON.", { cause: error });
  }
}
