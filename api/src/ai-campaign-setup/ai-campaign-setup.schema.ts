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

export const AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION = "1.1.0" as const;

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
