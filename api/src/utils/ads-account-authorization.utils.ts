import { isSameProviderAccountId, type AdsProvider } from "./provider-account.utils.js";

export interface SelectedAdsAccountRecord {
  externalAccountId: string;
  connectionId: unknown;
  currency?: string;
  timezone?: string;
}
export interface SelectedAdsAccountFilter {
  userId: string;
  provider: AdsProvider;
  isSelected: true;
  status: "active";
}
export interface ConnectedAdsProviderFilter {
  connectionId: unknown;
  userId: string;
  provider: AdsProvider;
  status: "connected";
}
export interface AdsAccountAuthorizationRepository<TAccount extends SelectedAdsAccountRecord> {
  findSelectedAccount(filter: SelectedAdsAccountFilter): Promise<TAccount | null>;
  findConnectedProviderConnection(filter: ConnectedAdsProviderFilter): Promise<unknown | null>;
}
export interface AuthorizeSelectedAdsAccountInput {
  userId: string;
  provider: AdsProvider;
  requestedAccountId?: string;
}
export class AdsAccountAuthorizationError extends Error {
  readonly statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "AdsAccountAuthorizationError";
    this.statusCode = statusCode;
  }
}

/** Resolve the signed-in user's active selected account and owning provider connection. */
export async function authorizeSelectedAdsAccount<TAccount extends SelectedAdsAccountRecord>(
  repository: AdsAccountAuthorizationRepository<TAccount>,
  input: AuthorizeSelectedAdsAccountInput,
): Promise<TAccount> {
  const userId = input.userId.trim();
  if (!userId) throw new AdsAccountAuthorizationError("Authentication required.", 401);

  const account = await repository.findSelectedAccount({
    userId,
    provider: input.provider,
    isSelected: true,
    status: "active",
  });
  if (!account || !account.externalAccountId.trim()) {
    const providerName = input.provider === "googleAds" ? "Google Ads" : "Meta Ads";
    throw new AdsAccountAuthorizationError(`No selected ${providerName} account is available.`, 404);
  }
  if (account.connectionId === null || account.connectionId === undefined || account.connectionId === "") {
    throw new AdsAccountAuthorizationError("The selected provider connection is not active. Please reconnect the provider.", 409);
  }

  const connection = await repository.findConnectedProviderConnection({
    connectionId: account.connectionId,
    userId,
    provider: input.provider,
    status: "connected",
  });
  if (!connection) {
    throw new AdsAccountAuthorizationError("The selected provider connection is not active. Please reconnect the provider.", 409);
  }

  if (input.requestedAccountId !== undefined &&
      !isSameProviderAccountId(input.provider, input.requestedAccountId, account.externalAccountId)) {
    throw new AdsAccountAuthorizationError(
      `The requested account is not the currently selected ${input.provider === "googleAds" ? "Google Ads" : "Meta Ads"} account.`,
      403,
    );
  }
  return account;
}
