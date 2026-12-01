import { Schema, model, type HydratedDocument } from "mongoose";

import type { EncryptedSecret } from "./provider-connection.model.js";

export interface GoogleAdsPlatformOAuthCredential {
  credentialKey: "googleAdsPlatform";
  authorizedByClerkUserId: string;
  refreshToken: EncryptedSecret;
  scopes: string[];
  authorizedAt: Date;
  validatedManagerCustomerId: string | null;
  lastValidatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type GoogleAdsPlatformOAuthCredentialDocument =
  HydratedDocument<GoogleAdsPlatformOAuthCredential>;

const encryptedSecretSchema = new Schema<EncryptedSecret>(
  {
    version: { type: Number, enum: [1], required: true },
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false, id: false, strict: "throw" },
);

const schema = new Schema<GoogleAdsPlatformOAuthCredential>(
  {
    credentialKey: {
      type: String,
      enum: ["googleAdsPlatform"],
      required: true,
      immutable: true,
    },
    authorizedByClerkUserId: { type: String, required: true, trim: true },
    refreshToken: {
      type: encryptedSecretSchema,
      required: true,
      select: false,
    },
    scopes: { type: [String], default: [] },
    authorizedAt: { type: Date, required: true },
    validatedManagerCustomerId: { type: String, default: null },
    lastValidatedAt: { type: Date, default: null },
  },
  {
    collection: "google_ads_platform_oauth_credentials",
    timestamps: true,
    versionKey: false,
    strict: "throw",
    toJSON: {
      transform: (_document: unknown, value: Record<string, unknown>) => {
        delete value.refreshToken;
        delete value.credentials;
        return value;
      },
    },
  },
);

schema.index(
  { credentialKey: 1 },
  { unique: true, name: "uniq_google_ads_platform_oauth_credential" },
);

const GoogleAdsPlatformOAuthCredentialModel =
  model<GoogleAdsPlatformOAuthCredential>("GoogleAdsPlatformOAuthCredential", schema);

export default GoogleAdsPlatformOAuthCredentialModel;
