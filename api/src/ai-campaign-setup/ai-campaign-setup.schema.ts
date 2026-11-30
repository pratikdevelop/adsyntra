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

export const AI_CAMPAIGN_BLUEPRINT_SCHEMA_VERSION = "1.0.0" as const;
