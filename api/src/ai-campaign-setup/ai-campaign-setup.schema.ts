import blueprintSchema from "./schemas/ai-campaign-blueprint.v1.schema.json" with { type: "json" };

/** Canonical, versioned JSON Schema used for server-side AI output validation. */
export const AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA = blueprintSchema;

export interface JsonSchemaNode {
  type?: string | string[];
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  additionalProperties?: boolean;
  minimum?: number;
  maximum?: number;
}

export const AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION = "1.2.0" as const;
export interface JsonSchemaValidationResult {
  valid: boolean;
  issues: string[];
}

function matchesJsonSchemaType(value: unknown, type: string): boolean {
  switch (type) {
    case "object": return value !== null && typeof value === "object" && !Array.isArray(value);
    case "array": return Array.isArray(value);
    case "string": return typeof value === "string";
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "integer": return typeof value === "number" && Number.isInteger(value);
    case "boolean": return typeof value === "boolean";
    case "null": return value === null;
    default: return true;
  }
}

/** Validates the JSON Schema subset used by the canonical blueprint response schema. */
export function validateAiCampaignBlueprintJsonSchema(
  value: unknown,
  schema: unknown = AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA,
): JsonSchemaValidationResult {
  const issues: string[] = [];
  const visit = (candidate: unknown, rawSchema: unknown, path: string): void => {
    if (!rawSchema || typeof rawSchema !== "object" || Array.isArray(rawSchema)) {
      issues.push(path + " has an invalid schema node.");
      return;
    }
    const node = rawSchema as Record<string, unknown>;
    const types = Array.isArray(node.type)
      ? node.type.filter((item): item is string => typeof item === "string")
      : typeof node.type === "string" ? [node.type] : [];
    if (types.length && !types.some((type) => matchesJsonSchemaType(candidate, type))) {
      issues.push(path + " must be " + types.join(" or ") + ".");
      return;
    }
    if (Array.isArray(node.enum) && !node.enum.some((item) => Object.is(item, candidate))) {
      issues.push(path + " must match one of the allowed values.");
    }
    if (typeof candidate === "number") {
      if (typeof node.minimum === "number" && candidate < node.minimum) {
        issues.push(path + " must be at least " + node.minimum + ".");
      }
      if (typeof node.maximum === "number" && candidate > node.maximum) {
        issues.push(path + " must be at most " + node.maximum + ".");
      }
    }
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const record = candidate as Record<string, unknown>;
      const properties = node.properties && typeof node.properties === "object" && !Array.isArray(node.properties)
        ? node.properties as Record<string, unknown>
        : {};
      const required = Array.isArray(node.required)
        ? node.required.filter((item): item is string => typeof item === "string")
        : [];
      for (const key of required) {
        if (!Object.prototype.hasOwnProperty.call(record, key)) {
          issues.push(path + "." + key + " is required.");
        }
      }
      for (const key of Object.keys(record)) {
        if (!Object.prototype.hasOwnProperty.call(properties, key)) {
          if (node.additionalProperties === false) {
            issues.push(path + "." + key + " is not an allowed property.");
          }
          continue;
        }
        visit(record[key], properties[key], path + "." + key);
      }
    } else if (Array.isArray(candidate) && node.items !== undefined) {
      candidate.forEach((item, index) => visit(item, node.items, path + "[" + index + "]"));
    }
    if (issues.length > 30) return;
  };

  visit(value, schema, "$");
  return { valid: issues.length === 0, issues: issues.slice(0, 30) };
}


export function getAiCampaignBlueprintSectionSchema(
  section: "targeting" | "messaging",
): Record<string, unknown> {
  const properties = (AI_CAMPAIGN_BLUEPRINT_V1_SCHEMA as {
    properties?: Record<string, unknown>;
  }).properties;
  const sectionSchema = properties?.[section];
  if (!sectionSchema) {
    throw new TypeError(`The canonical blueprint schema has no ${section} section.`);
  }
  return {
    type: "object",
    properties: { [section]: sectionSchema },
    required: [section],
    additionalProperties: false,
  };
}

/**
 * Normalize the canonical blueprint schema to Groq's strict Structured Outputs
 * subset. Every declared property becomes required and every object is closed.
 */
export function toGroqStrictJsonSchema(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("A JSON Schema object is required.");
  }
  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  if (Array.isArray(source.type)) result.anyOf = source.type.map((type) => ({ type }));
  else if (typeof source.type === "string") result.type = source.type;
  if (Array.isArray(source.enum)) result.enum = source.enum;
  if (typeof source.minimum === "number") result.minimum = source.minimum;
  if (typeof source.maximum === "number") result.maximum = source.maximum;
  if (source.properties && typeof source.properties === "object" && !Array.isArray(source.properties)) {
    const properties = source.properties as Record<string, unknown>;
    result.type = "object";
    result.properties = Object.fromEntries(
      Object.entries(properties).map(([key, child]) => [key, toGroqStrictJsonSchema(child)]),
    );
    result.required = Object.keys(properties);
    result.additionalProperties = false;
  } else if (source.type === "object") {
    result.additionalProperties = false;
  }
  if (source.items !== undefined) result.items = toGroqStrictJsonSchema(source.items);
  return result;
}
