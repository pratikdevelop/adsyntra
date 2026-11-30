import crypto from "node:crypto";
import { Types } from "mongoose";

import ProviderOAuthStateModel, {
  type ProviderOAuthName,
} from "../../models/provider-oauth-state.model.js";
import {
  createSignedProviderOAuthState,
  hashProviderOAuthNonce,
  readSignedProviderOAuthState,
} from "./provider-oauth-state.crypto.js";

export interface ConsumedProviderOAuthState {
  clerkUserId: string;
  provider: ProviderOAuthName;
  onboardingRunId: string | null;
}

const STATE_TTL_MS = 10 * 60 * 1000;

function getStateSecret(): string {
  // SESSION_SECRET remains a temporary backwards-compatible fallback.
  const secret = process.env.OAUTH_STATE_SECRET || process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error("OAUTH_STATE_SECRET must be configured.");
  }
  return secret;
}

export async function createProviderOAuthState(
  clerkUserId: string,
  provider: ProviderOAuthName,
  onboardingRunId?: string,
): Promise<string> {
  if (!clerkUserId.trim()) throw new Error("Authenticated user is required.");

  let parsedRunId: Types.ObjectId | undefined;
  if (onboardingRunId !== undefined) {
    if (!Types.ObjectId.isValid(onboardingRunId)) {
      throw new Error("Onboarding run ID is invalid.");
    }
    parsedRunId = new Types.ObjectId(onboardingRunId);
  }

  const secret = getStateSecret();
  const nonce = crypto.randomBytes(32).toString("hex");
  const now = Date.now();

  await ProviderOAuthStateModel.create({
    nonceHash: hashProviderOAuthNonce(nonce),
    clerkUserId,
    provider,
    ...(parsedRunId ? { onboardingRunId: parsedRunId } : {}),
    expiresAt: new Date(now + STATE_TTL_MS),
  });

  return createSignedProviderOAuthState(nonce, secret);
}

/**
 * Atomically consumes the OAuth state. A callback can use a valid state only
 * once, including when multiple API instances handle the same callback.
 */
export async function consumeProviderOAuthState(
  state: string,
  expectedProvider: ProviderOAuthName,
): Promise<ConsumedProviderOAuthState | null> {
  const nonce = readSignedProviderOAuthState(state, getStateSecret());
  if (!nonce) return null;

  const record = await ProviderOAuthStateModel.findOneAndDelete({
    nonceHash: hashProviderOAuthNonce(nonce),
    provider: expectedProvider,
    expiresAt: { $gt: new Date() },
  })
    .lean()
    .exec();

  if (!record) return null;

  return {
    clerkUserId: record.clerkUserId,
    provider: record.provider,
    onboardingRunId: record.onboardingRunId?.toString() ?? null,
  };
}
