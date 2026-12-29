import type { AiTaskId, EXTERNAL_AI_TASK_DATA_CONTRACTS } from "./ai-task-registry.js";

export type AiGovernanceTaskId = AiTaskId | keyof typeof EXTERNAL_AI_TASK_DATA_CONTRACTS;

const FORBIDDEN_KEY_EXACT = new Set([
  "accesstoken",
  "refreshtoken",
  "oauthtoken",
  "bearertoken",
  "authorization",
  "clientsecret",
  "apikey",
  "apisecret",
  "secret",
  "password",
  "privatekey",
  "credential",
  "credentials",
  "email",
  "emailaddress",
  "emailaddresses",
  "useremail",
  "customeremail",
  "contactemail",
  "phone",
  "phonenumber",
  "phonenumbers",
  "mobilephone",
  "userphone",
  "customerphone",
  "contactphone",
]);

const FORBIDDEN_SECRET_SUFFIX = /(?:access|refresh|oauth|bearer).*token$|(?:client|provider|google|meta|groq|openai).*?(?:secret|apikey|credential|token)$|(?:authorization|privatekey|password|credential|secret)$/;

const FORBIDDEN_LIST_KEY = /(?:raw)?(?:customer|user|audience|contact|recipient|subscriber)(?:list|records|members|emails|data|phonenumbers|contacts)|(?:customer|user)(?:emails|phonenumbers)|(?:audience|contact)(?:members|list|records)/;
const RAW_PERSON_COLLECTION_KEYS = new Set(["customers", "users", "contacts", "recipients", "subscribers", "members"]);

const SECRET_VALUE_PATTERNS = [
  /\bBearer\s+[A-Za-z0-9._~+\/-]{20,}={0,2}/i,
  /\bgsk_[A-Za-z0-9]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bya29\.[0-9A-Za-z_-]{20,}\b/,
  /\bsk-[A-Za-z0-9_-]{24,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/i,
  /["'](?:access_?token|refresh_?token|oauth_?token|client_?secret|api_?key|authorization|private_?key|password)["']\s*:/i,
];

export class AiInputPolicyViolation extends Error {
  constructor(readonly taskId: AiGovernanceTaskId, readonly reason: "prohibited_field" | "secret_like_value") {
    super("This AI request includes credentials or personal customer data that must not be sent to an AI provider. Remove that information and try again.");
    this.name = "AiInputPolicyViolation";
  }
}

export class AiOutputPolicyViolation extends Error {
  constructor(readonly taskId: AiGovernanceTaskId, readonly reason: "prohibited_field" | "secret_like_value") {
    super("The AI response included prohibited credential or personal contact data and was discarded. Please retry or continue manually.");
    this.name = "AiOutputPolicyViolation";
  }
}

function normalizeKey(value: string): string {
  return value.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function inspectString(value: string, taskId: AiGovernanceTaskId): void {
  if (SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value))) {
    throw new AiInputPolicyViolation(taskId, "secret_like_value");
  }
  const emailCount = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)?.length ?? 0;
  if (emailCount >= 3) {
    throw new AiInputPolicyViolation(taskId, "prohibited_field");
  }

  const trimmed = value.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      inspectValue(JSON.parse(trimmed) as unknown, taskId);
    } catch (error) {
      if (error instanceof AiInputPolicyViolation) throw error;
      // An ordinary prose string that merely resembles JSON is still treated as text.
    }
  }
}

function inspectValue(value: unknown, taskId: AiGovernanceTaskId, depth = 0): void {
  if (depth > 24) throw new AiInputPolicyViolation(taskId, "prohibited_field");
  if (value === null || value === undefined) return;
  if (typeof value === "string") {
    inspectString(value, taskId);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) inspectValue(item, taskId, depth + 1);
    return;
  }
  if (typeof value !== "object") return;

  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const normalized = normalizeKey(key);
    if (
      FORBIDDEN_KEY_EXACT.has(normalized)
      || FORBIDDEN_SECRET_SUFFIX.test(normalized)
      || FORBIDDEN_LIST_KEY.test(normalized)
      || (RAW_PERSON_COLLECTION_KEYS.has(normalized) && Array.isArray(item))
    ) {
      throw new AiInputPolicyViolation(taskId, "prohibited_field");
    }
    inspectValue(item, taskId, depth + 1);
  }
}

/**
 * Rejects known credential and raw-contact-list shapes before an AI provider
 * request. This is a fail-closed guard for structured fields and common token
 * formats; callers must still minimize inputs using the registered task
 * contract because arbitrary secrets embedded in prose cannot be detected.
 */
export function assertAiTaskInputCompliant(taskId: AiGovernanceTaskId, userContent: unknown): void {
  inspectValue(userContent, taskId);
}
/** Checks model output before it is returned or reused in a repair prompt. */
export function assertAiTaskOutputCompliant(taskId: AiTaskId, modelOutput: string): void {
  try {
    inspectString(modelOutput, taskId);
  } catch (error) {
    if (error instanceof AiInputPolicyViolation) {
      throw new AiOutputPolicyViolation(taskId, error.reason);
    }
    throw error;
  }
}
