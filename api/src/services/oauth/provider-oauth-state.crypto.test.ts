import crypto from "node:crypto";

const NONCE_PATTERN = /^[a-f0-9]{64}$/i;

export function createSignedProviderOAuthState(
  nonce: string,
  secret: string,
): string {
  if (!NONCE_PATTERN.test(nonce)) {
    throw new Error("OAuth nonce must be a 32-byte hexadecimal value.");
  }
  if (!secret) {
    throw new Error("OAuth state signing secret is required.");
  }

  const signature = crypto
    .createHmac("sha256", secret)
    .update(nonce)
    .digest("base64url");

  return `${nonce}.${signature}`;
}

export function readSignedProviderOAuthState(
  state: string,
  secret: string,
): string | null {
  if (!secret || typeof state !== "string") return null;

  const parts = state.split(".");
  if (parts.length !== 2) return null;

  const [nonce, suppliedSignature] = parts;
  if (!nonce || !suppliedSignature || !NONCE_PATTERN.test(nonce)) return null;

  const expectedSignature = crypto
    .createHmac("sha256", secret)
    .update(nonce)
    .digest();

  let supplied: Buffer;
  try {
    supplied = Buffer.from(suppliedSignature, "base64url");
  } catch {
    return null;
  }

  if (supplied.length !== expectedSignature.length) return null;
  if (!crypto.timingSafeEqual(supplied, expectedSignature)) return null;

  return nonce;
}

export function hashProviderOAuthNonce(nonce: string): string {
  return crypto.createHash("sha256").update(nonce).digest("hex");
}
