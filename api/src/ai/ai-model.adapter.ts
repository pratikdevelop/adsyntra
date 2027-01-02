import { createHash, randomUUID } from "node:crypto";
import axios from "axios";
import {
  GROQ_BASE_URL,
  GROQ_TEXT_MODEL,
} from "../types/ai-creative.types.js";
import {
  AiModelBusyError,
  getAiModelConcurrencyGate,
} from "./ai-model-concurrency.js";
import { getGroqRateLimitError } from "../services/groq-rate-limit.js";

export type AiModelFailureCode =
  | "NOT_CONFIGURED"
  | "TIMEOUT"
  | "PROVIDER_ERROR"
  | "EMPTY"
  | "INVALID_JSON"
  | "RATE_LIMITED"
  | "OUTPUT_LIMIT"
  | "BUSY";

export interface AiModelUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface AiModelErrorOptions {
  cause?: unknown;
  statusCode?: number;
  retryAfterSeconds?: number;
  finishReason?: string | null;
  usage?: AiModelUsage;
  providerStatus?: number;
  providerMessage?: string;
}

export class AiModelError extends Error {
  readonly code: AiModelFailureCode;
  readonly statusCode: number;
  readonly retryAfterSeconds?: number;
  readonly finishReason?: string | null;
  readonly usage?: AiModelUsage;
  readonly providerStatus?: number;
  readonly providerMessage?: string;

  constructor(
    code: AiModelFailureCode,
    message: string,
    options: AiModelErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AiModelError";
    this.code = code;
    this.statusCode = options.statusCode ?? (
      code === "NOT_CONFIGURED" || code === "BUSY" ? 503 :
        code === "TIMEOUT" ? 504 :
          code === "RATE_LIMITED" ? 429 : 502
    );
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.finishReason = options.finishReason;
    this.usage = options.usage;
    this.providerStatus = options.providerStatus;
    this.providerMessage = options.providerMessage;
  }
}

export type AiModelResponseFormat =
  | { type: "json_object" }
  | {
      type: "json_schema";
      json_schema: {
        name: string;
        strict: boolean;
        schema: Record<string, unknown>;
      };
    };

export interface AiModelReasoningOptions {
  effort?: string;
  format?: string;
  include?: boolean;
}

export interface AiModelTransportRequest {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  maxTokenField: "max_tokens" | "max_completion_tokens";
  timeoutMs: number;
  temperature?: number;
  responseFormat: AiModelResponseFormat;
  reasoning?: AiModelReasoningOptions;
}

export type AiModelTransport = (
  request: AiModelTransportRequest,
) => Promise<unknown>;

export interface AiModelRequest {
  system: string;
  /** Strings are sent as-is; objects are JSON-stringified. */
  user: string | Record<string, unknown>;
  maxTokens: number;
  timeoutMs: number;
  temperature?: number;
  responseFormat?: AiModelResponseFormat;
  reasoning?: AiModelReasoningOptions;
  maxTokenField?: "max_tokens" | "max_completion_tokens";
  feature?: string;
  userId?: string;
  requestId?: string;
  taskId?: string;
  promptId?: string;
  promptVersion?: string;
}

/** Request shape accepted by generateJson(); kept as a named export for callers that inject it. */
export type AiJsonRequest = AiModelRequest;

export interface AiModelCompletion {
  content: string;
  finishReason: string | null;
  usage: AiModelUsage;
  retryAfterSeconds?: number;
  model: string;
  requestId: string;
}

let transportOverride: AiModelTransport | null = null;

/** Test seam only. Pass null to restore the real provider transport. */
export function setAiModelTransportForTests(transport: AiModelTransport | null): void {
  transportOverride = transport;
}

export function getAiTextModel(): string {
  return process.env.AI_TEXT_MODEL?.trim() || GROQ_TEXT_MODEL;
}

export function isAiModelConfigured(): boolean {
  return Boolean(transportOverride) || getGroqApiKeys().length > 0;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && !Buffer.isBuffer(value);
}

function parseErrorPayload(raw: unknown): { data: Record<string, unknown>; text: string } {
  if (isRecord(raw)) {
    return { data: raw, text: "" };
  }
  const text = Buffer.isBuffer(raw)
    ? raw.toString("utf8").slice(0, 2_000)
    : typeof raw === "string"
      ? raw.slice(0, 2_000)
      : "";
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isRecord(parsed)) {
        return { data: parsed, text };
      }
    } catch {
      // Fall back to plain-text inspection below.
    }
  }
  return { data: {}, text };
}

/** Splits comma-, semicolon-, or newline-separated API keys, trims quotes/whitespace, and deduplicates. */
export function parseApiKeys(value: string | undefined): string[] {
  if (!value) return [];
  return [...new Set(
    value
      .split(/[,;\r\n]+/)
      .map((key) => key.trim().replace(/^["']+|["']+$/g, "").trim())
      .filter(Boolean),
  )];
}

/** Collects deduplicated API keys from the given environment variable names in priority order. */
export function getEnvApiKeys(envVarNames: readonly string[]): string[] {
  const keys: string[] = [];
  for (const name of envVarNames) {
    keys.push(...parseApiKeys(process.env[name]));
  }
  return [...new Set(keys)];
}

export function parseGroqApiKeys(value: string | undefined): string[] {
  return parseApiKeys(value);
}

export function getGroqApiKeys(): string[] {
  return getEnvApiKeys(["GROQ_API_KEYS", "GROQ_API_KEY"]);
}

const FALLBACK_ELIGIBLE_ERROR_CODES = new Set([
  "insufficient_quota",
  "billing_hard_limit_reached",
  "credits_exhausted",
  "rate_limit_exceeded",
  "tokens_per_day",
  "requests_per_day",
  "tokens_per_minute",
  "requests_per_minute",
  "daily_limit_exceeded",
  "account_deactivated",
  "organization_restricted",
  "invalid_api_key",
]);

const FALLBACK_ELIGIBLE_STATUS_LIMIT_MESSAGE_PATTERN =
  /(?:tokens? per (?:minute|day)|\btpm\b|\btpd\b|requests? per (?:minute|day)|\brpm\b|\brpd\b|rate.?limit|too many requests|quota|credit balance|insufficient credits|insufficient balance|billing (?:hard )?limit|spend limit|usage limit|account limit|daily limit|limit (?:reached|exceeded)|exceeded your)/i;

const FALLBACK_ELIGIBLE_GENERAL_MESSAGE_PATTERN =
  /(?:insufficient_quota|rate_limit_exceeded|rate.?limit|too many requests|tokens? per (?:minute|day)|requests? per (?:minute|day)|billing (?:hard )?limit|spend limit|usage limit|account limit|daily limit|credits? (?:are )?(?:exhausted|depleted)|insufficient credits|insufficient balance|payment required|invalid api key|account (?:deactivated|suspended|restricted)|organization (?:restricted|suspended))/i;

/** Returns true when a provider error indicates key-level quota, billing, auth, or rate-limit exhaustion. */
export function isApiKeyFallbackEligible(error: unknown): boolean {
  const outer = isRecord(error) ? error : {};
  const response = isRecord(outer.response) ? outer.response : {};
  const { data, text: rawDataText } = parseErrorPayload(response.data);
  const nested = isRecord(data.error) ? data.error : {};
  const status = typeof response.status === "number"
    ? response.status
    : typeof outer.status === "number"
      ? outer.status
      : typeof outer.statusCode === "number"
        ? outer.statusCode
        : typeof outer.providerStatus === "number"
          ? outer.providerStatus
          : undefined;
  const code = String(nested.code ?? nested.type ?? data.code ?? data.type ?? outer.code ?? "").toLowerCase();
  const message = [nested.message, data.message, outer.providerMessage, outer.message, rawDataText]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ");

  if (FALLBACK_ELIGIBLE_ERROR_CODES.has(code)) return true;
  if ([401, 402, 403, 429].includes(status ?? 0)) return true;
  if ([400, 413].includes(status ?? 0) && FALLBACK_ELIGIBLE_STATUS_LIMIT_MESSAGE_PATTERN.test(message)) {
    return true;
  }
  return FALLBACK_ELIGIBLE_GENERAL_MESSAGE_PATTERN.test(message);
}

export function isGroqApiKeyFallbackEligible(error: unknown): boolean {
  return isApiKeyFallbackEligible(error);
}

export interface ApiKeyFallbackOptions {
  providerName?: string;
  startingIndex?: number;
  onActiveKeyIndexChange?: (nextIndex: number) => void;
  onMissingKeys?: () => Error;
}

/**
 * Runs a provider request across configured API keys, switching immediately to the next key
 * when an account, quota, billing, auth, or rate-limit error occurs.
 */
export async function executeRequestWithApiKeyFallback<T>(
  apiKeys: string[],
  request: (apiKey: string) => Promise<T>,
  options: ApiKeyFallbackOptions = {},
): Promise<T> {
  const keys = [...new Set(apiKeys.map((key) => key.trim().replace(/^["']+|["']+$/g, "").trim()).filter(Boolean))];
  if (!keys.length) {
    throw options.onMissingKeys?.() ?? new AiModelError("NOT_CONFIGURED", "AI text generation is temporarily unavailable.");
  }
  const startingIndex = options.startingIndex ?? 0;
  const initialIndex = ((startingIndex % keys.length) + keys.length) % keys.length;
  let lastError: unknown;
  for (let offset = 0; offset < keys.length; offset += 1) {
    const keyIndex = (initialIndex + offset) % keys.length;
    try {
      const result = await request(keys[keyIndex]!);
      options.onActiveKeyIndexChange?.(keyIndex);
      return result;
    } catch (error) {
      lastError = error;
      if (!isApiKeyFallbackEligible(error)) throw error;
      const nextIndex = (keyIndex + 1) % keys.length;
      options.onActiveKeyIndexChange?.(nextIndex);
      if (offset + 1 < keys.length) {
        console.warn(JSON.stringify({
          event: "ai_api_key_rotated",
          provider: options.providerName ?? "ai",
          fromKeyIndex: keyIndex,
          toKeyIndex: nextIndex,
          totalKeys: keys.length,
        }));
      }
    }
  }
  throw lastError;
}

let preferredGroqApiKeyIndex = 0;

export async function executeGroqRequestWithApiKeyFallback<T>(
  apiKeys: string[],
  request: (apiKey: string) => Promise<T>,
  startingIndex = preferredGroqApiKeyIndex,
): Promise<T> {
  return executeRequestWithApiKeyFallback(apiKeys, request, {
    providerName: "groq",
    startingIndex,
    onActiveKeyIndexChange: (nextIndex) => {
      preferredGroqApiKeyIndex = nextIndex;
    },
  });
}

function readUsage(value: unknown): AiModelUsage {
  const usage = isRecord(value) ? value : {};
  const tokenCount = (key: string) =>
    typeof usage[key] === "number" && Number.isFinite(usage[key])
      ? usage[key] as number
      : null;
  return {
    promptTokens: tokenCount("prompt_tokens"),
    completionTokens: tokenCount("completion_tokens"),
    totalTokens: tokenCount("total_tokens"),
  };
}

function readRetryAfter(value: unknown): number | undefined {
  if (!isRecord(value)) return undefined;
  const headers = isRecord(value.headers) ? value.headers : {};
  const getter = headers.get;
  const raw = typeof getter === "function"
    ? getter.call(value.headers, "retry-after")
    : headers["retry-after"] ?? headers["Retry-After"];
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, (date - Date.now()) / 1_000) : undefined;
}

function readProviderMessage(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const data = isRecord(error.response?.data) ? error.response.data : {};
  const nested = isRecord(data.error) ? data.error : {};
  const message = nested.message ?? data.message;
  return typeof message === "string" ? message.slice(0, 500) : undefined;
}

function normalizeCompletion(raw: unknown): {
  content: string;
  finishReason: string | null;
  usage: AiModelUsage;
  retryAfterSeconds?: number;
} {
  if (typeof raw === "string") {
    return {
      content: raw,
      finishReason: null,
      usage: { promptTokens: null, completionTokens: null, totalTokens: null },
    };
  }

  const outer = isRecord(raw) ? raw : {};
  const data = isRecord(outer.data) ? outer.data : outer;
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const choice = isRecord(choices[0]) ? choices[0] : {};
  const message = isRecord(choice.message) ? choice.message : {};
  return {
    content: typeof message.content === "string" ? message.content : "",
    finishReason: typeof choice.finish_reason === "string" ? choice.finish_reason : null,
    usage: readUsage(data.usage),
    ...(readRetryAfter(raw) !== undefined
      ? { retryAfterSeconds: readRetryAfter(raw) }
      : {}),
  };
}

async function groqTransport(request: AiModelTransportRequest): Promise<unknown> {
  const apiKeys = getGroqApiKeys();
  return executeGroqRequestWithApiKeyFallback(apiKeys, async (apiKey) => {
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      [request.maxTokenField]: request.maxTokens,
      response_format: request.responseFormat,
      ...(request.reasoning?.effort ? { reasoning_effort: request.reasoning.effort } : {}),
      ...(request.reasoning?.format ? { reasoning_format: request.reasoning.format } : {}),
      ...(request.reasoning?.include !== undefined ? { include_reasoning: request.reasoning.include } : {}),
    };
    return axios.post(
      `${GROQ_BASE_URL.replace(/\/+$/, "")}/chat/completions`,
      body,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: request.timeoutMs,
      },
    );
  });
}

function hashUserId(userId: string | undefined): string | null {
  return userId
    ? createHash("sha256").update(userId).digest("hex").slice(0, 16)
    : null;
}

function logModelCall(input: {
  requestId: string;
  feature: string;
  userId?: string;
  taskId?: string;
  promptId?: string;
  promptVersion?: string;
  model: string;
  latencyMs: number;
  outcome: string;
  finishReason?: string | null;
  usage?: AiModelUsage;
  retryAfterSeconds?: number;
  error?: AiModelError | AiModelBusyError;
}): void {
  console.info(JSON.stringify({
    event: "ai_model_call",
    requestId: input.requestId,
    feature: input.feature,
    taskId: input.taskId ?? null,
    promptId: input.promptId ?? null,
    promptVersion: input.promptVersion ?? null,
    userIdHash: hashUserId(input.userId),
    model: input.model,
    latencyMs: input.latencyMs,
    finishReason: input.finishReason ?? null,
    promptTokens: input.usage?.promptTokens ?? null,
    completionTokens: input.usage?.completionTokens ?? null,
    totalTokens: input.usage?.totalTokens ?? null,
    retryAfterSeconds: input.retryAfterSeconds ?? null,
    outcome: input.outcome,
    ...(input.error ? {
      errorCode: input.error.code,
      providerStatus: input.error instanceof AiModelError
        ? input.error.providerStatus ?? null
        : null,
      providerMessage: input.error instanceof AiModelError
        ? input.error.providerMessage?.slice(0, 500) ?? null
        : null,
    } : {}),
  }));
}

function normalizeModelError(error: unknown): AiModelError | AiModelBusyError {
  if (error instanceof AiModelError || error instanceof AiModelBusyError) return error;
  if (isAiModelTimeout(error)) {
    return new AiModelError(
      "TIMEOUT",
      "AI generation took too long. Please retry.",
      { cause: error, statusCode: 504 },
    );
  }
  const rateLimitError = getGroqRateLimitError(error);
  if (rateLimitError) {
    return new AiModelError(
      "RATE_LIMITED",
      "AI generation is temporarily rate-limited. Please wait briefly and retry.",
      {
        cause: error,
        statusCode: 429,
        retryAfterSeconds: rateLimitError.retryAfterSeconds,
        providerStatus: 429,
        providerMessage: rateLimitError.message,
      },
    );
  }
  const providerStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
  return new AiModelError(
    "PROVIDER_ERROR",
    "AI generation is temporarily unavailable. Please retry.",
    {
      cause: error,
      statusCode: providerStatus === 413 ? 413 : 502,
      providerStatus,
      providerMessage: readProviderMessage(error),
    },
  );
}

/** Returns the completion and provider usage metadata for structured AI work. */
export async function generateChatCompletion(
  request: AiModelRequest,
  requestTransport?: AiModelTransport,
): Promise<AiModelCompletion> {
  const model = getAiTextModel();
  const requestId = request.requestId?.trim() || randomUUID();
  const feature = request.feature?.trim() || "unspecified";
  const startedAt = Date.now();
  const transport = requestTransport ?? transportOverride ?? groqTransport;
  let release: (() => void) | undefined;
  let completion: ReturnType<typeof normalizeCompletion> | undefined;

  try {
    if (!requestTransport && !transportOverride && getGroqApiKeys().length === 0) {
      throw new AiModelError(
        "NOT_CONFIGURED",
        "AI text generation is temporarily unavailable.",
      );
    }

    release = await getAiModelConcurrencyGate().acquire();
    const raw = await transport({
      model,
      system: request.system,
      user: typeof request.user === "string" ? request.user : JSON.stringify(request.user),
      maxTokens: request.maxTokens,
      maxTokenField: request.maxTokenField ?? "max_tokens",
      timeoutMs: request.timeoutMs,
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      responseFormat: request.responseFormat ?? { type: "json_object" },
      ...(request.reasoning ? { reasoning: request.reasoning } : {}),
    });
    completion = normalizeCompletion(raw);

    if (completion.finishReason === "length") {
      throw new AiModelError(
        "OUTPUT_LIMIT",
        "The AI response was cut off before it was complete. Please shorten the request and retry.",
        {
          finishReason: completion.finishReason,
          usage: completion.usage,
          providerStatus: 200,
        },
      );
    }
    if (!completion.content.trim()) {
      throw new AiModelError(
        "EMPTY",
        "AI generation returned an empty response. Please retry.",
        {
          finishReason: completion.finishReason,
          usage: completion.usage,
          providerStatus: 200,
        },
      );
    }

    logModelCall({
      requestId,
      feature,
      userId: request.userId,
      taskId: request.taskId,
      promptId: request.promptId,
      promptVersion: request.promptVersion,
      model,
      latencyMs: Date.now() - startedAt,
      outcome: "success",
      finishReason: completion.finishReason,
      usage: completion.usage,
      retryAfterSeconds: completion.retryAfterSeconds,
    });
    return {
      ...completion,
      model,
      requestId,
    };
  } catch (error) {
    const normalized = normalizeModelError(error);
    const rateLimitError = getGroqRateLimitError(error);
    const outcome = normalized.code === "BUSY"
      ? "busy"
      : normalized.code === "RATE_LIMITED"
        ? "rate_limited"
        : normalized.code === "EMPTY"
          ? "empty"
          : normalized.code === "OUTPUT_LIMIT"
            ? "output_limited"
            : "failed";
    logModelCall({
      requestId,
      feature,
      userId: request.userId,
      taskId: request.taskId,
      promptId: request.promptId,
      promptVersion: request.promptVersion,
      model,
      latencyMs: Date.now() - startedAt,
      outcome,
      finishReason: normalized instanceof AiModelError
        ? normalized.finishReason ?? completion?.finishReason
        : completion?.finishReason,
      usage: normalized instanceof AiModelError
        ? normalized.usage ?? completion?.usage
        : completion?.usage,
      retryAfterSeconds: normalized instanceof AiModelError
        ? normalized.retryAfterSeconds ?? rateLimitError?.retryAfterSeconds
        : normalized.retryAfterSeconds,
      error: normalized,
    });
    throw normalized;
  } finally {
    release?.();
  }
}

/** Returns the model's raw JSON text. Callers still validate every field. */
export async function generateJsonText(request: AiModelRequest): Promise<string> {
  const completion = await generateChatCompletion({
    ...request,
    temperature: request.temperature ?? 0,
  });
  return completion.content;
}

/** Returns parsed JSON. Parsing success does not mean the content is valid. */
export async function generateJson(request: AiJsonRequest): Promise<unknown> {
  const raw = await generateJsonText(request);
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new AiModelError("INVALID_JSON", "The AI response contained invalid JSON.", { cause: error });
  }
}
