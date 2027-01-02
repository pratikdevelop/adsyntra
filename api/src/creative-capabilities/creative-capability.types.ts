import type { CreativeAspectRatio, CreativeAssetRole, CreativePlatform } from "../types/ai-creative.types.js";

export type CreativeCapabilityStatus =
  | "GENERATABLE"
  | "PARTIAL"
  | "RESOURCE_REQUIRED"
  | "FEED_DRIVEN"
  | "NOT_IMPLEMENTED"
  | "DEPRECATED"
  | "NOT_SUPPORTED";

export type CreativeCapabilityOperation =
  | "GENERATE_TEXT"
  | "GENERATE_IMAGE"
  | "GENERATE_MOTION_VIDEO"
  | "SELECT_PROVIDER_RESOURCE"
  | "PREVIEW"
  | "SAVE_TO_ASSET_LIBRARY"
  | "UPLOAD_TO_PROVIDER";

export type CreativeTextFieldSource =
  | "AI_GENERATED"
  | "USER_SUPPLIED"
  | "PROVIDER_OWNED";

export interface CreativeCapabilityAssetRequirement {
  role: CreativeAssetRole;
  mediaType?: "IMAGE" | "VIDEO";
  allowedAspectRatios: CreativeAspectRatio[];
  minCount: number;
  maxCount: number;
}

export interface CreativeTextFieldDefinition {
  id: string;
  label: string;
  source: CreativeTextFieldSource;
  required: boolean;
  minCount?: number;
  maxCount?: number;
  maxCharacters?: number;
  notes?: string[];
}

export interface CreativeCapabilityDefinition {
  id: string;
  provider: CreativePlatform;
  campaignType: string;
  adFormat: string;
  label: string;
  status: CreativeCapabilityStatus;
  generationEnabled: boolean;
  operations: Record<CreativeCapabilityOperation, boolean>;
  assetRequirements: Record<string, CreativeCapabilityAssetRequirement>;
  textFields: CreativeTextFieldDefinition[];
  requiredResources: string[];
  limitations: string[];
}

export interface CreativeGenerationCapability {
  platform: CreativePlatform;
  campaignType: string;
  adFormat: string;
  requirements: Record<string, CreativeCapabilityAssetRequirement>;
}

export interface CreativeCapabilityRegistryResponse {
  registryVersion: string;
  sourceSnapshotDate: string;
  apiVersions: Record<CreativePlatform, string>;
  verificationNotice: string;
  sourceReference: string;
  capabilities: CreativeCapabilityDefinition[];
}
