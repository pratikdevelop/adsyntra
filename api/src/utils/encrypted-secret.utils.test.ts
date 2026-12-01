import assert from "node:assert/strict";
import test from "node:test";

import { decryptSecret, encryptSecret } from "./encrypted-secret.utils.js";

const testEnvironment: NodeJS.ProcessEnv = {
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};

test("encrypted secrets round-trip without storing plaintext", () => {
  const secret = "platform-refresh-token-for-test";
  const encrypted = encryptSecret(secret, testEnvironment);

  assert.equal(encrypted.version, 1);
  assert.notEqual(encrypted.ciphertext, secret);
  assert.equal(decryptSecret(encrypted, testEnvironment), secret);
});

test("encrypted secrets reject an invalid encryption key", () => {
  assert.throws(
    () => encryptSecret("secret", { TOKEN_ENCRYPTION_KEY: "not-a-32-byte-key" }),
    /32-byte key/i,
  );
});

test("encrypted secrets reject tampering", () => {
  const encrypted = encryptSecret("secret", testEnvironment);
  const tampered = { ...encrypted, ciphertext: Buffer.from("tampered").toString("base64") };
  assert.throws(() => decryptSecret(tampered, testEnvironment));
});
