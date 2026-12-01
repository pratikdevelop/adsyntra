import crypto from "node:crypto";

import type { EncryptedSecret } from "../models/provider-connection.model.js";

function getEncryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const encodedKey = env.TOKEN_ENCRYPTION_KEY;
  if (!encodedKey) {
    throw new Error("TOKEN_ENCRYPTION_KEY is missing from the API environment.");
  }

  const key = Buffer.from(encodedKey, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

export function encryptSecret(
  value: string,
  env: NodeJS.ProcessEnv = process.env,
): EncryptedSecret {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("A non-empty secret is required for encryption.");
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(env), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);

  return {
    version: 1,
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

export function decryptSecret(
  value: EncryptedSecret,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (value.version !== 1) throw new Error("Unsupported encrypted secret format.");

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(env),
    Buffer.from(value.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
